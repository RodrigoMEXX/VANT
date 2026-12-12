// The browser mirror is frontend/src/lib/session-rpe.js. Keep conflict ordering identical.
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

const workoutKey = row => row.id ?? `${row.d}|${row.start}`;
const list = value => Array.isArray(value) ? value : [];
const MAX_CLOCK_AHEAD = 24 * 60 * 60 * 1000;

// Merge the evaluation independently of the whole workout. Omission by an old client is
// intentionally non-destructive. Resolve only rows in the incoming document, respecting deletes.
export function reconcileSessionRpe(current, next, now, athleteWrite) {
  const before = new Map(list(current?.workouts).filter(Boolean).map(row => [workoutKey(row), row.sessionRpe]));
  let changed = false;
  for (const row of list(next.workouts)) {
    if (!row || typeof row !== 'object') continue;
    const submitted = athleteWrite ? sessionRpeOf(row.sessionRpe) : null;
    const accepted = submitted && submitted.revision <= now + MAX_CLOCK_AHEAD ? submitted : null;
    const rating = latestSessionRpe(accepted, before.get(workoutKey(row)));
    if (rating) {
      if (JSON.stringify(row.sessionRpe) === JSON.stringify(rating)) continue;
      row.sessionRpe = rating;
      changed = true;
    } else if (Object.hasOwn(row, 'sessionRpe')) {
      delete row.sessionRpe;
      changed = true;
    }
  }
  return changed;
}
