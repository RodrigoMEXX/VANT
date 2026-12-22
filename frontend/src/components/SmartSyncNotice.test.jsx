// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queueSmartSyncWorkout, SmartFinishNotice, SmartMorningNotice, SmartSyncNow, SmartSyncPrompts, workoutTarget } from './SmartSyncNotice.jsx'
import { morningTarget } from '../lib/smart-sync.js'
import { backTarget } from '../lib/edge-swipe-back.js'

const mock = vi.hoisted(() => ({
  api: vi.fn(), toast: vi.fn(), ui: { sheets: [] },
  store: { user: { id: 'pilot' }, config: { smartSync: true, contextualSmartSync: true, healthsync: true }, S: {} },
}))
vi.mock('../lib/api.js', () => ({ api: mock.api }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/healthsync-freshness.js', () => ({
  isHealthSyncIPhone: () => true, HEALTHYSYNC_STORE_URL: 'https://apps.apple.com/mx/app/healthysync/id6776575569',
}))
vi.mock('../store/useStore.js', () => ({ useStore: Object.assign(fn => fn(mock.store), { getState: () => mock.store }) }))
vi.mock('../store/useUI.js', () => ({ useUI: fn => fn({ ...mock.ui, toast: mock.toast }) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const day = '2026-12-14'
const morning = Date.parse(day + 'T09:00:00Z')
const workout = { id: 'test', start: morning - 3600000, end: morning, d: day, entries: [] }
const previous = { d: '2026-12-13', sleep: 25200, hrv: 46, restingHr: 52 }
const watch = { id: 'watch', completedWorkoutId: workout.id, avgHr: 139 }
let root, host, daily, rows, lastReceipt, manual, readError, hidden
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(morning)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  sessionStorage.clear()
  localStorage.clear()
  mock.store.config.smartSync = true
  mock.store.config.contextualSmartSync = true
  mock.store.user = { id: 'pilot' }
  mock.store.sync = { server: '' }
  mock.store.config.healthsync = true
  mock.store.S = { reminder: { tz: 'UTC' }, workouts: [workout] }
  mock.ui.sheets = []
  daily = [previous]
  rows = []
  manual = false
  readError = false
  hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  lastReceipt = 25
  mock.toast.mockClear()
  mock.api.mockReset().mockImplementation(async url => {
    if (readError) throw new Error('offline')
    if (url.includes('/workouts?')) return { workouts: rows }
    if (url.startsWith('/api/readiness?')) return { current: { local_date: day, physiology: { sleep: { source: manual ? 'manual' : 'estimate' } } } }
    return { connected: true, verifiedAt: 1, scopes: ['recovery', 'workouts'], lastSync: lastReceipt, daily }
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  hidden.mockRestore()
  vi.useRealTimers()
})
const paint = component => act(async () => root.render(component))
const wait = ms => act(async () => vi.advanceTimersByTimeAsync(ms))
const dialog = () => host.querySelector('dialog[open]')
const morningNotice = () => <SmartMorningNotice day={day} zone="UTC" />
const tap = (...elements) => act(async () => {
  const blocked = []
  const preventNavigation = event => { blocked.push(event.defaultPrevented); event.preventDefault() }
  document.addEventListener('click', preventNavigation)
  try {
    for (const element of elements) element.click()
  } finally { document.removeEventListener('click', preventNavigation) }
  return blocked
})

it('opens a navigable sleep prompt on a morning app entry, with exactly two choices', async () => {
  const app = document.createElement('div')
  app.id = 'app'
  app.innerHTML = '<button data-back>Back</button>'
  document.body.append(app)
  try {
    await paint(<SmartSyncPrompts enabled />)
    expect(dialog()?.dataset.kind).toBe('sleep')
    expect(dialog().querySelectorAll('button, a')).toHaveLength(2)
    expect(dialog().querySelector('a')).toBeNull()
    expect(backTarget()).not.toBeNull()
    expect(dialog()).not.toBeNull()
    expect(mock.toast).not.toHaveBeenCalled()
  } finally { app.remove() }
})

it('withholds the prompt when Apple Health data is current, unverified, or the account is outside the pilot', async () => {
  daily = [{ ...previous, d: day }]
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()).toBeNull()
  await paint(null)
  mock.store.config.smartSync = false
  mock.api.mockClear()
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()).toBeNull()
  expect(mock.api).not.toHaveBeenCalled()
  mock.store.config.smartSync = true
  mock.api.mockResolvedValue({ connected: true, scopes: ['recovery'], daily: [previous] })
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()).toBeNull()
})

it('checks morning only and distinguishes sleep, recovery, manual sleep and incomplete coverage', async () => {
  expect(morningTarget({ daily, truncated: true, scopes: ['recovery'] }, day)).toBe('ignore')
  expect(morningTarget({ daily, scopes: ['recovery'] }, day).state).toBe('sleep')
  expect(morningTarget({ daily, scopes: ['recovery'] }, day, true).state).toBe('recovery')
  manual = true
  vi.setSystemTime(morning - 4 * 3600000)
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()).toBeNull()
  expect(mock.api.mock.calls.some(([url]) => url.includes('days=14'))).toBe(false)
  await wait(3600000)
  expect(dialog()?.dataset.kind).toBe('recovery')
})

