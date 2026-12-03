import { describe, it, expect } from 'vitest'
import { positionAt, positionFor, rirAt, QUICK_RIR_LEVELS } from './QuickRIR.model.js'
describe('Quick RIR mapping', () => {
  it('runs from easy to failure, with a half-rep stop', () => {
    expect(QUICK_RIR_LEVELS).toEqual([4,3,2,1,.5,0])
    expect([0,1,2,3,4,5].map(rirAt)).toEqual(QUICK_RIR_LEVELS)
  })
  it('snaps, clamps, and preserves zero', () => {
    expect(positionAt(100,100,200)).toBe(0)
    expect(positionAt(300,100,200)).toBe(5)
    expect(positionAt(260,100,200)).toBe(4)
    expect(positionAt(999,100,200)).toBe(5)
    expect(positionAt(0,100,200)).toBe(0)
    expect(positionAt(100,100,0)).toBeNull()
    expect(positionFor(0)).toBe(5)
    expect(positionFor(null)).toBe(2)
    expect(positionFor(7)).toBe(0)
  })
})
