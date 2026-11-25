import { describe, expect, it } from 'vitest'
import * as programmeModel from './model.js'
import {
  createTrainerProgram,
  duplicateTrainerWeek,
  normalizeTrainerProgram,
  publishTrainerProgram,
  serializeSession,
} from './model.js'

const session = (id = 's1', slot = 'AM', exercises = []) => ({
  id,
  weekday: 1,
  slot,
  ...(slot === 'custom' ? { slotLabel: 'Mediodía' } : {}),
  name: `Session ${id}`,
  exercises,
})

describe('trainer programme model', () => {
  it('builds a blank week with one empty AM session for immediate editing', () => {
    expect(programmeModel.createBlankTrainerWeek).toBeTypeOf('function')
    expect(programmeModel.createBlankTrainerWeek({ weekId: 'w3', sessionId: 's3' })).toEqual({
      id: 'w3',
      sessions: [{ id: 's3', weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [] }],
    })
  })

  it('creates between one and sixteen independent weeks', () => {
    const one = createTrainerProgram({ id: 'p1', name: ' Base ', weeks: 0, now: 10 })
    const sixteen = createTrainerProgram({ id: 'p2', name: 'Long', weeks: 99, now: 20 })
    expect(one).toMatchObject({ id: 'p1', schema: 1, name: 'Base', version: 0, status: 'draft', createdAt: 10, updatedAt: 10 })
    expect(one.weeks).toHaveLength(1)
    expect(sixteen.weeks).toHaveLength(16)
    expect(new Set(sixteen.weeks.map(week => week.id)).size).toBe(16)
  })

  it('keeps ordered AM, PM, and custom sessions', () => {
    const p = normalizeTrainerProgram({
      id: 'p1', schema: 1, name: 'Order', version: 0, status: 'draft', createdAt: 1, updatedAt: 1,
      weeks: [{ id: 'w1', sessions: [session('am', 'AM'), session('pm', 'PM'), session('custom', 'custom')] }],
    })
    expect(p.weeks[0].sessions.map(item => [item.id, item.slot])).toEqual([['am', 'AM'], ['pm', 'PM'], ['custom', 'custom']])
    expect(p.weeks[0].sessions[2].slotLabel).toBe('Mediodía')
  })

  it('duplicates a week deeply with new child identifiers', () => {
    const p = createTrainerProgram({
      id: 'p1', name: 'Block', now: 10,
      weeks: [{ id: 'w1', sessions: [session('s1', 'AM', [{ id: 'r1', exerciseId: '0025', name: 'Squat', sets: 3, reps: 5 }])] }],
    })
    const copy = duplicateTrainerWeek(p, 'w1', {
      id: 'w2',
      childId: (oldId, kind) => `${oldId}-${kind}-copy`,
    })
    expect(copy.weeks.map(week => week.id)).toEqual(['w1', 'w2'])
    expect(copy.weeks[1].sessions[0].id).toBe('s1-session-copy')
    expect(copy.weeks[1].sessions[0].exercises[0].id).toBe('r1-exercise-copy')
    copy.weeks[1].sessions[0].exercises[0].name = 'Changed'
    expect(copy.weeks[0].sessions[0].exercises[0].name).toBe('Squat')
    expect(p.weeks).toHaveLength(1)
  })

  it('bounds known fields and preserves unknown fields for a newer app', () => {
    const p = normalizeTrainerProgram({
      id: 'p1', schema: 1, name: 'x'.repeat(200), version: -4, status: 'mystery', createdAt: -1, updatedAt: 'bad', future: { mode: 2 },
      weeks: Array.from({ length: 20 }, (_, index) => ({
        id: `w${index}`, futureWeek: true,
        sessions: [{ ...session(`s${index}`), weekday: 99, name: 'y'.repeat(200), futureSession: 'kept', exercises: [] }],
      })),
    })
    expect(p.name).toHaveLength(120)
    expect(p.version).toBe(0)
    expect(p.status).toBe('draft')
    expect(p.createdAt).toBe(0)
    expect(p.updatedAt).toBe(0)
    expect(p.weeks).toHaveLength(16)
    expect(p.weeks[0].sessions[0]).toMatchObject({ weekday: 6, futureSession: 'kept' })
    expect(p.weeks[0].sessions[0].name).toHaveLength(80)
    expect(p.future).toEqual({ mode: 2 })
    expect(p.weeks[0].futureWeek).toBe(true)
  })

  it('drops blank exercise rows while keeping a custom name-only row', () => {
    const saved = serializeSession(session('s1', 'AM', [
      { id: 'blank', exerciseId: '', name: '   ', sets: 3 },
      { id: 'custom', name: 'Mi ejercicio', sets: 500, reps: 5000, rir: 99, note: 'z'.repeat(1000) },
    ]))
    expect(saved.exercises).toHaveLength(1)
    expect(saved.exercises[0]).toMatchObject({ id: 'custom', name: 'Mi ejercicio', sets: 20, reps: 999, rir: 10 })
    expect(saved.exercises[0].note).toHaveLength(500)
    expect(serializeSession({})).toBeNull()
  })

  it('publishes an immutable snapshot and increments its integer version', () => {
    const draft = createTrainerProgram({ id: 'p1', name: 'Block', weeks: 2, now: 10 })
    const published = publishTrainerProgram(draft, 30)
    expect(published).toMatchObject({ version: 1, status: 'published', updatedAt: 30 })
    expect(published.published).toMatchObject({ version: 1, publishedAt: 30, name: 'Block' })
    expect(published.published.weeks).not.toBe(published.weeks)
    expect(Object.isFrozen(published.published)).toBe(true)
    published.weeks[0].sessions.push(session('later'))
    expect(published.published.weeks[0].sessions).toHaveLength(0)
    expect(publishTrainerProgram(published, 40).version).toBe(2)
  })
})
