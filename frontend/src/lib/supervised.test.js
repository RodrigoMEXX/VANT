import { describe, expect, it } from 'vitest'
import { assignedSessionsOn, canStartSupervisedWorkout, completedAssignedWorkout, isAssignedActive, isSupervised } from './supervised.js'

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
    expect(canStartSupervisedWorkout(S, ['lift'], monday, monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['run'], monday, monday)).toBe(true)
    expect(canStartSupervisedWorkout(S, ['lift', 'run'], monday, monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['mine'], monday, monday)).toBe(false)
    expect(canStartSupervisedWorkout(S, ['run'], '2026-11-24', monday)).toBe(false)
    S.active = { d: monday, routineIds: ['run'] }
    expect(isAssignedActive(S)).toBe(true)
    expect(canStartSupervisedWorkout(S, ['run'], monday, monday)).toBe(false)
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
    expect(canStartSupervisedWorkout(S, ['run'], monday, monday)).toBe(false)
  })

  it('allows published unfinished assignments within seven days on either side only', () => {
    const S = state()
    for (const today of ['2026-11-16', '2026-11-23', '2026-11-30']) {
      expect(canStartSupervisedWorkout(S, ['run'], monday, today)).toBe(true)
    }
    for (const today of ['2026-11-15', '2026-12-01']) {
      expect(canStartSupervisedWorkout(S, ['run'], monday, today)).toBe(false)
    }
    expect(canStartSupervisedWorkout(S, ['mine'], monday, monday)).toBe(false)
  })

  it('does not mark another scheduled occurrence completed just because the routine was previously performed', () => {
    const S = state()
    S.workouts = [{ d: '2026-11-09', routineIds: ['run'] }]
    expect(assignedSessionsOn(S, monday).find(s => s.ids[0] === 'run').done).toBe(false)
    expect(canStartSupervisedWorkout(S, ['run'], monday, monday)).toBe(true)
  })

  it('shows the published days earlier in the calendar week when assigned midweek', () => {
    const S = state()
    S.programme.startsOn = '2026-11-25'
    S.programme.startedOn = '2026-11-25'
    expect(planned(S, monday)).toEqual([['lift'], ['run']])
    expect(canStartSupervisedWorkout(S, ['run'], monday, '2026-11-25')).toBe(true)
    expect(planned(S, '2026-11-16')).toEqual([])
  })

  it('finds the existing completed record only within the permitted window', () => {
    const S = state()
    const record = { id: 'saved', d: '2026-11-24', scheduledDate: monday, routineIds: ['run'], entries: [{ id: 'x' }] }
    S.workouts = [record]
    expect(completedAssignedWorkout(S, ['run'], monday, '2026-11-30')).toBe(record)
    expect(completedAssignedWorkout(S, ['run'], monday, '2026-12-01')).toBeNull()
    S.active = { id: 'other' }
    expect(completedAssignedWorkout(S, ['run'], monday, monday)).toBeNull()
  })
})

it('shifts the whole coach week when the athlete starts on Thursday', () => {
  const S = state()
  S.programme = { ...S.programme, startsOn: '2026-11-26', startedOn: '2026-11-26', startMode: 'exact' }
  S.programmes['native-program'].weeks = [
    { days: { 1: ['lift', 'run'], 2: ['run'], 0: ['lift'] } },
    { days: { 1: ['run'] } },
  ]
  expect(planned(S, '2026-11-25')).toEqual([])
  expect(planned(S, '2026-11-26')).toEqual([['lift'], ['run']])
  expect(planned(S, '2026-11-27')).toEqual([['run']])
  expect(planned(S, '2026-12-02')).toEqual([['lift']])
  expect(planned(S, '2026-12-03')).toEqual([['run']])
})

it('starts with the first session when the plan has a rest day on Monday', () => {
  const S = state()
  S.programme = { ...S.programme, startsOn: '2026-11-26', startedOn: '2026-11-26', startMode: 'exact', startDayOffset: 1 }
  S.programmes['native-program'].weeks = [{ days: { 2: ['lift'], 3: ['run'] } }, { days: { 1: ['run'] } }]
  expect(planned(S, '2026-11-26')).toEqual([['lift']])
  expect(planned(S, '2026-11-27')).toEqual([['run']])
  expect(planned(S, '2026-12-02')).toEqual([['run']])
})

it('aligns coach weeks to Monday even if the athlete starts their calendar on Sunday', () => {
  const S = state()
  S.weekStart = 0
  S.programme = { ...S.programme, startMode: 'calendar' }
  S.programmes['native-program'].weeks = [{ days: { 0: ['lift'] } }, { days: { 1: ['run'] } }]
  expect(planned(S, '2026-11-29')).toEqual([['lift']])
  expect(planned(S, '2026-11-30')).toEqual([['run']])
})

it('treats a free session with no routine or occurrence as unassigned', () => {
  expect(isAssignedActive({ active: { id: 'free', d: '2026-12-12', entries: [] } })).toBe(false)
})