it('persists a declined morning prompt across remounts and keeps the manual entry', async () => {
  await paint(morningNotice())
  await tap(dialog().querySelector('button.plain'))
  await paint(null)
  await paint(<>{morningNotice()}<SmartSyncNow /></>)
  expect(dialog()).toBeNull()
  expect(host.querySelector('.smart-sync-notice button')).not.toBeNull()
  await paint(null)
  mock.store.user = { id: 'other' }
  await paint(morningNotice())
  expect(dialog()).not.toBeNull()
})

it('waits until after save and ignores a workout upload without the expected statistics', async () => {
  const savedAt = Date.now()
  await paint(<SmartFinishNotice workout={workout} savedAt={savedAt} />)
  expect(dialog()).toBeNull()
  rows = [{ ...watch, completedWorkoutId: 'unrelated' }]
  await wait(10_000)
  expect(dialog()?.dataset.kind).toBe('workout')
  expect(workoutTarget(mock.store.S, workout, rows)).toBe('missing')
  const previousWatch = { ...watch, id: 'earlier', completedWorkoutId: 'other', sport: 'strength', start: 1, end: 2 }
  const incomplete = { ...watch, avgHr: null, sport: 'strength', start: workout.start, end: workout.end }
  expect(workoutTarget(mock.store.S, workout, [previousWatch, incomplete])).toBe('missing')
  expect(workoutTarget(mock.store.S, workout, [watch])).toBe('confirmed')
})

it('checks saved workouts after navigation, serializes the prompts and remembers a rejected session', async () => {
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()?.dataset.kind).toBe('sleep')
  await tap(dialog().querySelector('button.plain'))
  mock.ui.sheets = [{ id: 'summary' }]
  await act(async () => queueSmartSyncWorkout(workout, Date.now(), 'summary'))
  mock.ui.sheets = []
  await paint(<SmartSyncPrompts enabled />)
  await wait(10_000)
  expect(host.querySelectorAll('dialog[open]')).toHaveLength(1)
  expect(dialog()?.dataset.kind).toBe('workout')
  await tap(dialog().querySelector('button.plain'))
  await act(async () => queueSmartSyncWorkout(workout, Date.now()))
  await wait(10_000)
  expect(dialog()).toBeNull()
})

it('resolves a pending workout after reopening VANT and receiving its exact statistics', async () => {
  daily = [{ ...previous, d: day }]
  await paint(<SmartSyncPrompts enabled />)
  await act(async () => queueSmartSyncWorkout(workout, Date.now()))
  await wait(10_000)
  const button = dialog().querySelector('button.primary')
  await tap(button, button)
  expect(dialog()).toBeNull()
  expect(mock.toast).toHaveBeenCalledExactlyOnceWith('Waiting for HealthySync to send data. You can continue.')
  mock.toast.mockClear()
  await paint(null)
  rows = [{ ...watch, completedWorkoutId: 'other' }]
  lastReceipt++
  await paint(<SmartSyncPrompts enabled />)
  await wait(60_000)
  expect(mock.toast).not.toHaveBeenCalled()
  rows = [watch]
  lastReceipt++
  await wait(60_000)
  expect(mock.toast).toHaveBeenCalledExactlyOnceWith('Watch data received')
})

it('detects stand-alone workouts in the background with no VANT session', async () => {
  mock.store.S.workouts = []
  const receipt = vi.fn()
  window.addEventListener('vant:healthsync-workouts', receipt)
  try {
    await paint(<SmartSyncPrompts enabled />)
    expect(receipt).not.toHaveBeenCalled()
    rows = [{ id: 'stand-alone', sport: 'run', start: morning - 100000, end: morning }]
    lastReceipt++
    await wait(60_000)
    expect(receipt).toHaveBeenCalled()
    expect(mock.toast).not.toHaveBeenCalled()
  } finally { window.removeEventListener('vant:healthsync-workouts', receipt) }
})

it('suppresses the finish modal on an error or when the watch data is already received', async () => {
  readError = true
  await paint(<SmartFinishNotice workout={workout} savedAt={Date.now()} />)
  await wait(10_000)
  expect(dialog()).toBeNull()
  readError = false
  rows = [watch]
  await wait(2000)
  expect(dialog()).toBeNull()
})

it('keeps the new contextual experience off when only legacy Smart Sync is enabled', async () => {
  mock.store.config.contextualSmartSync = false
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog()).toBeNull()
  expect(mock.api).not.toHaveBeenCalled()
  mock.store.config.contextualSmartSync = true
})

const pendingKey = () => 'vant.smart-sync.pending:' + JSON.stringify([mock.store.sync?.server || '', mock.store.user.id])
const savedPending = () => JSON.parse(localStorage.getItem(pendingKey()) || '[]')
const seedPending = goal => localStorage.setItem(pendingKey(), JSON.stringify([goal]))

