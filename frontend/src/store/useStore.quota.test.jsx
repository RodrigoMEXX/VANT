// @vitest-environment happy-dom

/* Storage full: the copy can no longer be saved, but the marker and the dirty flag (small keys)
   still could. A pull adopted another device's workouts in memory and moved the marker to their
   revision; after a restart the older saved copy loaded as one in step with that revision, said
   "synced", and its next push (a matching conditional one) deleted those workouts from the
   server and from the other device. (QA 2026-10-06, also in v1.3.9.) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ api: null }))
vi.mock('../lib/api.js', () => ({ api: (...a) => h.api(...a), setRemoteAuth: () => {} }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast: () => {} }) } }))

const clone = v => JSON.parse(JSON.stringify(v))
const w = (id, d = '2026-09-01') => ({ id, d, start: 1, end: 2, entries: [] })
const ids = st => (st?.workouts || []).map(x => x.id).sort()
const httpError = (status, data) => Object.assign(new Error('HTTP ' + status), { status, data })

let srv
function server(doc) {
  srv = { doc: clone(doc) }
  h.api = async (path, opts = {}) => {
    const method = opts.method || 'GET'
    const body = opts.body ? JSON.parse(opts.body) : undefined
    if (method === 'GET' && path === '/api/data/rev') return { rev: srv.doc._rev }
    if (method === 'GET' && path === '/api/data') return { state: clone(srv.doc), rev: srv.doc._rev }
    if (method === 'PUT') {
      if (body.baseRev != null && body.baseRev !== srv.doc._rev) throw httpError(409, { error: 'conflict', rev: srv.doc._rev, state: clone(srv.doc) })
      srv.doc = { ...body.state, _rev: srv.doc._rev + 1 }
      return { ok: true, rev: srv.doc._rev }
    }
    throw new Error('unexpected ' + path)
  }
}
async function openApp() {
  vi.resetModules()
  const m = await import('./useStore.js')
  m.useStore.setState({ user: { id: 'u1' }, ready: true })
  return m
}

let full = false
let backupFull = false
const realSet = Storage.prototype.setItem
// (spied before the first write: happy-dom keeps the method a storage first used)
vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
  if ((full && k === 'gym_state_v1') || (backupFull && k.startsWith('gym_workout_recovery:'))) throw new DOMException('quota', 'QuotaExceededError')
  return realSet.call(this, k, v)
})
beforeEach(() => {
  localStorage.clear(); full = false; backupFull = false
  localStorage.setItem('gym_owner', 'u1')
})
afterEach(() => { localStorage.clear() })

describe('a full storage never lets the marker run ahead of the saved copy', () => {
  it('a restart after a pull that could not be saved merges, and the other device\'s workouts stay', async () => {
    let m = await openApp()
    const DEF = m.DEF
    server({ ...clone(DEF), _ts: 100, workouts: [w('w1')], _rev: 1 })
    await m.useStore.getState().pullState()          // in step at rev 1, saved
    full = true
    srv.doc = { ...clone(srv.doc), _ts: 200, workouts: [w('w1'), w('b1', '2026-09-02'), w('b2', '2026-09-03')], _rev: 2 }
    await m.useStore.getState().pullState()          // adopted in memory, not saved
    expect(ids(m.useStore.getState().S)).toEqual(['b1', 'b2', 'w1'])
    // restart, still full
    m = await openApp()
    expect(ids(m.useStore.getState().S)).toEqual(['w1'])   // the older saved copy
    await m.useStore.getState().pullState()
    m.useStore.getState().update(s => { s.restSec = 45 })
    await m.useStore.getState().pushState()
    expect(ids(srv.doc)).toEqual(['b1', 'b2', 'w1'])
    expect(srv.doc.restSec).toBe(45)
  })
})

describe('VANT-004: interrupted offline workout', () => {
  it('recovers the last completed set after local storage refuses an update', async () => {
    let m = await openApp()
    const active = { id: 'synthetic-session', entries: [{ id: 'synthetic-exercise', sets: [{ reps: 8, weight: 42, done: true }] }] }
    m.useStore.getState().update(s => { s.active = { ...active, entries: [] } }, false)
    full = true
    m.useStore.getState().update(s => { s.active = active }, false)
    expect(m.useStore.getState().S.active).toEqual(active)
    full = false
    m = await openApp()
    await m.useStore.getState().restoreWorkoutDraft()
    expect(m.useStore.getState().S.active).toEqual(active)
  })
  it('keeps the draft and blocks finalization and watch acknowledgement when both stores fail', async () => {
    const { useStore } = await openApp()
    const active = { id: 'offline-finish', entries: [{ id: 'lift', sets: [{ done: true, w: 20, r: 6 }] }] }
    full = backupFull = true
    useStore.getState().update(s => { s.active = active }, false)
    await vi.waitFor(() => expect(useStore.getState().workoutStorage).toBe('failed'))
    const finish = () => useStore.getState().update(s => {
      s.workouts.push({ id: active.id, entries: active.entries })
      s.active = null
    }, false, true)
    expect(finish()).toBe(false)
    expect(useStore.getState().S.active).toEqual(active)
    expect(useStore.getState().S.workouts).toEqual([])
    expect(useStore.getState().exportWorkoutRecovery().active).toEqual(active)
    await expect(Promise.resolve().then(() => useStore.getState().saveNow())).rejects.toThrow('Workout not saved')
    full = backupFull = false
    expect(useStore.getState().retryWorkoutStorage()).toBe(true)
    expect(finish()).toBe(true)
    expect(useStore.getState().workoutStorage).toBeNull()
    expect(ids(JSON.parse(localStorage.getItem('gym_state_v1')))).toEqual([active.id])
  })

})

it('offers a conflicting recovery copy without overwriting the newer profile or exposing it to another account', async () => {
  let m = await openApp()
  const first = { id: 'first', start: 1, entries: [] }
  const latest = { id: 'latest', start: 2, entries: [] }
  m.useStore.getState().update(s => { s.active = first }, false)
  full = true
  m.useStore.getState().update(s => { s.active.entries = [{ id: 'lift', sets: [{ done: true, w: 55, r: 5 }] }] }, false)
  expect(m.useStore.getState().workoutStorage).toBe('backup')
  full = false
  const original = JSON.parse(localStorage.getItem('gym_state_v1'))
  localStorage.setItem('gym_state_v1', JSON.stringify({ ...original, active: latest, _ts: original._ts + 1 }))
  localStorage.setItem('gym_state_wid', 'other-tab')
  m = await openApp()
  await m.useStore.getState().restoreWorkoutDraft()
  expect(m.useStore.getState().workoutStorage).toBe('conflict')
  expect(m.useStore.getState().S.active).toEqual(latest)
  const exported = m.useStore.getState().exportWorkoutRecovery()
  expect(exported.active.entries[0].sets[0]).toEqual({ done: true, w: 55, r: 5 })
  expect(m.useStore.getState().restoreWorkoutRecovery(exported)).toBe(false)
  localStorage.setItem('gym_owner', 'u2')
  m = await openApp()
  await m.useStore.getState().restoreWorkoutDraft()
  expect(m.useStore.getState().workoutStorage).toBeNull()
  expect(m.useStore.getState().restoreWorkoutRecovery(exported)).toBe(false)
})

it('keeps a watch set queued until a recovery conflict has been cleared', async () => {
  const { useStore } = await openApp()
  const { applyEvents, ackedIds, bindWatchActions, _resetWatchSync } = await import('../lib/watch-sync.js')
  const active = { id: 'conflicted', entries: [{ id: '0025', sets: [{ done: false, w: 20, r: 6 }] }] }
  useStore.getState().update(s => { s.active = active }, false)
  useStore.setState({ workoutStorage: 'conflict' })
  full = true
  const event = { id: 'queued-set', wid: active.id, exId: '0025', entryIdx: 0, setIdx: 0, type: 'setDone', w: 20, r: 6 }
  const getState = useStore.getState
  bindWatchActions({ setDone: () => getState().update(s => { s.active.entries[0].sets[0].done = true }, false) })
  try {
    expect(applyEvents([event], getState)).toEqual([])
    expect(ackedIds()).not.toContain(event.id)
    expect(JSON.parse(localStorage.getItem('gym_state_v1')).active.entries[0].sets[0].done).toBe(false)

    full = false
    expect(getState().dismissWorkoutRecovery()).toBe(true)
    expect(applyEvents([event], getState)).toEqual([event.id])
    expect(JSON.parse(localStorage.getItem('gym_state_v1')).active.entries[0].sets[0].done).toBe(true)
  } finally {
    _resetWatchSync()
  }
})

describe('completed workout recovery export', () => {
  it('exports only unsaved imported workouts and restores them to their original account after a restart', async () => {
    let m = await openApp()
    const saved = { ...w('existing'), entries: [{id:'squat',sets:[{w:10,r:7,done:true}]}] }
    const imported = { ...w('imported','2026-09-02'), entries: [{id:'squat',sets:[{w:42,r:8,done:true}]}] }
    server({ ...clone(m.DEF), _ts:100, workouts:[saved], _rev:1 })
    await m.useStore.getState().pullState()
    // The same merger called by the History import sheet.
    const { mergeImport } = await import('../lib/import-csv.js')
    full = true
    m.useStore.getState().update(s => mergeImport(s,{workouts:[imported],customEx:[]}), false)
    expect(ids(m.useStore.getState().S)).toEqual(['existing','imported'])
    expect(m.useStore.getState().workoutStorage).toBe('failed')
    const file = clone(m.useStore.getState().exportWorkoutRecovery())
    expect(file.active).toBeNull()
    expect(file.workouts.map(row=>row.workout.id)).toEqual(['imported'])
    expect(file.owner).toBe('u1')
    full = false
    m = await openApp()
    expect(ids(m.useStore.getState().S)).toEqual(['existing'])
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(true)
    expect(ids(JSON.parse(localStorage.getItem('gym_state_v1')))).toEqual(['existing','imported'])
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(true) // idempotent
    expect(ids(m.useStore.getState().S)).toEqual(['existing','imported'])
    m.useStore.getState().setUser({id:'u2'})
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(false)
  })

  it('excludes unrelated records and refuses partial recovery, deletions and foreign ownership', async () => {
    let m=await openApp()
    const newWorkout={...w('unsaved'), entries:[{id:'custom-a',sets:[{w:20,r:6,done:true}]}]}
    server({...clone(m.DEF),_ts:100,workouts:[w('old')],_rev:1})
    await m.useStore.getState().pullState()
    full=true
    m.useStore.getState().update(s=>{
      s.workouts.push(newWorkout)
      s.customEx.push({id:'custom-a',n:'Synthetic lift A'},{id:'unrelated',n:'Not needed'})
    },false)
    const file=clone(m.useStore.getState().exportWorkoutRecovery())
    expect(file.workouts.map(row=>row.workout.id)).toEqual(['unsaved'])
    expect(file.customEx.map(c=>c.id)).toEqual(['custom-a'])
    m=await openApp()
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(false)
    expect(ids(m.useStore.getState().S)).toEqual(['old'])
    full=false
    expect(m.useStore.getState().restoreWorkoutRecovery({...file,owner:'u2'})).toBe(false)
    m.useStore.getState().update(s=>{s.deleted={...s.deleted,workouts:{unsaved:Date.now()}}},false)
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(false)
    expect(ids(m.useStore.getState().S)).toEqual(['old'])
    expect(m.useStore.getState().S.customEx).toEqual([])
  })

  it('preserves the changed version of a completed workout but refuses to overwrite a newer copy', async () => {
    let m = await openApp()
    const saved = {...w('edit'), entries:[{id:'squat',sets:[{w:20,r:6,done:true}]}]}
    server({...clone(m.DEF),_ts:100,workouts:[saved],_rev:1})
    await m.useStore.getState().pullState()
    full=true
    m.useStore.getState().update(s=>{s.workouts[0].entries[0].sets[0].w=30},false)
    const file=clone(m.useStore.getState().exportWorkoutRecovery())
    expect(file.workouts[0].workout.entries[0].sets[0].w).toBe(30)
    full=false
    m=await openApp()
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(true)
    expect(m.useStore.getState().S.workouts[0].entries[0].sets[0].w).toBe(30)
    m.useStore.getState().update(s=>{s.workouts[0].entries[0].sets[0].w=40},false)
    expect(m.useStore.getState().restoreWorkoutRecovery(file)).toBe(false)
    expect(m.useStore.getState().S.workouts[0].entries[0].sets[0].w).toBe(40)
  })
})
