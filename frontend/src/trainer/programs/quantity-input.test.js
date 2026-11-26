import { describe, expect, it } from 'vitest'
import { parseDistanceQuantity, parseTimeQuantity } from './quantity-input.js'

describe('contextual quantity input', () => {
  it('interprets m as minutes only in a time field', () => {
    expect(parseTimeQuantity('60 s', 'min')).toEqual({ valueSec: 60, displayUnit: 's' })
    expect(parseTimeQuantity('2 m', 's')).toEqual({ valueSec: 120, displayUnit: 'min' })
    expect(parseTimeQuantity('2 min', 's')).toEqual({ valueSec: 120, displayUnit: 'min' })
    expect(parseTimeQuantity('1.5', 'min')).toEqual({ valueSec: 90, displayUnit: 'min' })
  })

  it('keeps running units explicit and forces sprint values to metres', () => {
    expect(parseDistanceQuantity('500 m', 'km')).toEqual({ value: 500, unit: 'm' })
    expect(parseDistanceQuantity('2 km', 'm')).toEqual({ value: 2, unit: 'km' })
    expect(parseDistanceQuantity('1 km', 'm', true)).toEqual({ value: 1000, unit: 'm' })
    expect(parseDistanceQuantity('250', 'm', true)).toEqual({ value: 250, unit: 'm' })
  })

  it('rejects empty, negative and unknown-unit quantities', () => {
    expect(parseTimeQuantity('', 's')).toBeNull()
    expect(parseTimeQuantity('-2 min', 's')).toBeNull()
    expect(parseDistanceQuantity('2 miles', 'm')).toBeNull()
  })
})
