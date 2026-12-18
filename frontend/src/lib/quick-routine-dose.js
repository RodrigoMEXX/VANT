import { kindOfName } from './cardio-kind.js'
import { HEART_RATE_ZONES } from './heart-rate-zones.js'
import { modeOf } from './history.js'

// Catalog and custom running use the same classifier as cardio goals. The explicit
// format lets an athlete correct the classification without changing the catalog.
export const quickRunOf = (slot, exercise) => slot.quickRun === true ||
  (slot.quickRun == null && !slot.prescriptionKind && kindOfName(exercise?.n, exercise?.eq) === 'run')

export function asQuickRun(slot, mode = slot.mode === 'distance' ? 'distance' : 'time') {
  const { min, speed, m, sec, weight, side, bodyweight, repsMin, targetRir, targetHrZone, quickCardio, ...rest } = slot
  const legacyPace = speed > 0 ? Math.round(3600 / speed) : 0
  const pace = legacyPace > 0 ? `${Math.floor(legacyPace / 60)}:${String(legacyPace % 60).padStart(2, '0')}` : undefined
  return {
    ...rest, quickRun: true, prescriptionKind: 'running', mode, reps: slot.quickRun ? slot.reps : 1,
    ...(mode === 'distance' ? { m: m || 400 } : { sec: sec || (min ? Math.round(min * 60) : 60) }),
    ...(pace && !rest.targetRpe && !rest.pace ? { pace } : {}),
  }
}

export function asQuickCardio(slot, defaults) {
  const { quickRun, quickCardio, m, sec, min, pace, weight, reps, repsMin, side, bodyweight, targetRir, ...rest } = slot
  const duration = min ?? (sec > 0 ? sec / 60 : defaults.min)
  return {
    ...rest, mode: 'cardio', quickCardio: true, prescriptionKind: 'cardio',
    min: duration, speed: slot.speed ?? 0,
  }
}

export function asStandardDose(slot, defaults) {
  if (!slot.quickRun && modeOf(slot) !== 'cardio') return { ...slot, quickRun: false }
  const { prescriptionKind, pace, m, sec, min, speed, mode, sets, reps, targetRpe, quickCardio, targetHrZone, ...rest } = slot
  const standard = { ...rest, ...defaults, quickRun: false, sets }
  if (modeOf(standard) === 'reps') {
    standard.reps = reps ?? defaults.reps
    if (targetRpe != null) standard.targetRpe = targetRpe
  }
  return standard
}

// Same native fields as the workspace cardio prescription. A zone is planned effort,
// independent of recorded heart-rate samples and their access controls.
export function quickDoseSets(cfg) {
  const mode = modeOf(cfg)
  const dose = mode === 'cardio' ? { min: cfg.min, speed: cfg.speed ?? 0 }
    : { ...(mode === 'distance' ? { m: cfg.m } : { sec: cfg.sec }), r: cfg.reps ?? 1 }
  const zone = mode === 'cardio' && HEART_RATE_ZONES.includes(cfg.targetHrZone) ? cfg.targetHrZone : undefined
  const length = Math.max(1, Math.min(50, cfg.sets || 1))
  return Array.from({ length }, () => ({
    ...dose, ...(cfg.pace && { pace: cfg.pace }),
    ...(cfg.targetRpe != null && { targetRpe: cfg.targetRpe }),
    ...(zone != null && { targetHrZone: zone }),
    ...(cfg.restSec != null && { restSec: cfg.restSec }),
  }))
}
