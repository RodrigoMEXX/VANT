import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { batchesForHealthPage, transferHealthPages } from './health-connect-transfer.js'

const now = Date.parse('2026-12-14T12:00:00Z')
const day = 86400000
const iso = n => new Date(n).toISOString()
const receipt = { ok: true, received: 1, reconciliation: { metrics: { discarded: 0, reasons: {} } } }

beforeEach(() => vi.stubGlobal('crypto', webcrypto))
afterEach(() => vi.unstubAllGlobals())

function configuration() {
  return { deviceId: 'ce5b72da-5cf4-4efd-a0c1-60e3324b35d6', timezone: 'UTC', scopes: ['advanced'], cursors: {} }
}

function record(n) {
  return { id: 'healthconnect:a6d68df0-197a-4242-bf3e-993825d6d94e', start_at: iso(now - 2 * day),
    end_at: iso(now - day), modified_at: iso(now - day), data_origin: 'example.sport',
    unit: 'bpm', type: 'heart_rate', samples: Array.from({ length: n }, (_, i) => ({
      at: iso(now - 2 * day + i * 100).replace('Z', '012345Z'), value: i % 35 + 100,
    })) }
}

describe('foreground Health Connect transfer', () => {
  it('fragments full-resolution data and preserves chronological contents across byte-bounded requests', () => {
    const row = record(14000)
    const batches = batchesForHealthPage({ records: [row] }, { ...configuration(), generated: now })
    expect(batches.length).toBeGreaterThan(1)
    expect(batches.every(body => new TextEncoder().encode(JSON.stringify(body)).length < 256 * 1024)).toBe(true)
    const parts = batches.flatMap(body => body.metrics)
    expect(parts.map(part => part.part.index)).toEqual(Array.from({ length: 55 }, (_, i) => i))
    expect(parts.every(part => part.part.count === 55)).toBe(true)
    expect(parts.flatMap(part => part.samples)).toEqual(row.samples)
  })

  it('excludes workout details before transport when only core workouts are authorized', () => {
    const workout = { id: record(0).id, start_at: iso(now - day), end_at: iso(now - day + 20000),
      sport: 'hybrid', title: 'HYROX', exercise_type: 36,
      laps: [{ start_at: iso(now - day), end_at: iso(now - day + 20000) }], segments: [] }
    const config = { ...configuration(), generated: now, scopes: ['workouts'] }
    const [basic] = batchesForHealthPage({ records: [workout] }, config)
    expect(basic.workouts[0].title).toBe('HYROX')
    expect(basic.workouts[0].laps).toBeUndefined()
    const [detailed] = batchesForHealthPage({ records: [workout] }, { ...config, scopes: ['workouts', 'advanced'] })
    expect(detailed.workouts[0].laps).toEqual(workout.laps)
  })

  it('retries stable export ids after an interrupted page and only then saves its changes cursor', async () => {
    const config = configuration()
    config.cursors.heart_rate = { change: 'prior', from: null }
    const native = {
      exportStatus: async () => ({ types: [{ type: 'heart_rate', scope: 'advanced', granted: true }] }),
      exportChanges: vi.fn().mockResolvedValue({ records: [record(14000)], next: 'durable', more: false }),
    }
    let fail = true
    const upload = vi.fn(async () => {
      if (fail && upload.mock.calls.length === 2) throw new Error('network-lost')
      return receipt
    })
    let saved
    const deps = { native, upload, config, store: async value => { saved = structuredClone(value) },
      now: () => now, shouldContinue: () => true }
    await expect(transferHealthPages(deps)).rejects.toThrow('network-lost')
    expect(saved.cursors.heart_rate.change).toBe('prior')
    expect(saved.cursors.heart_rate.pending).toBeDefined()
    const firstId = upload.mock.calls[0][0].export_id
    const secondId = upload.mock.calls[1][0].export_id
    fail = false
    await transferHealthPages({ ...deps, config: saved })
    expect(upload.mock.calls[2][0].export_id).toBe(firstId)
    expect(upload.mock.calls[3][0].export_id).toBe(secondId)
    expect(saved.cursors.heart_rate.change).toBe('durable')
    expect(saved.cursors.heart_rate.pending).toBeUndefined()
  })

  it('observes deletions using only granted types and flags expired provider cursors', async () => {
    const config = configuration()
    config.cursors.heart_rate = { change: 'expired', from: null }
    config.cursors.speed = { change: 'current', from: null }
    const deletion = { kind: 'metric', type: 'speed', id: record(1).id }
    const native = {
      exportStatus: async () => ({ types: [
        { supported: true, type: 'heart_rate', scope: 'advanced', granted: true },
        { supported: true, type: 'speed', scope: 'advanced', granted: true },
        { supported: true, type: 'power', scope: 'advanced', granted: false },
        { supported: true, type: 'exercise', scope: 'workouts', granted: true },
      ] }),
      exportChanges: vi.fn(async ({ cursor }) => cursor === 'expired' ? { expired: true } :
        { deletions: [deletion], next: 'confirmed', more: false }),
    }
    const upload = vi.fn().mockResolvedValue(receipt)
    const report = await transferHealthPages({ config, native, upload, store: async () => {},
      now: () => now, shouldContinue: () => true })
    expect(report).toMatchObject({ remaining: true, recoveries: 1, missingPermissions: 1 })
    expect(config.cursors.heart_rate).toEqual({})
    expect(config.cursors.speed.change).toBe('confirmed')
    expect(upload.mock.calls[0][0].deletions).toEqual([deletion])
    expect(native.exportChanges.mock.calls.map(entry => entry[0].type)).toEqual(['heart_rate', 'speed'])
  })

  it('does not advance on a storage quota or fragment conflict', async () => {
    const config = configuration()
    config.cursors.heart_rate = { change: 'prior', from: null }
    const native = {
      exportStatus: async () => ({ types: [{ type: 'heart_rate', scope: 'advanced', granted: true }] }),
      exportChanges: async () => ({ records: [record(2)], next: 'after', more: false }),
    }
    const upload = async () => ({ ok: true, received: 0,
      reconciliation: { metrics: { discarded: 1, reasons: { series_quota_exceeded: 1 } } } })
    await expect(transferHealthPages({ config, native, upload, store: async () => {},
      now: () => now, shouldContinue: () => true })).rejects.toThrow('series_quota_exceeded')
    expect(config.cursors.heart_rate.change).toBe('prior')
  })
})
