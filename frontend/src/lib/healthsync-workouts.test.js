import { describe, expect, it } from 'vitest'
import { matchStrengthWorkouts } from './healthsync-workouts.js'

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

it('counts a persisted running link with a native log only once', () => {
  const run = { id: 'native-run', start, end: start + 20 * 60000, entries: [] }
  const linked = { ...watch('watch-run'), sport: 'run', smartMerge: { status: 'linked', workoutId: run.id } }
  const other = { ...watch('other-run', 80), sport: 'run', smartMerge: { status: 'independent' } }
  const result = matchStrengthWorkouts([run], [linked, other])
  expect(result.byWorkout.get(run.id)).toBe(linked)
  expect(result.separate).toEqual([other])
})
