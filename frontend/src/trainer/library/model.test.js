import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/exercises.js', () => {
  const catalogue = [
    { id: 'bench', n: 'Bench press', bp: 'chest', eq: 'barbell', gif: 'bench.mp4' },
    { id: 'row', n: 'Cable row', bp: 'back', eq: 'cable' },
    ...Array.from({ length: 48 }, (_, index) => ({
      id: `catalogue-${index}`,
      n: `Catalogue exercise ${index}`,
      bp: index % 2 ? 'legs' : 'shoulders',
      eq: index % 2 ? 'dumbbell' : 'band',
    })),
  ]
  return {
    allExercises: state => [...(state.customEx || []), ...catalogue],
    isCustomEx: exercise => exercise?.custom === true,
    searchExercises: (list, query) => {
      const needle = query.trim().toLowerCase()
      if (!needle) return list
      return list.filter(exercise => [exercise.n, exercise.bp, exercise.eq].some(value => value?.toLowerCase().includes(needle)))
    },
  }
})

import { trainerLibraryResults, trainerProgrammeRow } from './model.js'

const own = [
  { id: 'custom-a', n: 'My incline press', bp: 'chest', eq: 'dumbbell', url: 'https://example.com/press.mp4', custom: true },
  { id: 'custom-b', n: 'My cable pull', bp: 'back', eq: 'cable', custom: true },
]

describe('trainerLibraryResults', () => {
  it('returns every valid personal exercise first and caps the catalogue independently', () => {
    const result = trainerLibraryResults({ customEx: [...own, null, { n: 'Missing id' }] }, {}, 40)

    expect(result.own).toEqual(own)
    expect(result.catalogue).toHaveLength(40)
    expect(result.catalogue[0].id).toBe('bench')
    expect(result.total).toBe(52)
  })

  it('filters the requested source, body part, equipment and query before limiting', () => {
    expect(trainerLibraryResults({ customEx: own }, { source: 'own', bodyPart: 'chest', equipment: 'dumbbell', query: 'press' }).own)
      .toEqual([own[0]])
    expect(trainerLibraryResults({ customEx: own }, { source: 'own', bodyPart: 'chest', equipment: 'dumbbell', query: 'press' }).catalogue)
      .toEqual([])

    const catalogue = trainerLibraryResults({ customEx: own }, { source: 'catalogue', bodyPart: 'back', equipment: 'cable', query: 'row' })
    expect(catalogue.own).toEqual([])
    expect(catalogue.catalogue.map(exercise => exercise.id)).toEqual(['row'])

    const all = trainerLibraryResults({ customEx: own }, { source: 'all', bodyPart: 'back', equipment: 'cable' })
    expect(all.own.map(exercise => exercise.id)).toEqual(['custom-b'])
    expect(all.catalogue.map(exercise => exercise.id)).toEqual(['row'])
  })

  it('treats malformed personal exercise state as empty', () => {
    expect(trainerLibraryResults({ customEx: { broken: true } }, { source: 'own' })).toEqual({
      own: [], catalogue: [], total: 0,
    })
  })
})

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
