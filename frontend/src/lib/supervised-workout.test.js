import { describe, expect, it } from 'vitest'
import { approvedAlternatives, entryHasWork, substitutePrescribedExercise, updateSkipNote } from './supervised-workout.js'

const entry = () => ({ id: 'bench', target: { approvedAlternatives: ['press', 'fly', 'press'], sets: 2 }, sets: [{ done: false }, { done: false }] })

describe('supervised workout actions', () => {
  it('accepts only assigned alternatives before a set is logged and keeps the prescribed identity and dose', () => {
    const e = entry()
    const target = e.target
    const sets = e.sets
    expect(substitutePrescribedExercise(e, 'other')).toBe(false)
    expect(substitutePrescribedExercise(e, 'press')).toBe(true)
    expect(e).toMatchObject({ id: 'press', prescribedId: 'bench' })
    expect(e.target).toBe(target)
    expect(e.sets).toBe(sets)
    expect(approvedAlternatives(e)).toEqual(['bench', 'fly'])
    e.sets[0].done = true
    expect(substitutePrescribedExercise(e, 'fly')).toBe(false)
  })

  it('keeps a partial set log intact when skipping the rest and can resume again', () => {
    const e = entry()
    e.sets[0] = { done: true, r: 8 }
    expect(updateSkipNote(e, '   ')).toBe(false)
    expect(updateSkipNote(e, '  Machine unavailable  ')).toBe(true)
    expect(e.skippedNote).toBe('Machine unavailable')
    expect(entryHasWork(e)).toBe(false)
    expect(e.sets).toEqual([{ done: true, r: 8 }, { done: false }])
    expect(updateSkipNote(e, null)).toBe(true)
    expect(entryHasWork(e)).toBe(true)
  })
})
