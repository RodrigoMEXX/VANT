import { describe, expect, it } from 'vitest'
import { workoutMediaSize } from './workout-media-size.js'

describe('workout media preferences', () => {
  it('shows full animations for older accounts without changing their saved data', () => {
    for (const gifSize of ['mini', 'off', 'full']) {
      const state = { gifSize, workouts: [{ id: 'one' }] }
      expect(workoutMediaSize(state)).toBe('full')
      expect(state).toEqual({ gifSize, workouts: [{ id: 'one' }] })
    }
  })
  it('respects an explicit choice made after the update', () => {
    expect(workoutMediaSize({ gifSize: 'mini', gifSizeChosen: true })).toBe('full')
    expect(workoutMediaSize({ gifSize: 'off', gifSizeChosen: true })).toBe('full')
    expect(workoutMediaSize({ gifSize: 'mini', gifSizeChosenV2: true })).toBe('mini')
    expect(workoutMediaSize({ gifSize: 'off', gifSizeChosenV2: true })).toBe('off')
    expect(workoutMediaSize({ gifSize: 'unknown', gifSizeChosenV2: true })).toBe('full')
  })
})
