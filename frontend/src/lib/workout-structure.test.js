import { describe, expect, it } from 'vitest'
import { compileTrainerProgram } from '../../../api/trainers/program-compile.js'
import { buildCombinedEntries } from './session-merge.js'
import { workoutPreviewBlocks, workoutStructure } from './workout-structure.js'
import fixtures from '../../../docs/projects/workout-visualizer/04_CASOS_PRUEBA.json'

function fixture(id) {
  const { rows, expected } = fixtures.cases.find(c => c.id === id)
  const { routines } = compileTrainerProgram({
    id: 'demo', name: 'Test', version: 1, weeks: [{ id: 'week', sessions: [{
      id, name: id, weekday: 1, slot: 'AM',
      exercises: rows.map((row, i) => ({ ...row, id: 'row' + i, name: 'Station ' + i, personal: true })),
    }] }],
  }, { trainer: { id: 'trainer' }, startDate: '2026-12-03' })
  const st = { routines, workouts: [], unit: 'kg', restSec: 120 }
  return { st, expected, built: buildCombinedEntries(st, [routines[0].id], { supervised: true }) }
}

describe('workoutStructure from compiled Coach rows', () => {
  it.each(fixtures.cases.map(c => c.id))('%s', id => {
    const { built, st, expected } = fixture(id)
    const snapshot = structuredClone(built)
    const result = workoutStructure(built, st)
    expect(built).toEqual(snapshot)
    const work = result.segments.filter(s => s.phase === 'work')
    const rest = result.segments.filter(s => s.phase === 'rest')
    for (const key of ['totalSec', 'workSec', 'restSec', 'distanceM']) {
      if (Object.hasOwn(expected, key)) expect(result.summary[key], key).toBe(expected[key])
    }
    if (expected.layout) expect(result.layout).toBe(expected.layout)
    if (expected.workSegments) expect(work).toHaveLength(expected.workSegments)
    if (expected.internalRests != null) expect(rest).toHaveLength(expected.internalRests)
    if (expected.internalRestSequenceSec) expect(rest.map(s => s.sec)).toEqual(expected.internalRestSequenceSec)
    if (expected.stationOrder) expect(work.map(s => s.entryIndex)).toEqual(expected.stationOrder)
    if (expected.repsPerSet) {
      expect(work.map(s => s.reps)).toEqual([4, 4, 4])
      expect(result.intensityScale).toBe('percent')
    }
    if (id === 'transition') {
      expect(result.segments.map(s => [s.phase, s.sec])).toEqual([
        ['work', 240], ['rest', 120], ['work', 240], ['transition', 120], ['work', 300],
      ])
    }
    if (id === 'strength_fallback') expect(result.layout).toBe('none')
  })

  it('adds scheduled timed blocks without inferring a phase from the exercise name', () => {
    const { st, built } = fixture('time_intervals')
    const routine = built.routines[0]
    const sets = routine.ex[0].prescribedSets.map((set, i, all) => ({
      ...set, restSec: i === all.length - 1 ? 0 : set.restSec,
    }))
    const cardio = (id, min, restSec) => ({ id, mode: 'cardio', prescribedSets: [{ min, restSec }] })
    const configured = { ...routine, ex: [
      cardio('warm-up', 10, 0), { ...routine.ex[0], prescribedSets: sets }, cardio('cool-down', 5, 0),
    ] }
    const profile = { ...st, routines: [configured] }
    const result = workoutStructure(buildCombinedEntries(profile, [configured.id], { supervised: true }), profile)
    expect(result.summary.totalSec).toBe(54 * 60)
    expect(result.segments.filter(s => s.phase === 'work')).toHaveLength(8)
  })

  it('uses the selected day’s effective rows and their explicit no-pause override', () => {
    const d = '2026-12-04'
    const routine = { id: 'holds', name: 'Holds', ex: [{ id: 'hold', mode: 'time', prescriptionKind: 'isometric', prescribedSets: [{ sec: 20, restSec: 60 }] }] }
    const st = { routines: [routine], workouts: [], unit: 'kg', restSec: 90, sessionTargets: {
      change: { rid: routine.id, d, unit: 'kg', ex: [{ id: 'hold', rows: [{ sec: 30, rest: 0 }, { sec: 40 }] }] },
    } }
    const built = buildCombinedEntries(st, [routine.id], { date: d, supervised: true })
    expect(workoutStructure(built, st).segments.map(s => s.sec)).toEqual([30, 40])
  })

  it('marks a zero profile rest as operational without drawing a pause', () => {
    const routine = { id: 'personal', ex: [{ id: 'hold', mode: 'time', sec: 30, sets: 2, prog: 'off' }] }
    const st = { routines: [routine], workouts: [], unit: 'kg', restSec: 0 }
    const result = workoutStructure(buildCombinedEntries(st, [routine.id]), st)
    expect(result.segments.map(s => s.phase)).toEqual(['work', 'work'])
    expect(result.summary).toMatchObject({ totalSec: 60, operational: true })
  })

  it('keeps operational rests distinct and never quantifies a mix of intensity scales', () => {
    const { built, st } = fixture('time_intervals')
    const sprint = fixture('nested_sprint').built
    const mixed = { entries: [...built.entries, ...sprint.entries], routines: [...built.routines, ...sprint.routines] }
    expect(workoutStructure(mixed, st).intensityScale).toBe('schematic')
    const routine = { id: 'personal', ex: [{ id: 'hold', mode: 'time', sec: 30, sets: 2, prog: 'off' }] }
    const personal = { ...st, routines: [routine] }
    const result = workoutStructure(buildCombinedEntries(personal, ['personal']), personal)
    expect(result.segments[1]).toMatchObject({ phase: 'rest', sec: 120, origin: 'operational' })
    expect(result.summary.totalSec).toBe(180)
  })
})

