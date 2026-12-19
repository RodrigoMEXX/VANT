// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'

const { api } = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api, setRemoteAuth: vi.fn() }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast: vi.fn() }) } }))

const athlete = { id: 'athlete', managedAccess: { role: 'athlete', required: false, state: 'active_athlete' } }
const draft = { id: 'active-session', start: 1, entries: [{ id: 'lift', sets: [{ r: 8, w: 42, done: true }] }] }
const seed = owner => {
  localStorage.setItem('gym_owner', athlete.id)
  localStorage.setItem('gym_user', JSON.stringify(athlete))
  localStorage.setItem('gym_state_owner', owner)
  localStorage.setItem('gym_state_wid', 'test-device')
  localStorage.setItem('gym_state_v1', JSON.stringify({ active: draft, routines: [{ id: 'routine', name: 'Local', ex: [] }] }))
}
const open = async () => {
  vi.resetModules()
  return (await import('./useStore.js')).useStore
}
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); api.mockReset() })

it('boots the owned athlete copy immediately offline and keeps the finished session through reopening', async () => {
  seed(athlete.id)
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  let store = await open()
  await store.getState().boot()
  expect(api).not.toHaveBeenCalled()
  expect(store.getState().canTrainOffline(athlete.id)).toBe(true)
  expect(store.getState().S.routines[0].name).toBe('Local')
  expect(store.getState().S.active).toEqual(draft)
  expect(store.getState().update(s => {
    s.workouts.push({ ...draft, end: 2, d: '2026-12-19', vol: 336 })
    s.active = null
  }, true, true)).toBe(true)
  store.setState({ user: null, ready: false })
  store = await open()
  await store.getState().boot()
  expect(store.getState().S.active).toBeNull()
  expect(store.getState().S.workouts).toEqual([{ ...draft, end: 2, d: '2026-12-19', vol: 336 }])
  const sent = []
  api.mockImplementation(async (path, options) => {
    if (path === '/api/data' && options?.method === 'PUT') {
      sent.push(JSON.parse(options.body))
      return { ok: true, rev: 2 }
    }
    if (path === '/api/data') return { rev: 1, state: { _ts: 1, routines: [{ id: 'routine', name: 'Local', ex: [] }], workouts: [] } }
    if (path === '/api/data/rev') return { rev: 2 }
    throw new Error('Unexpected request ' + path)
  })
  online.mockReturnValue(true)
  window.dispatchEvent(new Event('online'))
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].baseRev).toBe(1)
  expect(sent[0].state.workouts.map(workout => workout.id)).toEqual([draft.id])
  expect(sent[0].state.workouts[0].entries).toEqual(draft.entries)
  await vi.waitFor(() => expect(store.getState().sync.pending).toBe(false))

})

it('rejects a mismatched owner and an online 403 without deleting the stored draft', async () => {
  seed('other-account')
  const store = await open()
  expect(store.getState().canTrainOffline(athlete.id)).toBe(false)
  api.mockImplementation(async path => {
    if (path === '/api/config') return { signed_in: true, managed_access: true }
    throw Object.assign(new Error('revoked'), { status: 403 })
  })
  await store.getState().boot()
  expect(store.getState().user).toBeNull()
  expect(localStorage.getItem('gym_user')).toBeNull()
  expect(JSON.parse(localStorage.getItem('gym_state_v1')).active).toEqual(draft)
  expect(store.getState().canTrainOffline(athlete.id)).toBe(false)
})
