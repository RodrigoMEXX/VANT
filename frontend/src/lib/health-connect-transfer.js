const DAY = 86400000
const PART_SIZE = 256
const MAX_PARTS = 1024
const MAX_BODY = 200 * 1024
const WINDOW = 7 * DAY
const encoder = new TextEncoder()
const iso = value => new Date(value).toISOString()

export function batchesForHealthPage(page, { deviceId, generated, timezone, scopes = [] }) {
  const result = []
  let metrics = [], workouts = [], deletions = []
  let first = generated, last = 0, bytes = 0
  function finish() {
    if (!metrics.length && !workouts.length && !deletions.length) return
    result.push({
      schema_version: 1, source: 'android-health-connect', device_id: deviceId, timezone,
      date_range: { start: iso(last ? first : generated), end: iso(last || generated) },
      generated_at: iso(generated), metrics, workouts, deletions,
    })
    metrics = []; workouts = []; deletions = []; first = generated; last = 0; bytes = 0
  }
  function add(record, kind) {
    const start = kind === 'deletion' ? generated : Date.parse(record.start_at)
    const end = kind === 'deletion' ? generated : Math.min(generated, Date.parse(record.end_at) + 1)
    const size = encoder.encode(JSON.stringify(record)).length + 2
    if (size >= MAX_BODY) throw new Error('health-record-too-large')
    if (size + bytes >= MAX_BODY || metrics.length + workouts.length + deletions.length >= 100 ||
        (last && Math.max(last, end) - Math.min(first, start) > 29 * DAY)) finish()
    if (kind === 'deletion') deletions.push(record)
    else if (kind === 'metric') metrics.push(record)
    else workouts.push(record)
    bytes += size
    first = Math.min(first, start)
    last = Math.max(last, end)
  }
  for (const record of page.records ?? []) {
    const { samples, ...meta } = record
    if (!samples) {
      if (record.type) add(record, 'metric')
      else if (scopes.includes('advanced')) add(record, 'workout')
      else {
        const { laps, segments, ...consented } = record
        add(consented, 'workout')
      }
      continue
    }
    const count = Math.ceil(samples.length / PART_SIZE)
    if (count > MAX_PARTS) throw new Error('health-series-too-large')
    for (let index = 0; index < count; index++) {
      add({ ...meta, samples: samples.slice(index * PART_SIZE, (index + 1) * PART_SIZE), part: { index, count } }, 'metric')
    }
  }
  for (const record of page.deletions ?? []) add(record, 'deletion')
  finish()
  return result
}

async function exportId(body, nonce, index) {
  const raw = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([nonce, index, body])))
  const bytes = Array.from(new Uint8Array(raw).slice(0, 16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

const blocked = new Set(['quota_exceeded', 'series_quota_exceeded', 'series_part_conflict', 'series_metadata_conflict',
  'series_order_conflict', 'series_revision_conflict', 'invalid_series_part'])

/** Store a read position only after every split request for its page has a durable receipt. */
export async function transferHealthPages({ config, native, store, upload, shouldContinue, maxPages = 40, now = Date.now }) {
  const { types, history } = await native.exportStatus()
  const permitted = types.filter(item => item.granted && config.scopes.includes(item.scope))
  const report = { pages: 0, received: 0, parts: 0, discarded: 0, recoveries: 0, invalid: {}, remaining: false,
    missingPermissions: types.filter(item => item.supported && !item.granted && config.scopes.includes(item.scope)).length }
  if (!permitted.length) return report
  const cursors = config.cursors
  let offset = config.offset ?? 0
  const complete = new Set()
  while (complete.size < permitted.length && report.pages < maxPages && shouldContinue()) {
    const type = permitted[offset % permitted.length].type
    offset = (offset + 1) % permitted.length
    if (complete.has(type)) continue
    const state = cursors[type] ||= {}
    if (!state.change) {
      const result = await native.exportChangeToken({ type })
      if (!result.next) throw new Error('health-cursor-unavailable')
      const end = now()
      Object.assign(state, { change: result.next, from: end - (history && config.history ? 365 : 29) * DAY, end })
      await store(config)
    }
    const historical = state.from != null
    const to = historical ? Math.min(state.from + WINDOW, state.end) : undefined
    let page
    try {
      page = historical
        ? await native.exportReadPage({ type, from: state.from, to, cursor: state.page || null })
        : await native.exportChanges({ type, cursor: state.change })
    } catch (error) {
      if (error?.code !== 'permission') throw error
      report.missingPermissions++
      complete.add(type)
      continue
    }
    report.pages++
    if (page.expired) {
      cursors[type] = {}
      config.expired = (config.expired ?? 0) + 1
      report.recoveries++
      report.remaining = true
      complete.add(type)
      await store(config)
      continue
    }
    if (!shouldContinue()) break
    if (!state.pending || state.pending.generated < now() - 44 * DAY) {
      state.pending = { generated: now(), nonce: globalThis.crypto.randomUUID() }
    }
    config.offset = offset
    await store(config)
    const { generated, nonce } = state.pending
    const records = (page.records ?? []).filter(row => Date.parse(row.start_at) >= generated - 759 * DAY)
    const tooOld = (page.records?.length ?? 0) - records.length
    if (tooOld) {
      report.discarded += tooOld
      report.invalid.outside_history = (report.invalid.outside_history ?? 0) + tooOld
    }
    for (const [index, batch] of batchesForHealthPage({ ...page, records }, { ...config, generated }).entries()) {
      if (!shouldContinue()) return { ...report, remaining: true }
      const result = await upload({ ...batch, export_id: await exportId(batch, nonce, index) })
      if (result?.ok !== true || !result.reconciliation) throw new Error('health-receipt-invalid')
      for (const counts of Object.values(result.reconciliation)) {
        report.discarded += counts.discarded
        for (const [reason, count] of Object.entries(counts.reasons)) {
          report.invalid[reason] = (report.invalid[reason] ?? 0) + count
          if (blocked.has(reason)) throw new Error(reason)
        }
      }
      report.received += result.received
      report.parts += result.partsAccepted ?? 0
    }
    if (!shouldContinue()) break
    delete state.pending
    if (historical) {
      state.page = page.next || null
      if (!state.page) state.from = to < state.end ? to : null
    } else {
      if (!page.next) throw new Error('health-cursor-unavailable')
      state.change = page.next
      if (!page.more) complete.add(type)
    }
    await store(config)
  }
  report.remaining ||= complete.size < permitted.length
  return report
}
