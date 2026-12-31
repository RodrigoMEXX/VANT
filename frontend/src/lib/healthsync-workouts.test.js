import { describe, expect, it } from 'vitest'
import { matchStrengthWorkouts } from './healthsync-workouts.js'
import { hashId } from './weigh-ins.js'

const start = Date.parse('2026-10-10T11:00:00Z')
const lift = (id, offset = 0) => ({
  id, start: start + offset * 60000, end: start + (offset + 60) * 60000,
  entries: [{ id: 'squat', sets: [{ done: true, r: 10, w: 100 }] }],
})
const watch = (id, offset = 0) => ({
  id, start: start + offset * 60000, end: start + (offset + 45) * 60000, sport: 'strength', seconds: 2700,
})

describe('watch strength sessions', () => {
  it('uses one matching session and leaves cardio and nonoverlapping sessions separate', () => {
    const result = matchStrengthWorkouts([lift('gym')], [watch('watch', 5), { ...watch('run'), sport: 'run' }, watch('later', 80)])
    expect(result.byWorkout.get('gym')?.id).toBe('watch')
    expect(result.separate.map(row => row.id)).toEqual(['run', 'later'])
  })

  it('waits for a choice when either workout has two possible matches', () => {
    const remote = [watch('watch', 5)]
    const locals = [lift('a'), lift('b', 10)]
    const ambiguous = matchStrengthWorkouts(locals, remote)
    expect(ambiguous.byWorkout.size).toBe(0)
    expect(ambiguous.candidates.get('watch').map(w => w.id)).toEqual(['a', 'b'])
    expect(ambiguous.separate).toEqual([])
    const competing = matchStrengthWorkouts([lift('a')], [watch('watch'), watch('second', 5)])
    expect(competing.byWorkout.size).toBe(0)
    expect(competing.candidates.get('second').map(w => w.id)).toEqual(['a'])
    const confirmed = matchStrengthWorkouts(locals, [{ ...watch('watch'), completedWorkoutId: 'b' }])
    expect(confirmed.byWorkout.get('b')?.id).toBe('watch')
  })
})

it('counts exact imported copies once and preserves the confirmed link', async () => {
  const { healthActivitySources } = await import('./healthsync-workouts.js')
  const original = watch('original')
  const linked = { ...original, id: 'copy', completedWorkoutId: 'gym' }
  const later = watch('later', 80)
  const { health } = healthActivitySources({}, [original, linked, later])
  expect(health.map(row => row.id)).toEqual(['copy', 'later'])
  const reconciled = matchStrengthWorkouts([lift('gym')], health)
  expect(reconciled.byWorkout.get('gym').id).toBe('copy')
  expect(reconciled.separate.map(row => row.id)).toEqual(['later'])
})


it('resolves native and XML copies without a remote row, retaining distinct sessions', async () => {
  const { healthActivitySources } = await import('./healthsync-workouts.js')
  const base = { d: '2026-10-10', sport: 'run', min: 42, at: start, km: 8.2 }
  const xmlId = 'i' + hashId(`${start}|run|42`)
  const state = { activities: { [xmlId]: { ...base, src: 'import' }, native: { ...base, src: 'ah' },
    later: { ...base, at: start + 3600000, src: 'import' } } }
  const before = structuredClone(state)
  expect(healthActivitySources(state, []).activities.map(a => a.id).sort()).toEqual(['later', 'native'])
  expect(state).toEqual(before)
})

it('does not hide CSV activities with distinct notes or labels', async () => {
  const { healthActivitySources } = await import('./healthsync-workouts.js')
  const base = { d: '2026-10-10', sport: 'run', min: 42, at: start, km: 8.2 }
  const state = { activities: { csv: { ...base, src: 'import', title: 'Tempo', note: 'Track' },
    native: { ...base, src: 'ah' } } }
  expect(healthActivitySources(state, []).activities.map(a => a.id).sort()).toEqual(['csv', 'native'])
})

