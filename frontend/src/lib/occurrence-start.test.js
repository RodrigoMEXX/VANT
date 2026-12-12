import { describe, expect, it } from 'vitest'
import { referenceForPlannedStart } from './occurrence-start.js'
import { buildCompletedWorkout } from './finish-workout.js'
import { mergeStates } from './sync-merge.js'

const date = '2026-11-23'
const p = 'p'
const routine = { id: 'r', _ts: 17, name: 'Demo', ex: [{ id: '0025' }] }
const occurrence = { id: 'morning', run: 'run', routineId: 'r', trainerId: 'coach', programId: p, date,
  revisions: [{ id: 'revision', sourceStamp: 17, date }] }
const state = { routineOrder: ['r'], routines: [routine], programme: { id: p, occurrenceRun: 'run' },
  programmes: { [p]: { src: { kind: 'trainer-program', trainerId: 'coach', programId: p } } },
  trainingOccurrences: { version: 1, items: { [occurrence.id]: occurrence } }, edited: { trainingOccurrences: 7 } }

describe('planning references on device', () => {
  it('only takes an exact unclaimed occurrence for the installed snapshot', () => {
    expect(referenceForPlannedStart(state, ['r'], date)).toEqual({ id: 'morning', revision: 'revision' })
    expect(referenceForPlannedStart(state, ['r', 'other'], date)).toBeNull()
    const oldRoutines = { ...state, routines: [{ ...routine, _ts: 12 }] }
    expect(referenceForPlannedStart(oldRoutines, ['r'], date)).toBeNull()
    const claimed = structuredClone(state)
    claimed.trainingOccurrences.items.morning.workoutId = 'done'
    expect(referenceForPlannedStart(claimed, ['r'], date)).toBeNull()
  })

  it('retains the start reference through pause/resume and offline state merging', () => {
    const reference = referenceForPlannedStart(state, ['r'], date)
    const start = Date.parse(date + 'T15:00:00Z')
    const active = { id: 'actual', d: date, scheduledDate: date, start, occurrence: reference, routineIds: ['r'], supervised: true, entries: [] }
    const restored = JSON.parse(JSON.stringify({ ...active, pausedAt: start + 30000 }))
    const done = buildCompletedWorkout({ ...restored, pausedAt: undefined }, { end: start + 120000 })
    expect(done.occurrence).toEqual(reference)
    expect(done.scheduledDate).toBe(date)
    const merged = mergeStates({ ...state, workouts: [done] }, { ...state, edited: { trainingOccurrences: 2 }, trainingOccurrences: undefined, workouts: [] })
    expect(merged.trainingOccurrences.items.morning.id).toBe('morning')
    expect(merged.workouts.map(row => row.occurrence)).toEqual([reference])
  })
})
