import { describe, expect, it } from 'vitest'
import {
  exUnitOf,
  sessionExUnitPin,
  shownWeight,
  storedWeight,
  withSessionExUnit,
} from './ex-unit.js'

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

    expect(sessionExUnitPin(S, BENCH)).toBe('kg')
    expect(exUnitOf(S, BENCH)).toBe('kg')
    expect(exUnitOf(S, CURL)).toBe('lb')
    expect(exUnitOf(S, SQUAT)).toBe('kg')
  })

  it('updates one exercise without changing the other choices', () => {
    const before = { [BENCH]: 'kg', [SQUAT]: 'lb' }
    const after = withSessionExUnit(before, BENCH, 'lb')

    expect(after).toEqual({ [BENCH]: 'lb', [SQUAT]: 'lb' })
    expect(before).toEqual({ [BENCH]: 'kg', [SQUAT]: 'lb' })
  })

  it('shows and stores an exact pound entry while canonical storage stays in kg', () => {
    const S = { unit: 'kg', active: { exUnit: { [BENCH]: 'lb' } } }

    expect(shownWeight(S, BENCH, 20.4117)).toBe(45)
    expect(storedWeight(S, BENCH, 45)).toBe(20.4117)
  })

  it('keeps the permanent and profile fallbacks for sessions without a valid override', () => {
    const pinned = { unit: 'kg', exUnit: { [BENCH]: { unit: 'lb', _ts: 1 } }, active: { exUnit: { [BENCH]: 'stone' } } }
    const legacy = { unit: 'lb', active: {} }

    expect(sessionExUnitPin(pinned, BENCH)).toBeNull()
    expect(exUnitOf(pinned, BENCH)).toBe('lb')
    expect(exUnitOf(legacy, BENCH)).toBe('lb')
  })
})
