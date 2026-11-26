import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/exercises.js', () => {
  return {
    isCustomEx: exercise => exercise?.custom === true,
  }
})

import { trainerProgrammeRow } from './model.js'

const own = [
  { id: 'custom-a', n: 'My incline press', bp: 'chest', eq: 'dumbbell', url: 'https://example.com/press.mp4', custom: true },
  { id: 'custom-b', n: 'My cable pull', bp: 'back', eq: 'cable', custom: true },
]

describe('trainerProgrammeRow', () => {
  it('embeds reusable personal exercise metadata and stable id', () => {
    expect(trainerProgrammeRow(own[0], 'row-1')).toEqual({
      id: 'row-1',
      exerciseId: 'custom-a',
      name: 'My incline press',
      personal: true,
      muscle: 'chest',
      equipment: 'dumbbell',
      video: 'https://example.com/press.mp4',
    })
  })

  it('keeps a catalogue row compact while retaining playable media', () => {
    expect(trainerProgrammeRow({ id: 'bench', n: 'Bench press', bp: 'chest', eq: 'barbell', gif: 'bench.mp4' }, 'row-2')).toEqual({
      id: 'row-2',
      exerciseId: 'bench',
      name: 'Bench press',
      video: 'bench.mp4',
    })
  })
})
