import { kindOfName } from './cardio-kind.js'
import { HEART_RATE_ZONES } from './heart-rate-zones.js'
import { modeOf } from './history.js'
import { doseFields, EXERCISE_KINDS } from '../trainer/programs/dosage.js'

// Catalog and custom running use the same classifier as cardio goals. The explicit
// format lets an athlete correct the classification without changing the catalog.
export const quickRunOf = (slot, exercise) => slot.quickRun === true ||
  (slot.quickRun == null && !slot.prescriptionKind && kindOfName(exercise?.n, exercise?.eq) === 'run')

export function asQuickRun(slot, mode = slot.mode === 'distance' ? 'distance' : 'time') {
  const { min, speed, m, sec, weight, side, bodyweight, repsMin, targetRir, targetHrZone, quickCardio, quickDose, intensityPct, velocityLossPct, ...rest } = slot
  const legacyPace = speed > 0 ? Math.round(3600 / speed) : 0
  const pace = legacyPace > 0 ? `${Math.floor(legacyPace / 60)}:${String(legacyPace % 60).padStart(2, '0')}` : undefined
  return {
    ...rest, quickRun: true, prescriptionKind: 'running', mode, reps: slot.quickRun || slot.prescriptionKind === 'sprint' ? slot.reps ?? 1 : 1,
    ...(mode === 'distance' ? { m: m || 400 } : { sec: sec || (min ? Math.round(min * 60) : 60) }),
    ...(pace && !rest.targetRpe && !rest.pace ? { pace } : {}),
  }
}

export function asQuickCardio(slot, defaults) {
  const { quickRun, quickCardio, m, sec, min, pace, weight, reps, repsMin, side, bodyweight, targetRir, quickDose, intensityPct, velocityLossPct, trackRepTime, ...rest } = slot
  const duration = min ?? (sec > 0 ? sec / 60 : defaults.min)
  return {
    ...rest, mode: 'cardio', quickCardio: true, prescriptionKind: 'cardio',
    min: duration, speed: slot.speed ?? 0,
  }
}

const modesByKind = {
  strength: 'reps', plyometric: 'reps', ballistic: 'reps', isometric: 'time',
  sprint: 'distance', running: 'distance', distance: 'distance', cardio: 'cardio',
}
const primaryFields = {
  reps: 'reps', load: 'weight', rpe: 'targetRpe', rir: 'targetRir',
  intensityPct: 'intensityPct', velocityLossPct: 'velocityLossPct',
}

export function quickKindOf(slot, exercise) {
  if (Object.hasOwn(EXERCISE_KINDS, slot.prescriptionKind || '')) return slot.prescriptionKind
  if (quickRunOf(slot, exercise)) return 'running'
  return { reps: 'strength', time: 'isometric', distance: 'distance', cardio: 'cardio' }[modeOf(slot)]
}

// Use the same applicable metrics as the coach workspace. Keep only targets the
// new format can interpret, while retaining the slot's identity, notes and grouping.
export function asQuickKind(slot, kind, defaults) {
  const { min, speed, m, sec, pace, weight, reps, repsMin, targetRpe, targetRir,
    targetHrZone, intensityPct, velocityLossPct, quickRun, quickCardio, quickDose,
    prescriptionKind, mode, side, bodyweight, trackRepTime, ...meta } = slot
  const native = modesByKind[kind]
  const next = { ...meta, mode: native, prescriptionKind: kind,
    ...(kind === 'strength' ? { quickRun: false } : { quickDose: true }),
    sets: Math.min(50, slot.sets || defaults.sets || 1),
  }
  for (const field of doseFields(kind)) {
    const key = primaryFields[field]
    if (key && slot[key] != null) next[key] = slot[key]
  }
  if (native === 'time') next.sec = sec ?? (min > 0 ? Math.round(min * 60) : defaults.sec ?? 45)
  if (native === 'distance') next.m = m ?? (kind === 'sprint' ? 30 : defaults.m ?? 20)
  if (kind === 'sprint' || native === 'reps') next.reps ??= kind === 'sprint' ? 1 : defaults.reps ?? 10
  if (kind === 'strength') {
    if (targetRir == null && targetRpe != null) next.targetRpe = targetRpe
    if (side) next.side = side
    if (repsMin != null) next.repsMin = Math.min(repsMin, next.reps)
  }
  if (doseFields(kind).includes('load')) {
    next.weight ??= 0
    if (bodyweight ?? defaults.bodyweight) next.bodyweight = true
  }
  if (kind === 'sprint' && trackRepTime) next.trackRepTime = true
  return next
}

export function advancedQuickDose(seed, out) {
  if (!seed.quickDose || out.pyramid?.length || modeOf(out) !== modesByKind[seed.prescriptionKind]) return {}
  const retained = {
    quickDose: true, prescriptionKind: seed.prescriptionKind,
    ...(seed.prescriptionKind === 'sprint' && { reps: seed.reps, trackRepTime: seed.trackRepTime }),
  }
  for (const key of ['targetRpe', 'intensityPct', 'velocityLossPct']) {
    if (seed[key] != null) retained[key] = seed[key]
  }
  if (seed.restSec === 0 && out.restSec == null) retained.restSec = 0
  return retained
}

// Same native fields as the workspace cardio prescription. A zone is planned effort,
// independent of recorded heart-rate samples and their access controls.
export function quickDoseSets(cfg) {
  const mode = modeOf(cfg)
  const dose = mode === 'cardio' ? { min: cfg.min, speed: cfg.speed ?? 0 }
    : mode === 'time' ? { sec: cfg.sec }
      : mode === 'distance' ? { m: cfg.m } : {}
  if (['running', 'sprint'].includes(cfg.prescriptionKind) || mode === 'reps') dose.r = cfg.reps ?? 1
  if (cfg.weight != null && !cfg.quickRun && mode !== 'cardio') dose.w = cfg.weight
  const zone = mode === 'cardio' && HEART_RATE_ZONES.includes(cfg.targetHrZone) ? cfg.targetHrZone : undefined
  const length = Math.max(1, Math.min(50, cfg.sets || 1))
  return Array.from({ length }, () => ({
    ...dose, ...(cfg.pace && { pace: cfg.pace }),
    ...(cfg.targetRpe != null && { targetRpe: cfg.targetRpe }),
    ...(cfg.intensityPct != null && { intensityPct: cfg.intensityPct }),
    ...(cfg.velocityLossPct != null && { velocityLossPct: cfg.velocityLossPct }),
    ...(zone != null && { targetHrZone: zone }),
    ...(cfg.restSec != null && { restSec: cfg.restSec }),
  }))
}
