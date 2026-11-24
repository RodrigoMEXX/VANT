import { describe, expect, it } from 'vitest'
import { parseExercisePaste } from './paste.js'

const columns = ['name', 'sets', 'reps', 'load', 'rir', 'restSec', 'note']

describe('parseExercisePaste', () => {
  it('maps tab-separated spreadsheet cells onto visible columns', () => {
    expect(parseExercisePaste('Press banca\t4\t8\t72.5\t2\t120\tPausa abajo', columns)).toEqual([
      { name: 'Press banca', sets: 4, reps: 8, load: 72.5, rir: 2, restSec: 120, note: 'Pausa abajo' },
    ])
  })

  it('parses multiple newline rows and decimal commas', () => {
    expect(parseExercisePaste('Sentadilla\t3\t6\t82,5\nRemo\t4\t10\t45,25', columns)).toEqual([
      { name: 'Sentadilla', sets: 3, reps: 6, load: 82.5 },
      { name: 'Remo', sets: 4, reps: 10, load: 45.25 },
    ])
  })

  it('omits trailing columns that were not pasted', () => {
    expect(parseExercisePaste('Peso muerto\t5\t3', columns)).toEqual([
      { name: 'Peso muerto', sets: 5, reps: 3 },
    ])
  })

  it('returns no rows for an entirely blank paste', () => {
    expect(parseExercisePaste(' \n\t\t\n ', columns)).toEqual([])
  })

  it('keeps every pasted row when there are more rows than columns', () => {
    const text = ['A\t1', 'B\t2', 'C\t3', 'D\t4', 'E\t5'].join('\n')
    expect(parseExercisePaste(text, ['name', 'sets'])).toHaveLength(5)
    expect(parseExercisePaste(text, ['name', 'sets'])[4]).toEqual({ name: 'E', sets: 5 })
  })

  it('preserves spaces inside notes instead of splitting them as cells', () => {
    expect(parseExercisePaste('Zancada\t3\t12\t20\t2\t60\tControla bien la bajada', columns)[0].note)
      .toBe('Controla bien la bajada')
  })
})
