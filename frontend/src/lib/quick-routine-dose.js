import { kindOfName } from './cardio-kind.js'
import { modeOf } from './history.js'

// Catalog and custom running use the same classifier as cardio goals. The explicit
// format lets an athlete correct the classification without changing the catalog.
export const quickRunOf = (slot, exercise) => slot.quickRun === true ||
  (slot.quickRun == null && !slot.prescriptionKind && kindOfName(exercise?.n, exercise?.eq) === 'run')

export function asQuickRun(slot, mode = slot.mode === 'distance' ? 'distance' : 'time') {
  const { min, speed, m, sec, weight, side, bodyweight, repsMin, targetRir, ...rest } = slot
  const legacyPace = speed > 0 ? Math.round(3600 / speed) : 0
  const pace = legacyPace > 0 ? `${Math.floor(legacyPace / 60)}:${String(legacyPace % 60).padStart(2, '0')}` : undefined
  return {
    ...rest, quickRun: true, prescriptionKind: 'running', mode, reps: slot.quickRun ? slot.reps : 1,
    ...(mode === 'distance' ? { m: m || 400 } : { sec: sec || (min ? Math.round(min * 60) : 60) }),
    ...(pace && !rest.targetRpe && !rest.pace ? { pace } : {}),
  }
}

export function asStandardDose(slot, defaults) {
  if (!slot.quickRun) return { ...slot, quickRun: false }
  const { prescriptionKind, pace, m, sec, mode, sets, reps, targetRpe, ...rest } = slot
  const standard = { ...rest, ...defaults, quickRun: false, sets }
  if (modeOf(standard) === 'reps') {
    standard.reps = reps
    if (targetRpe != null) standard.targetRpe = targetRpe
  }
  return standard
}

export function quickRunSets(cfg) {
  const mode = modeOf(cfg)
  const dose = mode === 'distance' ? { m: cfg.m } : { sec: cfg.sec }
  const length = Math.max(1, Math.min(50, cfg.sets || 1))
  return Array.from({ length }, () => ({
    ...dose, r: cfg.reps ?? 1, ...(cfg.pace && { pace: cfg.pace }),
    ...(cfg.targetRpe != null && { targetRpe: cfg.targetRpe }),
  }))
}
