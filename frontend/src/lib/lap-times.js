// An explicit recorded sequence in seconds. Do not coerce or drop individual rows:
// a missing/invalid intermediate lap would change its identity and distort comparisons.
export function recordedLaps(value) {
  if (!Array.isArray(value) || !value.length || value.length > 500) return []
  const times = Array.from(value)
  return times.every(seconds => typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 1 && seconds <= 86400)
    ? times : []
}

