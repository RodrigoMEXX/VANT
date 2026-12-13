// Pure primitives shared by athlete history and the server's analytics.
export const LB_KG = 0.45359237;
export const isLoadUnit = unit => unit === 'kg' || unit === 'lb';
export const isLoadValue = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const convertLoad = (value, from, to) => !isLoadUnit(from) || !isLoadUnit(to) ? null :
  from === to ? value : to === 'kg' ? value * LB_KG : value / LB_KG;

export function originalLoad(row, storedUnit) {
  const input = row?.loadInput;
  if (!isLoadValue(row?.w) || !isLoadValue(input?.value) || !isLoadUnit(input?.unit)) return null;
  if (isLoadUnit(storedUnit) && Math.abs(convertLoad(input.value, input.unit, storedUnit) - row.w) > 0.000051) return null;
  return input;
}

export function recordedLoadKg(row, storedUnit) {
  const input = originalLoad(row, storedUnit);
  return input ? convertLoad(input.value, input.unit, 'kg')
    : !row?.loadUnitUnknown && isLoadValue(row?.w) ? convertLoad(row.w, storedUnit, 'kg') : null;
}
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
