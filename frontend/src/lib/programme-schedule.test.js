import { describe, expect, it } from 'vitest'
import {
  pauseProgramme,
  programmeScheduleFor,
  reconcileProgrammeSchedule,
  startProgramme,
} from './programmes.js'

const routines = ['A', 'B', 'C', 'D'].map(id => ({ id, name: id, ex: [] }))
const state = (program, over = {}) => ({
  unit: 'kg', weekStart: 1, routines, workouts: [], week: { 0: ['D'] }, dayPlan: {},
  programmes: { P: program }, programme: null, scheduleMode: 'week', rotation: null,
  ...over,
})
const flexible = () => ({
  id: 'P', name: 'Flexible', at: 1, days: { 1: ['D'] },
  weeks: [
    { days: { 1: ['A', 'B'], 3: ['C'] } },
    { days: { 1: ['C', 'D'], 5: ['B'] } },
    { days: { 2: ['D'] } },
  ],
})

describe('flexible programme week schedules', () => {
  it('resolves different schedules for week one and week two, preserving same-day order', () => {
    const s = state(flexible())
    startProgramme(s, 'P', '2026-11-02', 10)
    expect(programmeScheduleFor(s, '2026-11-02')).toEqual({ 1: ['A', 'B'], 3: ['C'] })
    expect(programmeScheduleFor(s, '2026-11-09')).toEqual({ 1: ['C', 'D'], 5: ['B'] })
    expect(s.week[1]).toEqual(['A', 'B'])
  })

  it('a pause holds the active week schedule', () => {
    const s = state(flexible())
    startProgramme(s, 'P', '2026-11-02', 10)
    pauseProgramme(s, '2026-11-10')
    expect(programmeScheduleFor(s, '2026-12-01')).toEqual({ 1: ['C', 'D'], 5: ['B'] })
  })

  it('legacy programmes keep their one shared schedule', () => {
    const legacy = { id: 'P', name: 'Legacy', at: 1, days: { 1: ['A'], 4: ['B'] }, weeks: [{}, {}] }
    const s = state(legacy)
    startProgramme(s, 'P', '2026-11-02', 10)
    expect(programmeScheduleFor(s, '2026-11-02')).toEqual({ 1: ['A'], 4: ['B'] })
    expect(programmeScheduleFor(s, '2026-11-09')).toEqual({ 1: ['A'], 4: ['B'] })
  })

  it('rollover changes only the native week and the appliedWeek marker, once', () => {
    const s = state(flexible(), { note: { untouched: true } })
    startProgramme(s, 'P', '2026-11-02', 10)
    const saved = structuredClone(s.programme.saved)
    expect(reconcileProgrammeSchedule(s, '2026-11-09', 20)).toBe(true)
    expect(s.week).toEqual({ 1: ['C', 'D'], 5: ['B'] })
    expect(s.programme).toMatchObject({ appliedWeek: 2 })
    expect(s.programme.saved).toEqual(saved)
    expect(s.note).toEqual({ untouched: true })
    const after = structuredClone(s)
    expect(reconcileProgrammeSchedule(s, '2026-11-09', 30)).toBe(false)
    expect(s).toEqual(after)
  })
})

it('shows shifted sessions on the correct calendar days across programme weeks', () => {
  const S = { weekStart: 1, week: {}, programme: { id: 'p', startMode: 'exact', startDayOffset: 0, startsOn: '2026-11-26', startedOn: '2026-11-26' }, programmes: { p: { id: 'p', weeks: [{ days: { 1: ['am', 'pm'], 0: ['sun'] } }, { days: { 1: ['next'] } }] } } }
  expect(programmeScheduleFor(S, '2026-11-26')).toEqual({ 4: ['am', 'pm'] })
  expect(programmeScheduleFor(S, '2026-11-30')).toEqual({ 3: ['sun'], 4: ['next'] })
})
