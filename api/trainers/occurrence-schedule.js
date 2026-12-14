import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { MAX_PROGRAM_WEEKS } from './program-schema.js';
import { assignedDay, validDate } from './supervised.js';
import { OCCURRENCE_FIELD, list, occurrenceDate, occurrenceHash, occurrenceZone, zonedOccurrenceDay } from './occurrence-log.js';

const runOf = S => {
  const run = S?.programme;
  const program = S?.programmes?.[run?.id];
  const start = run?.startsOn || run?.startedOn;
  if (program?.src?.kind !== 'trainer-program' || !validDate(start) || !validDate(run.startedOn)) return null;
  return { run, program, start, key: run.occurrenceRun || 'legacy-' + occurrenceHash([run.id, start, run.startedOn]) };
};

const timelineModel = S => [S?.programme, S?.programmes?.[S?.programme?.id], S?.routines, S?.supervisedSchedule];
const keyAt = (date, routineId) => JSON.stringify([date, routineId]);

function snapshotFor(S, day, routine) {
  const version = routine.origin.version ?? day.program.src.version;
  const snapshot = { version, program: day.program.name, week: day.number,
    unit: ['kg', 'lb'].includes(S.unit) ? S.unit : null,
    routine: { id: routine.id, name: routine.name, ex: routine.ex,
      ...Object.fromEntries(['slot','localTime','totalSeconds','totalMeters']
        .filter(field => routine.origin[field] != null).map(field => [field, routine.origin[field]])) } };
  return { key: 'ps_' + occurrenceHash(snapshot), snapshot };
}

/** Trusted server writes only. Rollout starts prospectively; absent records stay absent. */
export function reconcileOccurrenceSchedule(previous, S, now, { enrol = false } = {}) {
  const prior = runOf(previous);
  const active = runOf(S);
  const existing = S[OCCURRENCE_FIELD];
  if (!active && !existing) return false;
  if (!enrol && existing && isDeepStrictEqual(timelineModel(previous), timelineModel(S))) return false;
  if (enrol && existing) return false;
  const ledger = existing || { version: 1, namespace: randomBytes(20).toString('base64url'), trackedFrom: {}, items: {}, snapshots: {} };
  const zone = occurrenceZone(S.reminder?.tz);
  const today = zonedOccurrenceDay(zone, now);
  const indexed = new Map(Object.values(ledger.items).filter(item => !item.retired && item.run === active?.key)
    .map(item => [keyAt(item.date, item.routineId), item]));
  const seen = new Set();
  if (active) {
    const trainerId = active.program.src.trainerId;
    const floor = !active.run.occurrenceRun && !ledger.trackedFrom[trainerId] ? occurrenceDate(today, 1) : today;
    const first = active.start > floor ? active.start : floor;
    const finish = occurrenceDate(active.start, MAX_PROGRAM_WEEKS * 7 + 6);
    const routines = new Map(list(S.routines).filter(r => r?.origin?.trainerId === trainerId).map(r => [r.id, r]));
    if (first <= finish) ledger.trackedFrom[trainerId] ||= floor;
    for (let date = first; date <= finish; date = occurrenceDate(date, 1)) {
      const day = assignedDay(S, date);
      for (const routineId of new Set(day?.ids || [])) {
        const routine = routines.get(routineId);
        if (!routine || !Array.isArray(routine.ex) || !routine.ex.length) continue;
        const { key, snapshot } = snapshotFor(S, day, routine);
        let item = indexed.get(keyAt(date, routineId));
        if (!item) {
          const id = 'oc_' + occurrenceHash([ledger.namespace, active.key, date, routineId]);
          const retired = ledger.items[id];
          // Restoring an old plan creates a fresh interval if the earlier occurrence was retired.
          const fresh = retired ? 'oc_' + occurrenceHash([id, now]) : id;
          item = { id: fresh, run: active.key, trainerId, programId: day.program.src.programId,
            routineId, originalDate: date, date, zone, revisions: [] };
          ledger.items[fresh] = item;
        }
        seen.add(item.id);
        if (item.workoutId) continue;
        const latest = item.revisions.at(-1);
        if (latest?.snapshot === key && latest.date === date && latest.sourceStamp === (routine._ts ?? null)) continue;
        if (latest) latest.until = now;
        ledger.snapshots[key] ||= structuredClone(snapshot);
        const revision = { id: 'or_' + occurrenceHash([item.id, key, date, now, item.revisions.length]),
          snapshot: key, date, from: now, sourceStamp: routine._ts ?? null };
        item.revisions.push(revision);
      }
    }
  }
  for (const item of Object.values(ledger.items)) {
    if (item.date < today || seen.has(item.id) || item.workoutId || item.retired) continue;
    if (item.run !== active?.key || (prior && item.run === prior.key)) {
      item.retired = true;
      const last = item.revisions.at(-1);
      if (last && !last.until) last.until = now;
    }
  }
  if (Object.keys(ledger.items).length || Object.keys(ledger.trackedFrom).length) {
    S[OCCURRENCE_FIELD] = ledger;
    S.edited = { ...S.edited, [OCCURRENCE_FIELD]: Math.max(now, Number(S.edited?.[OCCURRENCE_FIELD] || 0) + 1) };
    return true;
  }
  return false;
}

export function moveOccurrence(S, routineId, from, to) {
  if (from === to) return;
  const run = runOf(S);
  const item = Object.values(S[OCCURRENCE_FIELD]?.items || {}).find(row =>
    !row.retired && !row.workoutId && row.run === run?.key && row.routineId === routineId && row.date === from);
  if (!item) return;
  item.date = to;
  delete item.decision;
}
