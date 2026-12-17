import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

export const OCCURRENCE_FIELD = 'trainingOccurrences';
const DAY = 86400000;
export const GRACE_DAYS = 7;
export const list = value => Array.isArray(value) ? value : [];
export const occurrenceHash = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0, 32);
export const occurrenceDate = (date, days) => new Date(Date.parse(date) + DAY * days).toISOString().slice(0, 10);
export const occurrenceZone = zone => {
  if (typeof zone === 'string' && zone.length < 100) {
    try { return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; }
    catch { /* unsupported zone */ }
  }
  return 'UTC';
};
export const zonedOccurrenceDay = (zone, stamp) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(stamp);

export function occurrenceReference(value) {
  const token = typeof value?.id === 'string' && typeof value?.revision === 'string' &&
    /^oc_[\w-]{32}$/.test(value.id) && /^or_[\w-]{32}$/.test(value.revision);
  return token ? { id: value.id, revision: value.revision } : null;
}

export function occurrenceRevision(S, reference, start, now) {
  const ref = occurrenceReference(reference);
  if (!ref || !Number.isFinite(start) || start <= 0 || start > now + 120000) return null;
  const ledger = S?.[OCCURRENCE_FIELD];
  const item = ledger?.items?.[ref.id];
  const revision = item?.revisions?.find(row => row.id === ref.revision);
  if (!revision || start < revision.from || (revision.until && start >= revision.until)) return null;
  if (Math.abs(Date.parse(revision.date) - Date.parse(zonedOccurrenceDay(item.zone, start))) > GRACE_DAYS * DAY) return null;
  const snapshot = ledger.snapshots?.[revision.snapshot];
  return snapshot ? { item, revision, snapshot } : null;
}

export function trackedOccurrenceAt(S, date, routineId) {
  const run = S?.programme;
  const source = S?.programmes?.[run?.id]?.src;
  if (source?.kind !== 'trainer-program') return null;
  const candidates = Object.values(S[OCCURRENCE_FIELD]?.items || {}).filter(item => !item.retired &&
    item.date === date && item.routineId === routineId && item.trainerId === source.trainerId && item.programId === source.programId &&
    (!run.occurrenceRun || run.occurrenceRun === item.run));
  return candidates.length === 1 ? candidates[0] : null;
}

export const workoutKey = row => row?.id ?? `${row?.d}|${row?.start}`;

export function matchesPrescription(entries, exerciseList, allowExtra = false) {
  const remaining = [...list(exerciseList)];
  const logged = list(entries);
  let matched = 0;
  for (const row of logged) {
    const at = remaining.findIndex(exercise => exercise?.id === (row?.prescribedId || row?.id) &&
      [exercise.id, ...list(exercise.approvedAlternatives)].includes(row?.id));
    if (at < 0) {
      if (!allowExtra) return false;
    } else {
      remaining.splice(at, 1);
      matched++;
    }
  }
  return matched > 0;
}

export function occurrenceForWorkout(S, workout, now) {
  const match = occurrenceRevision(S, workout?.occurrence, workout?.start, now);
  if (!match || typeof workout?.id !== 'string' || !workout.id || workout.scheduledDate !== match.revision.date ||
      !Number.isFinite(workout.end) || workout.end < workout.start || workout.end > now + 120000) return null;
  const ids = Array.isArray(workout.routineIds) ? workout.routineIds : [workout.routineId];
  if (ids.length !== 1 || ids[0] !== match.item.routineId ||
      (workout.routineId != null && workout.routineId !== ids[0]) ||
      !matchesPrescription(workout.entries, match.snapshot.routine.ex, workout.supervised !== true)) return null;
  return match;
}

const outcomeOf = workout => JSON.stringify(list(workout.entries).map(e => [e?.id, e?.prescribedId, e?.sets]),
  (key, value) => ['_ts', '_f', '_u'].includes(key) ? undefined : value);
const sameAttempt = (first, second) => first.start === second.start && first.d === second.d &&
  first.scheduledDate === second.scheduledDate && outcomeOf(first) === outcomeOf(second);

/** Server-only sync normalization. Old rows keep exactly their existing classification. */
export function verifyOccurrenceExecutions(cur, next, now = Date.now(), { allowAdditional = false, aliases } = {}) {
  if (!Array.isArray(next.workouts)) return false;
  const ledger = next[OCCURRENCE_FIELD];
  const former = new Map(list(cur?.workouts).filter(Boolean).map(workout => [workoutKey(workout), workout]));
  const seen = new Set();
  const accepted = new Map(former);
  let changed = false;
  const workouts = [];
  for (const incoming of next.workouts) {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      workouts.push(incoming);
      continue;
    }
    const key = workoutKey(incoming);
    const previous = former.get(key);
    if (seen.has(key) && (incoming.occurrence || previous?.occurrence)) { changed = true; continue; }
    seen.add(key);
    const { occurrence, executionKind, ...data } = incoming;
    if (previous) {
      if (previous.occurrence) data.occurrence = previous.occurrence;
      if (previous.executionKind) data.executionKind = previous.executionKind;
      if (previous.occurrence) {
        // The completed log may be corrected, but the occurrence's identity and clock cannot move.
        for (const field of ['d', 'start', 'scheduledDate', 'routineId', 'routineIds']) {
          if (Object.hasOwn(previous, field)) data[field] = previous[field];
          else delete data[field];
        }
      }
    } else {
      const match = occurrenceForWorkout(cur, incoming, now);
      const tracked = match && ledger?.items?.[match.item.id];
      if (tracked && (tracked.workoutId == null || tracked.workoutId === incoming.id)) {
        if (tracked.workoutId !== incoming.id) {
          tracked.workoutId = incoming.id;
          next.edited = { ...next.edited, [OCCURRENCE_FIELD]: Math.max(now, Number(next.edited?.[OCCURRENCE_FIELD] || 0) + 1) };
          changed = true;
        }
        data.occurrence = occurrenceReference(occurrence);
      } else if (tracked) {
        const first = accepted.get(tracked.workoutId);
        if (first && sameAttempt(first, incoming)) {
          aliases?.set(key, tracked.workoutId);
          changed = true;
          continue;
        }
        data.executionKind = 'additional';
      } else if ((allowAdditional || ledger?.version === 1) && executionKind === 'additional' && !occurrence && incoming.supervised !== true) {
        data.executionKind = 'additional';
      }
    }
    if (!isDeepStrictEqual(data, incoming)) changed = true;
    workouts.push(data);
    accepted.set(key, data);
  }
  if (changed) next.workouts = workouts;
  return changed;
}
