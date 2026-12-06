// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { compileTrainerProgram } from '../../../../api/trainers/program-compile.js'
import { buildSessionEntries } from '../../lib/session-start.js'
import { supersetUnits } from '../../lib/history.js'
import { circuitOf, stationsOf } from '../../lib/circuit.js'
import { DEF } from '../../store/useStore.js'
import { startRun, tickRun, doneStep, runStep, stepEndsAt } from '../../lib/circuit.js'

const program = names => ({ id: 'synthetic', name: 'Prueba', version: 1, weeks: [{ id: 'w', sessions: [{ id: 's', weekday: 1, slot: 'AM', exercises: names.map((id) => ({ id, exerciseId: id, name: id, sets: 3, reps: 8, group: 'g', groupKind: 'circuit', circuitFormat: 'emom', circuitEverySec: 60, circuitIntervalCount: 6 })) }] }] })

describe('assigned EMOM clock', () => {
  for (const names of [['a'], ['a', 'b']]) it(`runs ${names.length} synthetic stations on schedule`, () => {
    const exercises = compileTrainerProgram(program(names), { startDate: '2026-12-07' }).routines[0].ex
    const entries = buildSessionEntries(structuredClone(DEF), { id: 'routine', ex: exercises }, { supervised: true })
    const unit = supersetUnits(entries)[0]
    const cfg = circuitOf(entries, unit, { onTarget: true })
    expect(cfg).toEqual({ mode: 'emom', every: 60, count: 6 })
    const stations = stationsOf(entries, unit)
    expect(stations.map(s => s.id)).toEqual(names)
    let run = startRun({ cfg, stations, unit }, 1000)
    run = tickRun(run, 11000).run
    for (let i = 0; i < 6; i++) {
      expect(runStep(run)).toMatchObject({ k: 'work', m: i % names.length, sec: 60 })
      const boundary = 11000 + (i + 1) * 60000
      run = doneStep(run, boundary - 45000).run
      expect(stepEndsAt(run)).toBe(boundary)
      run = tickRun(run, boundary - 1).run
      expect(run.i).toBe(i + 1)
      run = tickRun(run, boundary).run
      expect(run.ended ? run.endedAt : run.at).toBe(boundary)
    }
    expect(run.ended).toBe('done')
  })
})
