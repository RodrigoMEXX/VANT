import { describe, expect, it } from 'vitest'
import { trainerAgenda, trainerSummary } from './selectors.js'

const member = (id, summary = {}, extra = {}) => ({
  member: { id, name: id.toUpperCase() },
  levels: { metrics: 'view', plans: 'view' },
  summary: { shares: ['metrics', 'plans'], flags: [], ...summary },
  ...extra,
})

const programmes = {
  strength: {
    id: 'strength', version: 1,
    published: {
      version: 1,
      weeks: [{ id: 'week-1', sessions: [
        { id: 'pm', weekday: 1, slot: 'PM', name: 'Fuerza PM', exercises: [] },
        { id: 'am', weekday: 1, slot: 'AM', name: 'Fuerza AM', exercises: [] },
        { id: 'wed', weekday: 3, slot: 'AM', name: 'Miércoles', exercises: [] },
      ] }],
    },
  },
}

describe('trainerSummary', () => {
  it('counts active connections, excludes hidden metrics from adherence, and handles no workouts', () => {
    const members = [
      member('ana', { week: { done: 2, planned: 4 } }),
      member('sol', { week: { done: 0, planned: 2 }, lastWorkout: null }),
      member('hidden', {}, { levels: { metrics: 'off', bodyweight: 'off', plans: 'view' }, summary: { shares: ['plans'], flags: [{ kind: 'weight', delta: -5 }] } }),
      member('paused', { week: { done: 9, planned: 9 } }, { paused: 'trainer-left' }),
    ]
    expect(trainerSummary(members, [], '2026-11-23')).toMatchObject({ active: 3, adherence: 33, attention: 0, sessionsToday: 0 })
  })

  it('treats concerns and pending suggestions as attention, but a PR as positive news', () => {
    const members = [
      member('pr', { flags: [{ kind: 'pr', n: 1 }] }),
      member('missed', { flags: [{ kind: 'missed', n: 2 }] }),
      member('pending', { flags: [{ kind: 'pending', n: 1 }] }),
      member('paused', { flags: [{ kind: 'inactive', days: 10 }] }, { paused: 'role-ended' }),
    ]
    expect(trainerSummary(members, [], '2026-11-23').attention).toBe(2)
  })

  it('derives today sessions with ISO-date maths independent of local time zones', () => {
    const assignments = [{ id: 'a1', programId: 'strength', version: 1, memberId: 'ana', startDate: '2026-11-23', initialWeek: 1, status: 'active' }]
    expect(trainerSummary([member('ana')], assignments, '2026-11-23', programmes).sessionsToday).toBe(2)
    expect(trainerSummary([member('ana')], assignments, '2026-11-24', programmes).sessionsToday).toBe(0)
  })
})

describe('trainerAgenda', () => {
  it('maps programme weeks to ISO days and orders same-day AM before PM', () => {
    const assignments = [{ id: 'a1', programId: 'strength', version: 1, memberId: 'ana', startDate: '2026-11-23', initialWeek: 1, status: 'active' }]
    const agenda = trainerAgenda(assignments, programmes, '2026-11-23', 3)
    expect(agenda.map(item => [item.date, item.slot, item.name])).toEqual([
      ['2026-11-23', 'AM', 'Fuerza AM'],
      ['2026-11-23', 'PM', 'Fuerza PM'],
      ['2026-11-25', 'AM', 'Miércoles'],
    ])
  })

  it('uses the immutable assigned version and omits ended or pending assignments', () => {
    const oldWeek = { id: 'old', sessions: [{ id: 'old-am', weekday: 1, slot: 'AM', name: 'Versión anterior', exercises: [] }] }
    const versioned = { strength: { ...programmes.strength, version: 2, published: { ...programmes.strength.published, version: 2 }, versions: { 1: { version: 1, weeks: [oldWeek] } } } }
    const assignments = [
      { id: 'active', programId: 'strength', version: 1, memberId: 'ana', startDate: '2026-11-23', initialWeek: 1, status: 'active' },
      { id: 'pending', programId: 'strength', version: 1, memberId: 'sol', startDate: '2026-11-23', initialWeek: 1, status: 'pending' },
      { id: 'ended', programId: 'strength', version: 1, memberId: 'eli', startDate: '2026-11-23', initialWeek: 1, status: 'ended' },
    ]
    expect(trainerAgenda(assignments, versioned, '2026-11-23', 1).map(item => item.name)).toEqual(['Versión anterior'])
  })
})

it('shows shifted assignments in the coach agenda with AM and PM on Thursday', () => {
  const assignment = { id: 'a1', programId: 'strength', version: 1, memberId: 'ana', startDate: '2026-11-26', initialWeek: 1, startMode: 'exact', startDayOffset: 0, status: 'active' }
  expect(trainerAgenda([assignment], programmes, '2026-11-26', 3).map(item => [item.date, item.name])).toEqual([
    ['2026-11-26', 'Fuerza AM'], ['2026-11-26', 'Fuerza PM'], ['2026-11-28', 'Miércoles'],
  ])
})
