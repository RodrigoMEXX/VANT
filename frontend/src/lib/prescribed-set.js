import { HEART_RATE_ZONES } from './heart-rate-zones.js'
import { fmtNum } from './format.js'
import { t, tn } from './i18n.js'

export function prescribedSetDetails(set) {
  const details = []
  if (set.targetReps != null) details.push(tn('{0} rep', '{0} reps', set.targetReps))
  if (set.targetRir != null) details.push(`RIR ${fmtNum(set.targetRir)}`)
  if (set.targetRpe != null) details.push(`RPE ${fmtNum(set.targetRpe)}`)
  if (HEART_RATE_ZONES.includes(set.targetHrZone)) details.push(t('Target zone {0}', set.targetHrZone))
  if (set.pace) details.push(`${set.pace} min/km`)
  if (set.intensityPct != null) details.push(t('{0}% intensity', fmtNum(set.intensityPct)))
  if (set.velocityLossPct != null) details.push(t('{0}% velocity loss', fmtNum(set.velocityLossPct)))
  if (set.restSec != null) details.push(set.restSec ? t('{0} rest', `${fmtNum(set.restSec)} s`) : t('No rest timer'))
  return details.join(' · ')
}

export function completionSetDetails(target, index, unit) {
  const { r, w, restSec } = target.prescribedSets?.[index] ?? { r: target.reps, w: target.weight, restSec: target.restSec }
  return [prescribedSetDetails({ targetReps: r }), w > 0 && `${fmtNum(w)} ${unit}`,
    prescribedSetDetails({ restSec: restSec > 0 ? restSec : undefined })].filter(Boolean).join(' · ')
}

// The active row keeps the individual interval distance; older sessions can use the plan.
export function intervalDistance(set, target, index) {
  const explicit = target?.prescribedSets?.[index]
  const metres = (explicit ? [set?.m, explicit.m] : [set?.m, target?.m])
    .find(value => typeof value === 'number' && Number.isFinite(value) && value > 0)
  return metres == null ? null : `${fmtNum(metres)} m`
}

export function intervalMeasure(set, target, index) {
  const distance = intervalDistance(set, target, index)
  if (distance || !target?.quickRun || !(set.sec > 0)) return distance
  return `${fmtNum(set.sec)} s`
}
