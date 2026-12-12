/* Mirror of api/trainers/session-rpe.js. Tested against the server rules. */
export function sessionRpeOf(raw) {
  if (!raw || raw.source !== 'athlete' || !Number.isInteger(raw.value) || raw.value < 0 || raw.value > 10 ||
      !Number.isSafeInteger(raw.recordedAt) || raw.recordedAt <= 0 || raw.recordedAt > 8640000000000000 ||
      !Number.isSafeInteger(raw.revision) || raw.revision < raw.recordedAt || raw.revision > 8640000000000000) return null;
  return { value: raw.value, recordedAt: raw.recordedAt, revision: raw.revision, source: 'athlete' };
}

export function latestSessionRpe(a, b) {
  const x = sessionRpeOf(a), y = sessionRpeOf(b);
  if (!x || !y) return x || y;
  if (x.revision !== y.revision) return x.revision > y.revision ? x : y;
  if (x.recordedAt !== y.recordedAt) return x.recordedAt > y.recordedAt ? x : y;
  return x.value >= y.value ? x : y;
}

export function reportSessionRpe(workout, value, now = Date.now()) {
  const previous = sessionRpeOf(workout.sessionRpe);
  const rating = sessionRpeOf({ value, recordedAt: now, revision: Math.max(now, (previous?.revision ?? 0) + 1), source: 'athlete' });
  if (!rating || rating.value === previous?.value) return false;
  workout.sessionRpe = rating;
  return true;
}
