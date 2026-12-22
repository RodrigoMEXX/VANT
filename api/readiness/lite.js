export const CONFIG = Object.freeze({
  initialK: 600, minK: 200, halfLifeHours: 36, sensitivity: 35, windowHours: 336, delta: 10,
});

const HOUR = 3_600_000;
const clamp = value => Math.max(0, Math.min(100, value));

export function sessionLoad(minutes, rpe) {
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(rpe) || rpe < 0 || rpe > 10) return null;
  const load = minutes * rpe;
  return Number.isFinite(load) ? load : null;
}

export function referenceLoad(dailyLoads, previousK = null) {
  const sorted = dailyLoads.filter(value => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (sorted.length < 10) {
    const calibrated = Number.isFinite(previousK) && previousK >= CONFIG.minK;
    return { k: calibrated ? previousK : CONFIG.initialK, provisional: !calibrated, stale: calibrated };
  }
  const percentile = sorted[Math.ceil(0.9 * sorted.length) - 1];
  return { k: Math.max(CONFIG.minK, percentile), provisional: false, stale: false };
}

export function residualFatigue(sessions, cutoffMs, k, { includeCutoff = false } = {}) {
  if (!Number.isFinite(cutoffMs) || !Number.isFinite(k) || k < CONFIG.minK) throw new RangeError('Invalid cutoff or reference');
  return sessions.reduce((total, session) => {
    const hours = (cutoffMs - session.completedAtMs) / HOUR;
    if (!Number.isFinite(hours) || hours < 0 || (!includeCutoff && hours === 0) || hours > CONFIG.windowHours) return total;
    if (!Number.isFinite(session.load) || session.load < 0) return total;
    return total + session.load / k * 2 ** (-hours / CONFIG.halfLifeHours);
  }, 0);
}

// Demand is a load index, not a physiological readiness score. Keep full precision.
export function demandIndex(fatigue) {
  if (!Number.isFinite(fatigue) || fatigue < 0) throw new RangeError('Invalid fatigue');
  return -21 * Math.expm1(-1.435 * fatigue);
}

export function classification(score) {
  if (score === null) return null;
  if (score >= 90) return 'optimal';
  if (score >= 75) return 'favorable';
  return score >= 50 ? 'moderate' : 'low';
}

export function adjustReadiness(base, feedback = null) {
  if (![null, 'better', 'same', 'worse'].includes(feedback)) throw new RangeError('Invalid feedback');
  if (base === null) return null;
  if (!Number.isInteger(base) || base < 0 || base > 100) throw new RangeError('Invalid base score');
  const delta = feedback === 'better' ? CONFIG.delta : feedback === 'worse' ? -CONFIG.delta : 0;
  return clamp(base + delta);
}

export function scoreFromFatigue(fatigue, feedback = null) {
  if (!Number.isFinite(fatigue) || fatigue < 0) throw new RangeError('Invalid fatigue');
  const base = Math.round(clamp(100 - CONFIG.sensitivity * fatigue));
  const score = adjustReadiness(base, feedback);
  return { fatigue, base, score, classification: classification(score) };
}

export function coverageState({ days, hasValidLoadInWindow, hasEstablishedPriorHistory, kCalibrated, allLoadsReported, referenceStale = false }) {
  if (days.length !== 7 || days.some(day => !['active', 'rest', 'unknown'].includes(day))) throw new RangeError('Invalid coverage');
  const resolvedDays = days.filter(day => day !== 'unknown').length;
  if (!hasValidLoadInWindow && !(hasEstablishedPriorHistory && days.every(day => day === 'rest'))) {
    return { status: hasEstablishedPriorHistory ? 'stale' : 'calibrating', confidence: 'none', resolvedDays };
  }
  if (days.slice(-3).every(day => day === 'unknown')) {
    return { status: 'stale', confidence: 'none', resolvedDays };
  }
  const high = resolvedDays >= 6 && kCalibrated && allLoadsReported && !referenceStale;
  return { status: 'estimated', confidence: high ? 'high' : resolvedDays >= 4 ? 'medium' : 'low', resolvedDays };
}
