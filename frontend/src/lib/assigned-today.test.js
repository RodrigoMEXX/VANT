import { describe, expect, it } from 'vitest'
import { assignedToday } from './assigned-today.js'

const day = '2026-12-03'
const fresh = { ready: true, sync: { status: 'ok', lastSynced: 1 } }
const session = id => ({ id, name: id, origin: { kind: 'trainer' }, ex: [{ id: '0025' }] })
const state = { routines: [session('A'), session('B')], week: { 4: ['A', 'B'] }, workouts: [] }
const result = { id: 'w', d: day, routineIds: ['A'], supervised: true }

describe('Today for an assigned athlete', () => {
  it('advances through pending, resumed, next pending, and completed without offering a completed assignment again', () => {
    expect(assignedToday(state, day, fresh).next.ids).toEqual(['A'])
    expect(assignedToday({ ...state, active: { routineId: 'A' } }, day, fresh).kind).toBe('active')
    expect(assignedToday({ ...state, workouts: [result] }, day, fresh).next.ids).toEqual(['B'])
    expect(assignedToday({ ...state, workouts: [result, { ...result, routineIds: ['B'] }] }, day, fresh).kind).toBe('completed')
  })

  it('distinguishes rest, missing plan and unavailable sync', () => {
    expect(assignedToday(state, '2026-12-02', fresh)).toMatchObject({ kind: 'rest', date: day })
    expect(assignedToday({}, day, fresh).kind).toBe('no-plan')
    expect(assignedToday({}, day, { ready: false }).kind).toBe('loading')
    expect(assignedToday({}, day, { ...fresh, sync: { status: 'offline' } }).kind).toBe('offline')
    expect(assignedToday({}, day, { ...fresh, sync: { status: 'error' } }).kind).toBe('error')
  })
})
