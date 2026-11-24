// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }), setRemoteAuth: vi.fn() }))

import { DEF, hasData, useStore } from '../../store/useStore.js'
import { createTrainerProgram } from './model.js'
import { saveTrainerProgram, saveTrainerProgramAssignment } from './store.js'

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
})
