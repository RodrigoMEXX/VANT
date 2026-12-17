// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SmartFinishNotice, SmartSleepNotice, workoutTarget } from './SmartSyncNotice.jsx'
import { AUTOSYNC_INSTALL, AUTOSYNC_RUN, sleepTarget } from '../lib/smart-sync.js'

const mock = vi.hoisted(() => ({
  api: vi.fn(),
  store: { user: { id: 'synthetic' }, config: { smartSync: true, healthsync: true }, S: { workouts: [] } },
}))
vi.mock('../lib/api.js', () => ({ api: mock.api }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/healthsync-freshness.js', () => ({
  isHealthSyncIPhone: () => true, HEALTHYSYNC_STORE_URL: 'https://apps.apple.com/mx/app/healthysync/id6776575569',
}))
vi.mock('../store/useStore.js', () => ({ useStore: Object.assign(fn => fn(mock.store), { getState: () => mock.store }) }))

const day = '2026-12-14'
const start = Date.parse(day + 'T09:00:00Z')
const workout = { id: 'test', start, end: start + 1800000, d: day, entries: [] }
const previous = { d: '2026-12-13', sleep: 25200 }
let root, host, daily, rows, readError, lastReceipt
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(start + 3600000)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  sessionStorage.clear()
  daily = [previous]
  rows = []
  readError = false
  lastReceipt = 25
  mock.store.user = { id: 'synthetic', managedAccess: { role: 'athlete' } }
  mock.store.config = { smartSync: true, healthsync: true }
  mock.store.S = { workouts: [workout] }
  mock.api.mockReset().mockImplementation(async url => {
    if (readError) throw new Error('offline')
    if (url.includes('/workouts?')) return { workouts: rows }
    return { connected: true, verifiedAt: 1, scopes: ['recovery', 'workouts'], lastSync: lastReceipt, daily }
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
})
const paint = component => act(async () => root.render(component))
const wait = ms => act(async () => vi.advanceTimersByTimeAsync(ms))

it('uses actual sleep, the local hour, valid coverage, and manual sleep', () => {
  const payload = { daily: [previous], scopes: ['recovery'], lastSync: Date.now() }
  expect(sleepTarget(payload, day, 9, false)).toBe('missing')
  expect(sleepTarget(payload, day, 8, false)).toBe('ignore')
  expect(sleepTarget(payload, day, 9, true)).toBe('ignore')
  expect(sleepTarget({ ...payload, truncated: true }, day, 9, false)).toBe('ignore')
  expect(sleepTarget({ ...payload, daily: [{ ...previous, d: day }] }, day, 9, false)).toBe('confirmed')
})

it('shows sleep CTA after a valid read and removes it when the intended data arrives', async () => {
  await paint(<SmartSleepNotice day={day} zone="UTC" />)
  expect(host.querySelector('a')?.getAttribute('href')).toBe(AUTOSYNC_RUN)
  expect(AUTOSYNC_INSTALL).toBe('https://www.icloud.com/shortcuts/463519d1db004a29a39aafa2fac70d9a')
  expect(host.querySelector('a')?.getAttribute('href')).toBe('shortcuts://run-shortcut?name=VANT-AutoSync-wrapper-v21')
  daily = [{ ...previous, d: day }]
  await wait(4000)
  expect(host.querySelector('a')).toBeNull()
})

it('withholds the workout prompt through grace and ignores uploads for other sessions', async () => {
  const savedAt = Date.now()
  await paint(<SmartFinishNotice workout={workout} savedAt={savedAt} />)
  expect(host.querySelector('a')).toBeNull()
  rows = [{ id: 'other', completedWorkoutId: 'unrelated', sport: 'run', start, end: workout.end }]
  await wait(10_000)
  expect(host.querySelector('a')?.getAttribute('href')).toBe(AUTOSYNC_RUN)
  expect(workoutTarget(mock.store.S, workout, rows)).toBe('missing')
  rows = [{ ...rows[0], completedWorkoutId: workout.id }]
  await wait(2000)
  expect(host.querySelector('a')).toBeNull()
  expect(workoutTarget(mock.store.S, workout, rows)).toBe('confirmed')
})

it('suppresses the offer on a failed read or when a link arrives during grace', async () => {
  readError = true
  await paint(<SmartFinishNotice workout={workout} savedAt={Date.now()} />)
  await wait(10_000)
  expect(host.textContent).toBe('')
  readError = false
  rows = [{ id: 'watch', completedWorkoutId: workout.id }]
  await wait(2000)
  expect(host.textContent).toBe('')
})

it('coalesces foreground events and keeps a steps-only receipt from confirming sleep', async () => {
  await paint(<SmartSleepNotice day={day} zone="UTC" />)
  const reads = mock.api.mock.calls.length
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(mock.api).toHaveBeenCalledTimes(reads)
  const preventNavigation = event => event.preventDefault()
  document.addEventListener('click', preventNavigation, { once: true })
  await act(async () => host.querySelector('a').click())
  expect(host.querySelector('a')).toBeNull()
  await wait(30_000)
  expect(host.querySelector(`a[href="${AUTOSYNC_INSTALL}"]`)).not.toBeNull()
  expect(host.querySelector(`a[href="${AUTOSYNC_RUN}"]`)).not.toBeNull()
})

it('offers a one-tap sync on Today for a connected athlete without a VANT workout, but does not launch on open', async () => {
  mock.store.S.workouts = []
  const { SmartSyncNow } = await import('./SmartSyncNotice.jsx')
  await paint(<SmartSyncNow />)
  const link = host.querySelector('a')
  expect(link?.getAttribute('href')).toBe('shortcuts://run-shortcut?name=VANT-AutoSync-wrapper-v21')
  expect(host.textContent).not.toMatch(/Checking for new records/)
  expect(mock.api).toHaveBeenCalledWith('/api/healthsync?status=1', expect.anything())
})

it('keeps the home action hidden when the pilot flag is absent', async () => {
  mock.store.config.smartSync = false
  const { SmartSyncNow } = await import('./SmartSyncNotice.jsx')
  await paint(<SmartSyncNow />)
  expect(host.querySelector('a')).toBeNull()
  expect(mock.api).not.toHaveBeenCalled()
})

it('prevents a second launch and rechecks the saved workout on iPhone foreground', async () => {
  const onReceipt = vi.fn()
  window.addEventListener('vant:healthsync-workouts', onReceipt)
  try {
    await paint(<SmartFinishNotice workout={workout} savedAt={Date.now()} />)
    await wait(10_000)
    const link = host.querySelector('a')
    expect(link?.getAttribute('href')).toBe('shortcuts://run-shortcut?name=VANT-AutoSync-wrapper-v21')
    const secondCancelled = []
    const simulateNavigation = event => {
      secondCancelled.push(event.defaultPrevented)
      event.preventDefault()
    }
    document.addEventListener('click', simulateNavigation)
    try { await act(async () => { link.click(); link.click() }) }
    finally { document.removeEventListener('click', simulateNavigation) }
    expect(secondCancelled).toEqual([false, true])
    await wait(1100)
    rows = [{ id: 'watch', completedWorkoutId: workout.id }]
    lastReceipt = 26
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pageshow'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(host.textContent).toContain('Watch data received')
    expect(onReceipt).toHaveBeenCalledTimes(1)
  } finally { window.removeEventListener('vant:healthsync-workouts', onReceipt) }
})