describe('post-workout exact receipt', () => {
  const gym = lift('gym')
  const exact = { ...watch('exact'), end: gym.end, seconds: 3600, kcal: 300 }
  it('does not use a plausible overlap or a link to a different workout', async () => {
    const { exactStudioWatch } = await import('./healthsync-workouts.js')
    expect(exactStudioWatch([gym], gym, [watch('overlap', 5)])).toBeUndefined()
    expect(exactStudioWatch([gym], gym, [{ ...exact, completedWorkoutId: 'different' }])).toBeUndefined()
    expect(exactStudioWatch([gym], gym, [exact])).toEqual(exact)
    expect(exactStudioWatch([gym], gym, [{ ...watch('linked', 5), completedWorkoutId: gym.id }])?.id).toBe('linked')
  })
  it('refuses ambiguous rows and overlapping local workouts rather than guessing', async () => {
    const { exactStudioWatch } = await import('./healthsync-workouts.js')
    expect(exactStudioWatch([gym], gym, [exact, { ...watch('other', 1), kcal: 410 }])).toBeUndefined()
    expect(exactStudioWatch([gym, lift('other', 1)], gym, [exact])).toBeUndefined()
    expect(exactStudioWatch([gym], gym, [{ ...exact, completedWorkoutId: gym.id }, { ...watch('other'), completedWorkoutId: gym.id }])).toBeUndefined()
  })
})

it('matches exact running and mixed sessions only with compatible canonical sports', async () => {
  const { exactStudioWatch } = await import('./healthsync-workouts.js')
  const run = { ...lift('run'), entries: [{ id:'treadmill', n:'Treadmill run', target:{mode:'cardio'}, sets:[{done:true, min:30, km:5}] }] }
  const mixed = { ...lift('hyrox'), entries:[...lift('gym').entries, ...run.entries] }
  const receipt = { ...watch('receipt'), end:run.end, seconds:3600, sport:'run', meters:5000 }
  expect(exactStudioWatch([run], run, [receipt])).toEqual(receipt)
  expect(exactStudioWatch([mixed], mixed, [{...receipt,sport:'hybrid'}])?.id).toBe('receipt')
  expect(exactStudioWatch([mixed], mixed, [{...receipt,sport:'strength'}])).toBeUndefined()
  expect(exactStudioWatch([run], run, [{...receipt,sport:'ride'}])).toBeUndefined()
  expect(exactStudioWatch([run], run, [receipt,{...receipt,id:'other',start:start+10_000}])).toBeUndefined()
  expect(exactStudioWatch([run,{...run,id:'other',start:start+10_000}], run, [receipt])).toBeUndefined()
  expect(exactStudioWatch([run], run, [{...receipt,completedWorkoutId:'other'}])).toBeUndefined()
})

it('automatically matches a uniquely close manual start/stop, but not a distinct short effort or an incoherent duration',async()=>{
 const {exactStudioWatch,studioWatchCandidates}=await import('./healthsync-workouts.js')
 const gym=lift('manual')
 const close={...watch('close'),start:gym.start+23000,end:gym.end-45000,seconds:3532,kcal:250}
 expect(exactStudioWatch([gym],gym,[close])).toEqual(close)
 expect(exactStudioWatch([gym],gym,[{...close,seconds:1800}])).toBeUndefined()
 const short={...gym,end:gym.start+20000}
 const nearby={...close,start:short.start+4000,end:short.end+4000,seconds:20}
 expect(exactStudioWatch([short],short,[nearby])).toEqual(nearby)
 expect(exactStudioWatch([short],short,[{...nearby,start:short.start+10000,end:short.end+10000}])).toBeUndefined()
 expect(exactStudioWatch([short],short,[{...nearby,start:short.end,end:short.end+20000}])).toBeUndefined()
 expect(exactStudioWatch([gym,lift('competing',1)],gym,[close])).toBeUndefined()
 expect(exactStudioWatch([gym],gym,[close,{...close,id:'second'}])).toBeUndefined()
 expect(studioWatchCandidates([gym],gym,[close,{...close,id:'linked-other',completedWorkoutId:'another'},{...close,id:'wrong-sport',sport:'hybrid'}]).map(x=>x.id)).toEqual(['close','wrong-sport'])
})
