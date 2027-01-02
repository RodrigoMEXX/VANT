import { describe, expect, it } from 'vitest'
import { describeDose, withExerciseKind } from './dosage.js'

describe('typed trainer doses', () => {
  it('drops legacy speed and distance metadata when a row becomes cardio', () => {
    const converted = withExerciseKind({
      kind: 'running', speed: 12, distance: 2, distanceUnit: 'km',
      variableBlocks: [{ sets: 2, speed: 10, distance: 80, distanceUnit: 'm', restSec: 60 }],
    }, 'cardio')

    expect(converted.speed).toBeUndefined()
    expect(converted.distance).toBeUndefined()
    expect(converted.distanceUnit).toBeUndefined()
    expect(converted.variableBlocks).toEqual([{ sets: 2, restSec: 60 }])
  })

  it('keeps the plain Node default and accepts UI localization without changing values', () => {
    const row = { kind: 'strength', sets: 3, reps: 8, restSec: 60 }
    expect(describeDose(row)).toBe('3 series · 8 reps · 60 s descanso')
    expect(describeDose(row, row, (key, value) => key.replace('{0}', String(value))))
      .toBe('3 sets · 8 reps · 60 s rest')
  })

  it('describes a variable running dose using the block unit', () => {
    expect(describeDose({ kind: 'running', distanceUnit: 'km' }, { distance: 250, distanceUnit: 'm' }))
      .toContain('250 m')
    expect(describeDose({ kind: 'cardio', durationDisplayUnit: 's' }, { duration: 120, durationDisplayUnit: 'min' }))
      .toContain('2 min')
  })
})
