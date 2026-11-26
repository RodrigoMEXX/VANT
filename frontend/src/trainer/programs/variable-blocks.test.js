import { describe, expect, it } from 'vitest'
import { expandVariableBlocks, variableBlocksFromRow } from './variable-blocks.js'

describe('variable prescription blocks', () => {
  it('expands intra-block rest and replaces the final rest with inter-block rest', () => {
    const blocks = [
      { sets: 2, distance: 80, restSec: 300, restDisplayUnit: 'min', blockRestSec: 1800, blockRestDisplayUnit: 'min' },
      { sets: 2, distance: 120, restSec: 900, restDisplayUnit: 'min' },
    ]
    expect(expandVariableBlocks(blocks)).toEqual([
      { distance: 80, restSec: 300 },
      { distance: 80, restSec: 1800 },
      { distance: 120, restSec: 900 },
      { distance: 120, restSec: 900 },
    ])
  })

  it('starts a new variable prescription as one block using the row dose', () => {
    expect(variableBlocksFromRow({ sets: 3, reps: 8, load: 100, rir: 2, restSec: 120, note: 'outside dose' }))
      .toEqual([{ sets: 3, reps: 8, load: 100, rir: 2, restSec: 120 }])
  })

  it('migrates existing variable sets without sharing their objects', () => {
    const row = { variableSets: [{ reps: 10, load: 90 }, { reps: 8, load: 100, restSec: 180 }] }
    const blocks = variableBlocksFromRow(row)
    expect(blocks).toEqual([
      { sets: 1, reps: 10, load: 90 },
      { sets: 1, reps: 8, load: 100, restSec: 180 },
    ])
    blocks[0].load = 1
    expect(row.variableSets[0].load).toBe(90)
  })
})
