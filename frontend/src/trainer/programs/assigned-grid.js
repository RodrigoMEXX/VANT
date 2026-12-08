import { trainerProgrammeRow } from '../library/model.js'

const nativeKind = exercise => {
  if (exercise.prescriptionKind) return exercise.prescriptionKind
  if (exercise.mode === 'time') return 'isometric'
  if (exercise.mode === 'distance') return 'distance'
  if (exercise.mode === 'cardio') return 'cardio'
  return 'strength'
}

const fromNativeDose = dose => {
  if (!dose) return {}
  const row = {}
  for (const key of ['reps', 'rpe', 'rir', 'restSec', 'duration', 'distance', 'pace', 'speed', 'watts', 'height']) {
    if (dose[key] != null) row[key] = dose[key]
  }
  if (dose.w != null) row.load = dose.w
  if (dose.r != null) row.reps = dose.r
  if (dose.sec != null) row.duration = dose.sec
  if (dose.m != null) row.distance = dose.m
  if (dose.min != null) {
    row.duration = dose.min * 60
    row.durationDisplayUnit = 'min'
  }
  if (dose.targetRir != null) row.rir = dose.targetRir
  if (dose.targetRpe != null) row.rpe = dose.targetRpe
  return row
}

/** The native routine as rows that the programme builder's ExerciseGrid can edit. */
export function assignedGridRows(routine, catalogue = []) {
  const byId = new Map(catalogue.map(exercise => [String(exercise.id), exercise]))
  return routine.ex.map((exercise, index) => {
    const catalogueExercise = byId.get(String(exercise.id))
    const rowId = exercise.assignedRowId || `${routine.id}-ex-${index + 1}`
    const kind = nativeKind(exercise)
    const row = {
      ...trainerProgrammeRow(catalogueExercise || {
        id: exercise.id,
        name: exercise.name || String(exercise.id),
        custom: !catalogueExercise,
      }, rowId),
      exerciseId: String(exercise.id),
      kind,
    }
    for (const key of ['sets', 'reps', 'rpe', 'rir', 'restSec', 'tempo', 'note', 'mode', 'distance', 'duration',
      'pace', 'speed', 'watts', 'height', 'loadUnit', 'distanceUnit', 'durationUnit', 'durationDisplayUnit']) {
      if (exercise[key] != null) row[key] = exercise[key]
    }
    if (exercise.weight != null) row.load = exercise.weight
    if (exercise.pct != null) row.pct1rm = exercise.pct
    if (exercise.sg) row.group = exercise.sg
    if (exercise.sgName) row.circuitName = exercise.sgName
    if (exercise.sgCircuit) {
      row.groupKind = 'circuit'
      row.circuitRounds = exercise.sets
      if (exercise.sgCircuit.mode === 'emom') row.circuitFormat = 'emom'
      row.circuitEverySec = exercise.sgCircuit.every
      row.circuitIntervalCount = exercise.sgCircuit.count
    }
    if (exercise.prescribedSets?.length) {
      row.variableSets = exercise.prescribedSets.map(fromNativeDose)
      row.sets = exercise.prescribedSets.length
      if (exercise.sgCircuit && row.circuitRounds == null) row.circuitRounds = row.sets
    }
    if (exercise.approvedAlternatives?.length) row.approvedAlternatives = exercise.approvedAlternatives
    if (exercise.trackRepTime) row.trackRepTime = true
    return row
  })
}
