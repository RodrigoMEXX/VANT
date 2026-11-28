// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }), setRemoteAuth: vi.fn() }))

import { DEF, hasData, useStore } from '../../store/useStore.js'
import { mergeStates, mergeTrainerPrograms } from '../../lib/sync-merge.js'
import { advanceTrainerProgramLineage } from '../../lib/trainer-program-lineage.js'
import { createTrainerProgram } from './model.js'
import { putTrainerProgram, saveTrainerProgram, saveTrainerProgramAssignment } from './store.js'

const clone = value => JSON.parse(JSON.stringify(value))

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ S: clone(DEF), user: null, ready: true })
})

describe('trainer programme persistence', () => {
  it('declares empty maps without changing an ordinary member profile', () => {
    expect(DEF.trainerPrograms).toEqual({})
    expect(DEF.trainerProgramAssignments).toEqual({})
  })

  it('normalizes and persists one programme by id', () => {
    const program = createTrainerProgram({ id: 'p1', name: ' Fuerza ', weeks: 2, now: 10 })
    saveTrainerProgram({ ...program, name: ' Fuerza actualizada ' })
    expect(useStore.getState().S.trainerPrograms.p1.name).toBe('Fuerza actualizada')
    expect(JSON.parse(localStorage.getItem('gym_state_v1')).trainerPrograms.p1.weeks).toHaveLength(2)
    expect(hasData(useStore.getState().S)).toBe(true)
  })

  it('persists non-sensitive assignment references separately', () => {
    saveTrainerProgramAssignment({ id: 'a1', programId: 'p1', version: 2, memberId: 'm1', assignedAt: 50 })
    expect(useStore.getState().S.trainerProgramAssignments.a1).toEqual({ id: 'a1', programId: 'p1', version: 2, memberId: 'm1', assignedAt: 50 })
  })

  it('keeps 25 sequential edits as one programme when each meets the prior server revision', () => {
    let local = clone(DEF)
    putTrainerProgram(local, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    let server = clone(local)

    for (let edit = 1; edit <= 25; edit += 1) {
      putTrainerProgram(local, { ...clone(local.trainerPrograms.p1), name: `Edit ${edit}`, updatedAt: 10 + edit })
      const remote = { ...clone(server), restSec: 60 + edit, _ts: 1000 + edit }
      local = mergeStates(local, remote)
      server = clone(local)
    }

    expect(Object.keys(local.trainerPrograms)).toEqual(['p1'])
    expect(local.trainerPrograms.p1.name).toBe('Edit 25')
    expect(Object.values(local.trainerPrograms).some(program => program.name.endsWith(' (conflict)'))).toBe(false)
    for (let repeat = 0; repeat < 5; repeat += 1) local = mergeStates(local, server)
    expect(Object.keys(local.trainerPrograms)).toEqual(['p1'])
  })

  it('keeps 25 offline edits as one descendant of the last server revision', () => {
    const local = clone(DEF)
    putTrainerProgram(local, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    putTrainerProgram(local, { ...clone(local.trainerPrograms.p1), name: 'Edit 1', updatedAt: 11 })
    const server = clone(local)
    for (let edit = 2; edit <= 25; edit += 1) {
      putTrainerProgram(local, { ...clone(local.trainerPrograms.p1), name: `Edit ${edit}`, updatedAt: 10 + edit })
    }

    const merged = mergeStates(local, { ...server, restSec: 90, _ts: 1000 })
    expect(Object.keys(merged.trainerPrograms)).toEqual(['p1'])
    expect(merged.trainerPrograms.p1.name).toBe('Edit 25')
  })

  it('still preserves sibling edits made independently from the same programme revision', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms.p1), name: 'Phone edit', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Desktop edit', updatedAt: 30 })

    const merged = mergeStates(phone, desktop)
    expect(Object.values(merged.trainerPrograms).map(program => program.name).sort()).toEqual(['Desktop edit', 'Phone edit (conflict)'])
  })

  it('does not create a conflict for identical content with different lineage metadata', () => {
    const program = {
      ...createTrainerProgram({ id: 'p1', name: 'Same edit', weeks: 1, now: 20 }),
      _baseVersion: 0,
      _baseUpdatedAt: 10,
    }
    const oldClient = { ...clone(DEF), _ts: 30, trainerPrograms: { p1: clone(program) } }
    const newClient = { ...clone(DEF), _ts: 40, trainerPrograms: { p1: { ...clone(program), _ancestorRevisions: ['prior-revision'] } } }

    const merged = mergeStates(oldClient, newClient)
    expect(Object.keys(merged.trainerPrograms)).toEqual(['p1'])
    expect(merged.trainerPrograms.p1.name).toBe('Same edit')
  })

  it('keeps sibling edits whose astral Unicode characters share a leading surrogate', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms.p1), name: 'Edit 😀', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Edit 😃', updatedAt: 20 })

    const merged = mergeStates(phone, desktop)
    expect(Object.values(merged.trainerPrograms)).toHaveLength(2)
    expect(Object.values(merged.trainerPrograms).map(program => program.name.replace(/ \(conflict\)$/, '')).sort()).toEqual(['Edit 😀', 'Edit 😃'])
  })

  it('unions identical revisions histories commutatively', () => {
    const program = {
      ...createTrainerProgram({ id: 'p1', name: 'Same edit', weeks: 1, now: 20 }),
      _baseVersion: 0,
      _baseUpdatedAt: 10,
    }
    const a = { ...clone(DEF), _ts: 30, trainerPrograms: { p1: { ...clone(program), _ancestorRevisions: ['from-a'] } } }
    const b = { ...clone(DEF), _ts: 40, trainerPrograms: { p1: { ...clone(program), _ancestorRevisions: ['from-b'] } } }

    const ab = mergeStates(a, b).trainerPrograms.p1
    const ba = mergeStates(b, a).trainerPrograms.p1
    expect(ab).toEqual(ba)
    expect(ab._ancestorRevisions.sort()).toEqual(['from-a', 'from-b'])
  })

  it('keeps the explicitly preferred copy even when the other is its descendant', () => {
    const server = clone(DEF)
    putTrainerProgram(server, createTrainerProgram({ id: 'p1', name: 'Server base', weeks: 1, now: 10 }))
    const local = clone(server)
    putTrainerProgram(local, { ...clone(local.trainerPrograms.p1), name: 'Local descendant', updatedAt: 20 })

    expect(mergeStates(server, local, { prefer: 'a' }).trainerPrograms.p1.name).toBe('Server base')
    expect(mergeStates(local, server, { prefer: 'b' }).trainerPrograms.p1.name).toBe('Server base')
  })

  it('reuses an existing conflict copy when a legacy representation of the same sibling returns', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms.p1), name: 'Phone edit', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Desktop edit', updatedAt: 30 })
    const first = mergeStates(phone, desktop)
    const existingConflictId = Object.keys(first.trainerPrograms).find(id => id !== 'p1')
    const legacyPhone = clone(phone)
    delete legacyPhone.trainerPrograms.p1._ancestorRevisions

    const repeated = mergeStates(first, legacyPhone)
    expect(Object.keys(repeated.trainerPrograms).sort()).toEqual(['p1', existingConflictId].sort())
  })

  it('never overwrites an edited conflict copy when its stale source returns in either key order', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms.p1), name: 'Phone edit', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Desktop edit', updatedAt: 30 })
    const conflicted = mergeStates(phone, desktop)
    const conflictId = Object.keys(conflicted.trainerPrograms).find(id => id !== 'p1')
    putTrainerProgram(conflicted, { ...clone(conflicted.trainerPrograms[conflictId]), name: 'Edited the conflict', updatedAt: 40 })

    for (const programs of [
      { [conflictId]: conflicted.trainerPrograms[conflictId], p1: conflicted.trainerPrograms.p1 },
      { p1: conflicted.trainerPrograms.p1, [conflictId]: conflicted.trainerPrograms[conflictId] },
    ]) {
      const repeated = mergeStates({ ...clone(conflicted), trainerPrograms: clone(programs) }, phone)
      expect(Object.keys(repeated.trainerPrograms).sort()).toEqual(['p1', conflictId].sort())
      expect(repeated.trainerPrograms[conflictId].name).toBe('Edited the conflict')
    }
  })

  it('recognizes an edited legacy conflict copy by its ancestry', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms.p1), name: 'Phone edit', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Desktop edit', updatedAt: 30 })
    const conflicted = mergeStates(phone, desktop)
    const generatedId = Object.keys(conflicted.trainerPrograms).find(id => id !== 'p1')
    const legacyId = 'p1-conflict-legacy'
    const legacyCopy = { ...conflicted.trainerPrograms[generatedId], id: legacyId }
    delete legacyCopy._conflictOf
    conflicted.trainerPrograms = { [legacyId]: legacyCopy, p1: conflicted.trainerPrograms.p1 }
    putTrainerProgram(conflicted, { ...clone(legacyCopy), name: 'Edited legacy conflict', updatedAt: 40 })

    const repeated = mergeStates(conflicted, phone)
    expect(Object.keys(repeated.trainerPrograms).sort()).toEqual(['p1', legacyId].sort())
    expect(repeated.trainerPrograms[legacyId].name).toBe('Edited legacy conflict')
  })

  it('preserves clock-skewed sibling edits that share a proven ancestor', () => {
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id: 'p1', name: 'Original', weeks: 1, now: 10 }))
    const slowClock = clone(common)
    const desktop = clone(common)
    putTrainerProgram(slowClock, { ...clone(slowClock.trainerPrograms.p1), name: 'Slow clock edit', updatedAt: 9 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms.p1), name: 'Desktop edit', updatedAt: 30 })

    const merged = mergeStates(slowClock, desktop)
    expect(Object.values(merged.trainerPrograms)).toHaveLength(2)
    expect(Object.values(merged.trainerPrograms).map(program => program.name.replace(/ \(conflict\)$/, '')).sort()).toEqual(['Desktop edit', 'Slow clock edit'])
  })

  it('reuses the same conflict when equivalent content arrives with reordered properties', () => {
    const state = program => ({ trainerPrograms: { p: program } })
    const base = createTrainerProgram({ id: 'p', name: 'base', weeks: 1, now: 10 })
    base._baseVersion = 0
    base._baseUpdatedAt = 10
    const a = advanceTrainerProgramLineage(base, { ...base, name: 'A', updatedAt: 20 })
    const b = advanceTrainerProgramLineage(base, { ...base, name: 'B', updatedAt: 20 })
    const first = mergeTrainerPrograms(state(a), state(b))
    const { name, ...rest } = a

    const replay = mergeTrainerPrograms({ trainerPrograms: first }, state({ name, ...rest }))
    expect(Object.keys(replay)).toHaveLength(2)
    expect(replay.p.name).toBe('B')
  })

  it('keeps generated conflict identifiers within the programme id limit when edited', () => {
    const id = 'p'.repeat(100)
    const common = clone(DEF)
    putTrainerProgram(common, createTrainerProgram({ id, name: 'Original', weeks: 1, now: 10 }))
    const phone = clone(common)
    const desktop = clone(common)
    putTrainerProgram(phone, { ...clone(phone.trainerPrograms[id]), name: 'Phone edit', updatedAt: 20 })
    putTrainerProgram(desktop, { ...clone(desktop.trainerPrograms[id]), name: 'Desktop edit', updatedAt: 30 })
    const conflicted = mergeStates(phone, desktop)
    const conflictId = Object.keys(conflicted.trainerPrograms).find(key => key !== id)

    expect(conflictId).toHaveLength(120)
    putTrainerProgram(conflicted, { ...clone(conflicted.trainerPrograms[conflictId]), name: 'Edited conflict', updatedAt: 40 })
    expect(Object.keys(conflicted.trainerPrograms).sort()).toEqual([id, conflictId].sort())
    expect(conflicted.trainerPrograms[conflictId].name).toBe('Edited conflict')

    const conflictFirst = { [conflictId]: conflicted.trainerPrograms[conflictId], [id]: conflicted.trainerPrograms[id] }
    const repeated = mergeStates({ ...clone(conflicted), trainerPrograms: clone(conflictFirst) }, phone)
    expect(Object.keys(repeated.trainerPrograms).sort()).toEqual([id, conflictId].sort())
    expect(repeated.trainerPrograms[conflictId].name).toBe('Edited conflict')
  })
})
