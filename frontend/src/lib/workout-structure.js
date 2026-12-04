import { circuitOf, stationsOf, stepAt } from './circuit.js'
import { modeOf, supersetUnits } from './history.js'
import { pyramidRestFor } from './pyramid.js'
import { supersetMeta } from './superset-meta.js'
import { ownExerciseRest, ownSetRest, restAfterSet, restSecFor, transitionRestFor, warmupRestSecFor } from './supersetFlow.js'
import { isWarmupRow } from './workout-model.js'

const positive = (v, max) => Number.isFinite(v) && v > 0 && v <= max ? v : null
const seconds = v => positive(v, 86400)
const pauseOf = (sec, origin) => sec === 0 || seconds(sec) != null ? { sec, origin } : { sec: null, origin: 'unknown' }
const kinds = { cardio: 'cardio', time: 'isometric', distance: 'distance' }
const confirmed = (explicit, effective, max) => explicit === effective ? positive(explicit, max) : null

function workSegment(entry, cfg, row, setIndex, entryIndex, round = null, doseIndex = setIndex, clockSec = undefined) {
  const mode = modeOf({ ...entry.target, id: entry.id })
  const kind = entry.target.prescriptionKind || kinds[mode] || null
  const warm = isWarmupRow(row)
  const doses = cfg.prescribedSets
  const overridden = !!entry.sessionTarget
  // Effective session rows can contain defaults, warm-up ramps, history and progression.
  // Only accept numbers that still match the source, or a dated override's explicit rows.
  const dose = overridden ? row : warm ? {} : doses?.length ? (doses[doseIndex] || {}) : cfg
  const sec = mode === 'cardio' ? seconds((confirmed(dose.min ?? cfg.min, row.min, 1440) ?? 0) * 60)
    : mode === 'time' ? confirmed(dose.sec, row.sec, 86400) : null
  const time = clockSec === undefined ? sec : sec != null && clockSec === Math.round(sec) ? clockSec : null
  const metres = mode === 'distance' ? confirmed(dose.m, row.m, 1e10) : null
  const reps = ['running', 'sprint'].includes(kind) && !overridden ? positive(row.targetReps, 999) : null
  const rpe = !overridden ? confirmed(dose.targetRpe, row.targetRpe ?? entry.target.targetRpe, 10) : null
  const pct = kind === 'sprint' && !overridden ? confirmed(dose.intensityPct, row.intensityPct, 100) : null
  const intensity = rpe >= 1 ? { scale: 'rpe', value: rpe } : pct != null ? { scale: 'percent', value: pct } : null
  return {
    phase: warm ? 'warmup' : 'work', sec: time, distanceM: metres, reps,
    intensity, kind, mode, entryIndex, setIndex, round, group: entry.sg ?? null,
    routineId: entry.rid, exerciseId: entry.id,
    origin: time != null || metres != null || intensity ? 'prescribed' : 'unknown',
  }
}

function regularRest(entries, unit, idx, i, transition, profile) {
  const entry = entries[idx]
  const row = entry.sets[i]
  const own = ownSetRest(row)
  if (own !== null) return pauseOf(own, 'prescribed')
  if (transition) {
    const explicit = transitionRestFor(entries, unit)
    if (explicit !== null) return pauseOf(explicit, 'prescribed')
    const effective = transitionRestFor(entries, unit, profile.nextRestSec)
    if (effective !== null) return pauseOf(effective, 'operational')
  }
  const setRest = { idx, sec: pyramidRestFor(entry.target, entry.sets, i) }
  const work = restSecFor(entries, unit, profile.restSec, setRest)
  const rest = warmupRestSecFor(entry, i, work, profile.warmupRestSec)
  const groupRest = unit.length > 1 && supersetMeta(entries, unit, { onTarget: true }).rest > 0
  const specified = groupRest || unit.every(j => (j === idx && setRest.sec > 0) || ownExerciseRest(entries[j].target) !== null)
  if (!specified && !Number.isFinite(profile.restSec)) return { sec: null, origin: 'unknown' }
  return pauseOf(rest, specified && !isWarmupRow(row) ? 'prescribed' : 'operational')
}

function appendRegular(segments, entries, configs, unit, lastUnit, profile) {
  if (unit.some(idx => entries[idx].sets.some(row => row.side || row.sides) || entries[idx].target.intensifier)) return false
  const rounds = Math.max(...unit.map(idx => entries[idx].sets.length))
  for (let i = 0; i < rounds; i++) {
    const current = unit.filter(idx => entries[idx].sets[i])
    for (const idx of current) {
      const rows = entries[idx].sets
      const doseIndex = rows.slice(0, i).filter(row => !isWarmupRow(row)).length
      segments.push(workSegment(entries[idx], configs[idx], rows[i], i, idx, unit.length > 1 ? i : null, doseIndex))
    }
    const unitDone = i === rounds - 1
    if (!restAfterSet({ unitDone, lastUnit })) continue
    const idx = current.at(-1)
    const pause = regularRest(entries, unit, idx, i, unitDone, profile)
    if (pause.sec === 0 && pause.origin !== 'operational') continue
    segments.push({ phase: unitDone ? 'transition' : 'rest', ...pause, round: unit.length > 1 ? i : null })
  }
  return true
}

