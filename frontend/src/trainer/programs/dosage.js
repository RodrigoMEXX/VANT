import { isCardio, isDistanceEx, isHold } from '../../lib/exercises.js'

export const EXERCISE_KINDS = {
  strength: 'Strength',
  plyometric: 'Plyometrics',
  ballistic: 'Ballistics',
  isometric: 'Isometric',
  sprint: 'Sprint',
  running: 'Running',
  distance: 'Distance-based',
  cardio: 'Cardio',
}

export const DOSE_LABELS = {
  sets: 'Sets', reps: 'Reps', dose: 'Dose', duration: 'Duration', distance: 'Distance',
  distanceUnit: 'Unit', load: 'Load (kg)', intensityPct: 'Intensity (%)',
  velocityLossPct: 'Velocity loss (%)', rir: 'RIR', rpe: 'RPE', restSec: 'Rest', speed: 'Speed',
  sprintGoal: 'Sprint goal', effort: 'Effort',
}

const fields = {
  strength: ['reps', 'load', 'rir', 'restSec'],
  plyometric: ['reps', 'load', 'restSec'],
  ballistic: ['reps', 'load', 'restSec'],
  isometric: ['duration', 'load', 'rpe', 'restSec'],
  sprint: ['reps', 'distance', 'load', 'intensityPct', 'velocityLossPct', 'restSec'],
  running: ['reps', 'distance', 'distanceUnit', 'rpe', 'restSec'],
  distance: ['distance', 'load', 'rpe', 'restSec'],
  cardio: ['duration', 'rpe', 'restSec'],
}

export const doseFields = kind => fields[kind] ?? fields.strength

const doseFieldSet = new Set(Object.values(fields).flat())

export function withExerciseKind(row, kind) {
  const allowed = new Set(doseFields(kind))
  const next = { ...row, kind }
  if (kind !== 'running' && kind !== 'sprint') delete next.trackRepTime
  for (const field of doseFieldSet) if (!allowed.has(field)) delete next[field]
  delete next.speed
  const hasLoad = next.load != null || next.variableSets?.some(set => set.load != null) || next.variableBlocks?.some(block => block.load != null)
  if (allowed.has('load') && hasLoad) next.loadUnit = 'kg'
  else delete next.loadUnit
  if (['running', 'sprint', 'distance'].includes(kind)) next.distanceUnit = kind === 'running' ? next.distanceUnit || 'm' : 'm'
  else delete next.distanceUnit
  if (kind === 'cardio') {
    next.durationUnit = 's'
    next.durationDisplayUnit ||= row.durationUnit === 'min' ? 'min' : 's'
  } else if (kind === 'isometric') {
    next.durationUnit = 's'
    delete next.durationDisplayUnit
  } else {
    delete next.durationUnit
    delete next.durationDisplayUnit
  }
  if (next.variableSets) next.variableSets = next.variableSets.map(set => Object.fromEntries(
    Object.entries(set).filter(([field]) => allowed.has(field)),
  ))
  if (next.variableBlocks) next.variableBlocks = next.variableBlocks.map(block => Object.fromEntries(
    Object.entries(block).filter(([field]) => allowed.has(field)
      || ['sets', 'restDisplayUnit', 'blockRestSec', 'blockRestDisplayUnit'].includes(field)
      || (field === 'distanceUnit' && allowed.has('distance'))
      || (field === 'durationDisplayUnit' && allowed.has('duration'))),
  ))
  return next
}

export function exerciseKind(row, exercise) {
  if (Object.hasOwn(EXERCISE_KINDS, row.kind || '')) return row.kind
  const name = [row.name, exercise?.n].filter(Boolean).join(' ').toLowerCase()
  if (row.mode === 'time' || isHold(exercise) || isHold(row.exerciseId) || /\b(?:isom[ée]tric\w*|planks?|planchas?|wall sit)\b/i.test(name)) return 'isometric'
  if (/\b(?:sprints?|aceleraci[oó]n|acceleration)\b/i.test(name)) return 'sprint'
  if (/\b(?:run|running|jogging|trote|correr|carrera)\b/i.test(name)) return 'running'
  if (row.mode === 'distance' || isDistanceEx(exercise) || isDistanceEx(row.exerciseId)) return 'distance'
  if (row.mode === 'cardio' || isCardio(exercise || row.exerciseId)) return 'cardio'
  return 'strength'
}

export function distanceWithUnit(row, unit) {
  if ((row.distanceUnit || 'm') === unit) return row
  const convert = value => value == null ? value : Number((unit === 'km' ? value / 1000 : value * 1000).toFixed(6))
  return {
    ...row,
    distanceUnit: unit,
    ...(row.distance != null ? { distance: convert(row.distance) } : {}),
    ...(row.variableSets ? {
      variableSets: row.variableSets.map(set => set.distance == null ? set : { ...set, distance: convert(set.distance) }),
    } : {}),
  }
}

export const durationUnit = row => row.kind === 'cardio' && (row.durationDisplayUnit === 'min' || (!row.durationDisplayUnit && row.durationUnit === 'min')) ? 'min' : 's'
export const durationForDisplay = (seconds, unit) => seconds == null ? '' : unit === 'min' ? Number((seconds / 60).toFixed(6)) : seconds
export const durationFromDisplay = (value, unit) => value === '' ? null : Number(value) * (unit === 'min' ? 60 : 1)

// This module is also loaded by MCP in plain Node. Keep it free of browser/React
// dependencies; UI callers inject their translator, non-UI callers keep legacy text.
const defaultDoseText = (key, value) => ({
  '{0} set': `${value} series`,
  '{0} sets': `${value} series`,
  '{0} % intensity': `${value} % intensidad`,
  '{0} % velocity loss': `${value} % pérdida de velocidad`,
  '{0} s rest': `${value} s descanso`,
})[key] || key.replace('{0}', String(value))

export function describeDose(row, dose = row, t = defaultDoseText) {
  const kind = exerciseKind(row)
  const value = key => Object.hasOwn(dose, key) ? dose[key] : row[key]
  const parts = []
  if (dose === row && row.sets != null) parts.push((row.sets===1?t('{0} set',1):t('{0} sets',row.sets)))
  if (doseFields(kind).includes('reps') && value('reps') != null) parts.push(`${value('reps')} reps`)
  if (doseFields(kind).includes('duration') && value('duration') != null) {
    const unit = kind === 'cardio' && dose.durationDisplayUnit === 'min' ? 'min' : durationUnit(row)
    parts.push(`${durationForDisplay(value('duration'), unit)} ${unit}`)
  }
  if (['sprint', 'running', 'distance'].includes(kind) && value('distance') != null) parts.push(`${value('distance')} ${kind === 'running' ? dose.distanceUnit || row.distanceUnit || 'm' : 'm'}`)
  if (doseFields(kind).includes('load') && value('load') != null) parts.push(`${value('load')} kg`)
  if (kind === 'strength' && value('rir') != null) parts.push(`RIR ${value('rir')}`)
  if (doseFields(kind).includes('rpe') && value('rpe') != null) parts.push(`RPE ${value('rpe')}`)
  if (kind === 'sprint' && value('intensityPct') != null) parts.push(t('{0} % intensity',value('intensityPct')))
  if (kind === 'sprint' && value('velocityLossPct') != null) parts.push(t('{0} % velocity loss',value('velocityLossPct')))
  if (value('restSec') != null) parts.push(t('{0} s rest',value('restSec')))
  return parts.join(' · ')
}