it('describes checking existing receipts rather than starting a transfer', async () => {
  await paint(<SmartSyncPrompts enabled />)
  expect(dialog().textContent).toContain('HealthySync')
  expect(dialog().querySelector('button.primary').textContent).toBe('Check received data')
  await tap(dialog().querySelector('button.primary'))
  expect(mock.toast).toHaveBeenCalledWith('Waiting for HealthySync to send data. You can continue.')
  expect(savedPending()[0]).toMatchObject({ kind: 'sleep', day, createdAt: morning })
})

it('drops expired pending goals without claiming data arrived', async () => {
  daily = [{ ...previous, d: day }]
  seedPending({ kind: 'workout', day, workoutId: workout.id, createdAt: morning - 25 * 3600000 })
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()).toEqual([])
  expect(mock.toast).not.toHaveBeenCalled()
})

it('clears a pending workout if the session no longer exists', async () => {
  daily = [{ ...previous, d: day }]
  seedPending({ kind: 'workout', day, workoutId: workout.id, createdAt: morning })
  mock.store.S.workouts = []
  readError = true
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()).toEqual([])
  expect(mock.toast).not.toHaveBeenCalled()
})

it('does not keep pending recovery after its source scope is withdrawn', async () => {
  seedPending({ kind: 'recovery', day, createdAt: morning })
  mock.api.mockResolvedValue({ connected: true, verifiedAt: 1, scopes: ['workouts'], daily: [] })
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()).toEqual([])
  expect(mock.toast).not.toHaveBeenCalled()
})

it('does not poll pending goals when contextual prompts are disabled', async () => {
  seedPending({ kind: 'workout', day, workoutId: workout.id, createdAt: morning })
  await paint(<SmartSyncPrompts enabled={false} />)
  expect(mock.api).not.toHaveBeenCalled()
  expect(savedPending()).toHaveLength(1)
})


it('expires a waiting goal while the app is open, without a success message', async () => {
  daily = [{ ...previous, d: day }]
  seedPending({ kind: 'workout', day, workoutId: workout.id, createdAt: morning - 24 * 3600000 + 30_000 })
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()).toHaveLength(1)
  await wait(60_000)
  expect(savedPending()).toEqual([])
  expect(mock.toast).not.toHaveBeenCalled()
})

it('never loads pending goals from the previous account', async () => {
  daily = [{ ...previous, d: day }]
  seedPending({ kind: 'workout', day, workoutId: workout.id, createdAt: morning })
  const oldKey = pendingKey()
  await paint(<SmartSyncPrompts enabled />)
  mock.store.user = { id: 'other' }
  rows = [watch]
  await paint(<SmartSyncPrompts enabled />)
  await wait(60_000)
  expect(savedPending()).toEqual([])
  expect(JSON.parse(localStorage.getItem(oldKey))).toHaveLength(1)
  expect(mock.toast).not.toHaveBeenCalled()
})

it('migrates a legacy pending goal once, without expiring it early at UTC midnight', async () => {
  const late = Date.parse('2026-12-15T01:00:00Z') // 19:00 on Dec 14 in Mexico City
  vi.setSystemTime(late)
  seedPending({kind:'workout', day, workoutId:workout.id})
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()[0]).toMatchObject({createdAt:late, workoutId:workout.id})
  await paint(null)
  vi.setSystemTime(late + 2 * 3600000)
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()[0].createdAt).toBe(late)
  await paint(null)
  vi.setSystemTime(late + 24 * 3600000 + 1)
  await paint(<SmartSyncPrompts enabled />)
  expect(savedPending()).toEqual([])
  expect(mock.toast).not.toHaveBeenCalled()
})


it('does not reuse a pending goal after moving to another server', async () => {
  mock.store.sync.server = 'https://staging-a.example'
  daily = [{ ...previous, d: day }]
  seedPending({kind:'workout', day, workoutId:workout.id, createdAt:morning})
  const oldKey = pendingKey()
  await paint(<SmartSyncPrompts enabled />)
  mock.store.sync.server = 'https://staging-b.example'
  rows = [watch]
  await paint(<SmartSyncPrompts enabled />)
  await wait(60_000)
  expect(savedPending()).toEqual([])
  expect(JSON.parse(localStorage.getItem(oldKey))).toHaveLength(1)
  expect(mock.toast).not.toHaveBeenCalled()
})

it('ignores a late receipt when eligibility is withdrawn during the in-flight check', async () => {
  seedPending({kind:'sleep', day, createdAt:morning})
  let finish
  const delayed = new Promise(resolve => { finish = resolve })
  mock.api.mockImplementation(async url => url.includes('days=14') ? delayed :
    { connected:true, verifiedAt:1, scopes:['recovery','workouts'], lastSync:1, daily:[] })
  await paint(<SmartSyncPrompts enabled />)
  expect(mock.api.mock.calls.some(([url]) => url.includes('days=14'))).toBe(true)
  mock.store.config.healthsync = false
  await paint(<SmartSyncPrompts enabled />)
  await act(async () => finish({connected:true,verifiedAt:1,scopes:['recovery'],daily:[{d:day,sleep:24000}]}))
  expect(mock.toast).not.toHaveBeenCalled()
})
