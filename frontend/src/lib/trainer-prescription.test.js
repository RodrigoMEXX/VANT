import { expect, it } from 'vitest'
import { applyOps } from '../../../api/trainers/ops.js'
import { compileTrainerProgram } from '../../../api/trainers/program-compile.js'
import { circuitOf, doneStep, runStep, startRun, stationNow, stationsOf, tickRun } from './circuit.js'
import { modeOf } from './history.js'
import { programmeStatus, reconcileProgrammeSchedule } from './programmes.js'
import { buildSessionEntries } from './session-start.js'

function install(exercises, unit = 'kg') {
  const program = {
    id: 'trainer-program', name: 'Fuerza', version: 1,
    weeks: [{ id: 'w1', sessions: [{ id: 's1', name: 'Lunes', slot: 'AM', weekday: 1, exercises }] }],
  }
  const bundle = compileTrainerProgram(program, { trainer: { id: 'coach' }, startDate: '2026-11-23' })
  const state = { routines: [], customEx: [], workouts: [], week: {}, unit, startFrom: 'last' }
  applyOps(state, [{ op: 'program.install', bundle }], { by: { kind: 'trainer', id: 'coach' }, t: 1 })
  return state
}

it('opens prescribed sets in the athlete workout with exact targets and separate logged effort', () => {
  const state = install([
    { id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', variableSets: [
      { reps: 10, load: 100, rir: 3 }, { reps: 9, load: 110, rir: 2 }, { reps: 10, load: 110, rir: 0 },
    ] },
    { id: 'plank', exerciseId: '0463', name: 'Plancha', kind: 'isometric', duration: 35, rpe: 8, restSec: 45 },
    { id: 'run', exerciseId: '0026', name: 'Running', kind: 'running', distance: 2.5, distanceUnit: 'km' },
  ], 'lb')
  const [press, plank, run] = buildSessionEntries(state, state.routines[0])
  expect(press.sets.map(set => [set.r, set.w, set.targetRir])).toEqual([[10, 220.4623, 3], [9, 242.5085, 2], [10, 242.5085, 0]])
  expect(press.sets.every(set => set.rir == null && !set.done)).toBe(true)
  expect(plank.sets[0]).toMatchObject({ sec: 35, targetRpe: 8, restSec: 45, done: false })
  expect(run.sets[0]).toMatchObject({ m: 2500, done: false })
})

it('runs a circuit with distinct doses, rests and station counts', () => {
  const state = install([
    { id: 'sprint', name: 'Aceleración con trineo', kind: 'sprint', group: 'c1', groupKind: 'circuit', variableSets: [
      { reps: 1, distance: 20, load: 20, intensityPct: 90, restSec: 5 },
      { reps: 1, distance: 30, load: 10, intensityPct: 95, restSec: 7 },
    ] },
    { id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', group: 'c1', groupKind: 'circuit', sets: 1, reps: 8, restSec: 6 },
  ])
  const entries = buildSessionEntries(state, state.routines[0])
  const unit = [0, 1]
  const cfg = circuitOf(entries, unit, { onTarget: true })
  const stations = stationsOf(entries, unit, modeOf)
  let run = startRun({ unit, cfg, stations }, 1)
  run = doneStep(run, 1001).run
  expect(stationNow(run, 0)).toMatchObject({ m: 20, w: 20, intensityPct: 90 })
  run = doneStep(run, 2001).run
  expect(runStep(run)).toMatchObject({ k: 'rest', sec: 5 })
  run = tickRun(run, 7001).run
  expect(stationNow(run, 1)).toMatchObject({ reps: 8 })
  run = doneStep(run, 8001).run
  expect(runStep(run)).toMatchObject({ k: 'rest', sec: 6 })
  run = tickRun(run, 14001).run
  expect(stationNow(run, 0)).toMatchObject({ m: 30, w: 10, intensityPct: 95 })
  run = doneStep(run, 15001).run
  expect(run.ended).toBe('done')
  expect(run.log.map(item => item.m)).toEqual([0, 1, 0])
})

it('keeps the existing plan before a trainer programme starts and activates it on the scheduled date', () => {
  const state = install([{ id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', reps: 8 }])
  expect(state.week).toEqual({})
  expect(programmeStatus(state, '2026-11-22')).toMatchObject({ pending: true, current: null })
  expect(reconcileProgrammeSchedule(state, '2026-11-22')).toBe(false)
  expect(reconcileProgrammeSchedule(state, '2026-11-23')).toBe(true)
  expect(state.week[1]).toEqual([state.routines[0].id])
})
