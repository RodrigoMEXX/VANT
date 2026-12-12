import { describe, expect, it } from 'vitest'
import { trainerSummary, assignmentWeek } from './selectors.js'

const member = (id, summary = {}, extra = {}) => ({
  member: { id, name: id.toUpperCase() },
  levels: { metrics: 'view', plans: 'view' },
  summary: { shares: ['metrics', 'plans'], flags: [], ...summary },
  ...extra,
})

describe('trainerSummary', () => {
  it('counts registered sessions and planned days independently for athletes who shared them', () => {
    const members = [
      member('ana', { week: { done: 2, planned: 4 } }),
      member('sol', { week: { done: 1, planned: 0 }, lastWorkout: null }),
      member('ana', { week: { done: 2, planned: 4 } }),
      member('hidden', {}, { levels: { metrics: 'off', bodyweight: 'off', plans: 'view' }, summary: { shares: ['plans'], flags: [{ kind: 'weight', delta: -5 }] } }),
      member('paused', { week: { done: 9, planned: 9 } }, { paused: 'trainer-left' }),
    ]
    expect(trainerSummary(members)).toEqual({ active: 3, recorded: 3, plannedDays: 4, attention: 0 })
    expect(trainerSummary([members[3]]).recorded).toBeNull()
  })

  it('treats concerns and pending suggestions as attention, but a PR as positive news', () => {
    const members = [
      member('pr', { flags: [{ kind: 'pr', n: 1 }] }),
      member('missed', { flags: [{ kind: 'missed', n: 2 }] }),
      member('pending', { flags: [{ kind: 'pending', n: 1 }] }),
      member('paused', { flags: [{ kind: 'inactive', days: 10 }] }, { paused: 'role-ended' }),
    ]
    expect(trainerSummary(members).attention).toBe(2)
  })

})

it('keeps the initial week for an exact-date assignment and advances every seven days', () => {
  const assignment = { startDate: '2026-11-26', initialWeek: 2, startMode: 'exact', startDayOffset: 0 }
  expect(assignmentWeek(assignment, '2026-11-25')).toBe(0)
  expect(assignmentWeek(assignment, '2026-12-02')).toBe(2)
  expect(assignmentWeek(assignment, '2026-12-03')).toBe(3)
})
