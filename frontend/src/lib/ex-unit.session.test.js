import { describe, expect, it } from 'vitest'
import {
  exUnitOf,
  sessionExUnitPin,
  shownWeight,
  storedWeight,
  withSessionExUnit,
} from './ex-unit.js'
import { convertStateUnit } from './units.js'

const BENCH = '0025'
const SQUAT = '0043'
const CURL = '0294'

describe('an exercise weight unit chosen for one active session', () => {
  it('takes precedence over a permanent exercise unit, including back to the profile unit', () => {
    const S = {
      unit: 'kg',
      exUnit: { [BENCH]: { unit: 'lb', _ts: 1 } },
      active: { exUnit: { [BENCH]: 'kg', [CURL]: 'lb' } },
    }

    expect(sessionExUnitPin(S.active, BENCH)).toBe('kg')
    expect(exUnitOf(S, BENCH, S.active)).toBe('kg')
    expect(exUnitOf(S, CURL, S.active)).toBe('lb')
    expect(exUnitOf(S, SQUAT)).toBe('kg')
    // A live choice must not silently change History, Stats, routines, or another session.
    expect(exUnitOf(S, BENCH)).toBe('lb')
  })

  it('updates one exercise without changing the other choices', () => {
    const before = { [BENCH]: 'kg', [SQUAT]: 'lb' }
    const after = withSessionExUnit(before, BENCH, 'lb')

    expect(after).toEqual({ [BENCH]: 'lb', [SQUAT]: 'lb' })
    expect(before).toEqual({ [BENCH]: 'kg', [SQUAT]: 'lb' })
  })

  it('shows and stores an exact pound entry while canonical storage stays in kg', () => {
    const S = { unit: 'kg', active: { exUnit: { [BENCH]: 'lb' } } }

    expect(shownWeight(S, BENCH, 20.4117, S.active)).toBe(45)
    expect(storedWeight(S, BENCH, 45, undefined, S.active)).toBe(20.4117)
  })

  it('keeps the permanent and profile fallbacks for sessions without a valid override', () => {
    const pinned = { unit: 'kg', exUnit: { [BENCH]: { unit: 'lb', _ts: 1 } }, active: { exUnit: { [BENCH]: 'stone' } } }
    const legacy = { unit: 'lb', active: {} }

    expect(sessionExUnitPin(pinned.active, BENCH)).toBeNull()
    expect(exUnitOf(pinned, BENCH)).toBe('lb')
    expect(exUnitOf(legacy, BENCH)).toBe('lb')
  })

  it('keeps exact session-entered loads when the profile unit changes', () => {
    const S = {
      unit: 'kg',
      active: {
        exUnit: { [BENCH]: 'lb' },
        entries: [{ id: BENCH, sets: [{ w: 20.5249, r: 5 }] }],
      },
      workouts: [{
        id: 'saved', exUnit: { [BENCH]: 'lb' },
        entries: [{ id: BENCH, sets: [{ w: 20.5249, r: 5 }] }],
      }],
    }

    const L = convertStateUnit(S, 'lb')
    expect(L.active.entries[0].sets[0].w).toBe(45.25)
    expect(L.workouts[0].entries[0].sets[0].w).toBe(45.25)
    expect(L.active.exUnit[BENCH]).toBe('lb')
    expect(L.workouts[0].exUnit[BENCH]).toBe('lb')
  })
})