describe('ordered preview blocks', () => {
  it.each([true, false])('preserves the mixed session order (circuit first: %s)', circuitFirst => {
    const { st, built } = fixture('hybrid_circuit')
    const circuit = built.routines[0].ex
    const force = [
      { id: 'squat', mode: 'reps', prescriptionKind: 'strength', sg: 'a', sets: 3, reps: 10 },
      { id: 'deadlift', mode: 'reps', prescriptionKind: 'strength', sg: 'a', sets: 3, reps: 10 },
    ]
    const routine = { ...built.routines[0], ex: circuitFirst ? [...circuit, ...force] : [...force, ...circuit] }
    const profile = { ...st, routines: [routine] }
    const mixed = buildCombinedEntries(profile, [routine.id], { supervised: true })
    const blocks = workoutPreviewBlocks(mixed, profile)
    expect(blocks.map(block => block.kind)).toEqual(circuitFirst ? ['circuit', 'strength'] : ['strength', 'circuit'])
    const graph = blocks.find(block => block.kind === 'circuit').structure
    expect(graph.segments.filter(s => s.phase === 'work')).toHaveLength(9)
    expect(new Set(graph.segments.filter(s => s.phase === 'work').map(s => s.exerciseId)).size).toBe(3)
    expect(graph.summary.restSec).toBe(240)
  })

  it('keeps isolated strength, ballistic, plyometric and timed isometric rows off the chart', () => {
    const kinds = ['strength', 'ballistic', 'plyometric', 'isometric']
    const routine = { id: 'r', ex: kinds.map((prescriptionKind, i) => ({
      id: String(i), prescriptionKind, mode: i === 3 ? 'time' : 'reps', prescribedSets: [{ sec: 30, r: 10 }],
    })) }
    const profile = { routines: [routine], unit: 'kg', workouts: [] }
    const blocks = workoutPreviewBlocks(buildCombinedEntries(profile, [routine.id]), profile)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ kind: 'strength', indices: [0, 1, 2, 3] })
    expect(blocks[0].structure).toBeUndefined()
  })
})