function appendCircuit(segments, entries, configs, unit, circuit) {
  if (circuit.mode !== 'circuit') return false
  const cfg = { ...circuit, roundRest: supersetMeta(entries, unit, { onTarget: true }).rest }
  const stations = stationsOf(entries, unit, modeOf)
  // The native circuit total starts after its interactive Get Ready countdown.
  for (let i = 1, step; (step = stepAt(cfg, stations, i)); i++) {
    if (step.k === 'rest') {
      segments.push({ phase: 'rest', ...pauseOf(step.sec, 'prescribed'), round: step.r })
      continue
    }
    const idx = stations[step.m].idx
    const entry = entries[idx]
    const rows = entry.sets.filter(row => !isWarmupRow(row))
    const doseIndex = cfg.stationDoses ? step.r : 0
    const row = rows[doseIndex]
    if (!row) return false
    segments.push(workSegment(entry, configs[idx], row, step.r, idx, step.r, doseIndex, step.sec))
  }
  return true
}

const hidden = () => ({ layout: 'none', intensityScale: 'schematic', segments: [], summary: { totalSec: null } })

export function workoutStructure({ entries, routines }, profile) {
  const configs = routines.flatMap(r => r.ex || [])
  return structureFor(entries, configs, profile)
}

function structureFor(entries, configs, profile) {
  if (!entries.length || configs.length !== entries.length || configs.some((cfg, i) => cfg?.id !== entries[i].id)) return hidden()
  const units = supersetUnits(entries).filter(unit => unit.some(idx => entries[idx].sets.length))
  const segments = []
  for (const [i, unit] of units.entries()) {
    if (unit.some(idx => entries[idx].rid !== entries[unit[0]].rid)) return hidden()
    const circuit = circuitOf(entries, unit, { onTarget: true })
    const valid = circuit
      ? appendCircuit(segments, entries, configs, unit, circuit)
      : appendRegular(segments, entries, configs, unit, i === units.length - 1, profile)
    if (!valid) return hidden()
  }

  const work = segments.filter(s => s.phase === 'work')
  if (!work.some(s => s.sec != null || s.distanceM != null)) return hidden()
  const pauses = segments.filter(s => s.phase === 'rest' || s.phase === 'transition')
  const time = segments.every(s => s.sec != null)
  const sum = list => list.reduce((total, s) => total + (s.sec ?? 0), 0)
  const distanceByKind = {}
  for (const s of work) {
    if (s.distanceM != null) distanceByKind[s.kind] = (distanceByKind[s.kind] || 0) + s.distanceM * (s.reps ?? 1)
  }
  const scale = work[0]?.intensity?.scale
  const intensityScale = scale && work.every(s => s.intensity?.scale === scale) ? scale : 'schematic'
  return {
    // A profile timer switched off still qualifies the estimate, without drawing a pause.
    segments: segments.filter(s => s.sec !== 0), layout: time ? 'time' : 'schematic', intensityScale,
    summary: {
      workSec: sum(work), restSec: sum(pauses), totalSec: time ? sum(segments) : null,
      distanceM: Object.values(distanceByKind).reduce((a, b) => a + b, 0) || null,
      distanceByKind, partialDistance: work.some(s => s.mode === 'distance' && s.distanceM == null),
      operational: segments.some(s => s.origin === 'operational'),
      groupedReps: work.some(s => s.reps > 1),
    },
  }
}


const intervalModes = new Set(['cardio', 'distance'])
const strengthKinds = new Set(['strength', 'ballistic', 'plyometric', 'isometric'])

export function workoutPreviewBlocks(built, profile) {
  const { entries, routines } = built
  const configs = routines.flatMap(r => r.ex || [])
  const blocks = []
  // Routines keep their own group IDs. A circuit is a separate block even when another follows it.
  for (const unit of supersetUnits(entries.map(e => ({ sg: e.sg ? JSON.stringify([e.rid, e.sg]) : null })))) {
    const circuit = circuitOf(entries, unit, { onTarget: true })
    const interval = unit.every(i => !strengthKinds.has(entries[i].target.prescriptionKind) && intervalModes.has(modeOf(entries[i].target)))
    const kind = circuit ? 'circuit' : interval ? 'interval' : 'strength'
    const previous = blocks.at(-1)
    const entry = entries[unit[0]]
    const superset = kind === 'strength' && unit.length > 1
    if (kind !== 'circuit' && !superset && previous?.kind === kind && !previous.superset && previous.rid === entry.rid) {
      previous.indices.push(...unit)
    } else {
      blocks.push({ kind, indices: unit, rid: entry.rid, superset, ...(circuit ? {
        name: entry.target.sgName,
        format: entry.target.circuitFormat,
        rounds: circuit.rounds,
      } : {}) })
    }
  }
  return blocks.map(block => {
    if (block.kind === 'strength') return block
    const structure = structureFor(block.indices.map(i => entries[i]), block.indices.map(i => configs[i]), profile)
    // Resistance stations can identify their place in a mixed circuit. A resistance-only block has no curve.
    if (block.kind === 'circuit' && !structure.segments.some(s => intervalModes.has(s.mode))) return block
    return { ...block, structure }
  })
}
