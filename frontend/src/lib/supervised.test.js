import { describe, expect, it } from 'vitest'
import { assignedSessionsOn, canStartSupervisedWorkout, isAssignedActive, isSupervised } from './supervised.js'

const origin = { kind: 'trainer-program', programId: 'program', trainerId: 'coach' }
const state = () => ({
  routines: [
    { id: 'lift', name: 'Strength', origin, ex: [{ id: '0025' }] },
    { id: 'run', name: 'Running', origin, ex: [{ id: '0027' }] },
    { id: 'mine', name: 'My routine', ex: [{ id: '0025' }] },
  ],
  programmes: { 'native-program': {
    id: 'native-program', name: 'Coach plan', src: origin, weeks: [{ days: { 1: ['lift', 'run'] } }],
  } },
  programme: { id: 'native-program', startsOn: '2026-11-23', startedOn: '2026-11-23' },
  workouts: [],
  week: { 1: ['mine'] },
  dayPlan: { '2026-11-23': 'mine' },
})
const planned = (S, date) => assignedSessionsOn(S, date).map(s => s.ids)
const monday = '2026-11-23'

describe('supervised athlete session access', () => {
  it('uses the explicit server role and the assigned programme instead of personal scheduling', () => {
    expect(isSupervised({ trainers: { roles: { athlete: true } } })).toBe(false)
    expect(isSupervised({ trainers: { roles: { supervised: true } } })).toBe(true)
    expect(planned(state(), monday)).toEqual([['lift'], ['run']])
    expect(planned(state(), '2026-11-16')).toEqual([])
    expect(planned(state(), '2026-11-30')).toEqual([])
  })

  it('uses authoritative approved moves without accepting personal or unrelated exercises', () => {
    const S = state()
    S.supervisedSchedule = { [monday]: ['run'], '2026-11-24': ['lift', 'mine'] }
    expect(planned(S, monday)).toEqual([['run']])
    expect(planned(S, '2026-11-24')).toEqual([['lift']])
    S.supervisedSchedule[monday] = []
    expect(planned(S, monday)).toEqual([])
  })

  it('starts only one outstanding assigned session and can resume a valid active workout', () => {
    const S = state()
    S.workouts = [{ d: monday, routineIds: ['lift'] }]
    expect(canStartSupervisedWorkout(S, ['lift'], monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['run'], monday)).toBe(true)
    expect(canStartSupervisedWorkout(S, ['lift', 'run'], monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['mine'], monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['run'], '2026-11-24')).toBe(false)
    S.active = { d: monday, routineIds: ['run'] }
    expect(isAssignedActive(S)).toBe(true)
    expect(canStartSupervisedWorkout(S, ['run'], monday)).toBe(false)
    S.active = { ...S.active, editingWorkoutId: 'previous' }
    expect(isAssignedActive(S)).toBe(false)
  })

  it('resumes and marks a future assignment completed using its scheduled date', () => {
    const S = state()
    S.active = { d: '2026-11-22', scheduledDate: monday, routineIds: ['run'] }
    expect(isAssignedActive(S)).toBe(true)
    S.active = null
    S.workouts = [{ d: '2026-11-22', scheduledDate: monday, routineIds: ['run'] }]
    expect(assignedSessionsOn(S, monday).find(s => s.ids[0] === 'run').done).toBe(true)
    expect(canStartSupervisedWorkout(S, ['run'], monday)).toBe(false)
  })
})
