// Pure primitives shared by athlete history and the server's analytics.
export const LB_KG = 0.45359237;
export const EPLEY_REP_CAP = 12;
export const epleyFormula = (weight, reps) => weight * (1 + reps / 30);

function normalizedPhase(value, fallback) {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (token === 'warmup' || token === 'warm-up' || token === 'warm_up') return 'warmup';
  if (token === 'work') return 'work';
  return fallback === 'warmup' ? 'warmup' : 'work';
}

export function phaseForSet(set, fallback = 'work') {
  const source = set && typeof set === 'object' && !Array.isArray(set) ? set : {};
  if (source.phase != null && source.phase !== '') return normalizedPhase(source.phase, fallback);
  return source.warmup === true ? 'warmup' : normalizedPhase(undefined, fallback);
}

export const isWarmupRow = set => phaseForSet(set) === 'warmup';
