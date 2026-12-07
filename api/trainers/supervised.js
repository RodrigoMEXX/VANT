// The member's sync still owns their training log. Assigned content and approved date overrides
// are written by the trainer routes, and may also be downloaded by clients predating supervision.
import { isDeepStrictEqual } from 'node:util';
import { memberISODate } from './ops.js';

const list = v => Array.isArray(v) ? v : [];
const map = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const PLAN = ['routines', 'routineOrder', 'customEx', 'trainerPrograms', 'trainerProgramAssignments', 'programmes', 'programme', 'week', 'dayPlan', 'scheduleMode', 'rotation', 'queue', 'weekStart', 'resetAt'];
const INTERNAL = ['scheduleRequests', 'supervisedSchedule', 'assignedPlanHistory'];
const protectedStamp = (key, keys) => keys.includes(key.split('.')[0]);

export function liveDirectGrant(org, userById, grant) {
  if (!grant || grant.kind !== 'trainer' || grant.status !== 'active') return false;
  const trainer = userById(grant.granteeId);
  if (!trainer || trainer.disabled) return false;
  return grant.gymId ? !!(org.activeGym(grant.gymId) && org.staffOf(grant.gymId, trainer.id, 'trainer')) : !!org.isFreeTrainer(trainer.id);
}

function asUnit(routines, from, to) {
  if ((from === 'lb') === (to === 'lb')) return routines;
  const factor = to === 'lb' ? 2.2046226218 : 1 / 2.2046226218;
  const convert = v => Math.round(v * factor * 10000) / 10000;
  const result = structuredClone(routines);
  for (const r of list(result)) for (const ex of list(r?.ex)) {
    if (!ex) continue;
    for (const key of ['weight', 'inc']) if (Number.isFinite(ex[key])) ex[key] = convert(ex[key]);
    if (Array.isArray(ex.pyramidWeight)) ex.pyramidWeight = ex.pyramidWeight.map(v => Number.isFinite(v) ? convert(v) : v);
    for (const set of list(ex.prescribedSets)) if (Number.isFinite(set?.w)) set.w = convert(set.w);
  }
  return result;
}

function weekNumber(S, date) {
  if (S.programme.startMode === 'exact') return 1 + Math.floor(((Date.parse(date) - Date.parse(S.programme.startedOn)) / 86400000 + (S.programme.startDayOffset || 0)) / 7);
  const start = S.programme.startMode === 'calendar' ? 1 : S.weekStart === 0 ? 0 : 1;
  const monday = iso => {
    const day = new Date(iso + 'T12:00:00Z');
    return +day - ((day.getUTCDay() - start + 7) % 7) * 86400000;
  };
  return 1 + Math.round((monday(date) - monday(S.programme.startedOn)) / 604800000);
}

export const validDate = iso => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
  Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso;

export function assignedDay(S, iso) {
  const run = S?.programme;
  const program = S?.programmes?.[run?.id];
  const start = run?.startsOn || run?.startedOn;
  const weekStart = run?.startMode === 'calendar' ? 1 : S?.weekStart === 0 ? 0 : 1;
  const startDate = validDate(start) ? new Date(`${start}T12:00:00Z`) : null;
  if (startDate) startDate.setUTCDate(startDate.getUTCDate() - ((startDate.getUTCDay() - weekStart + 7) % 7));
  const firstDay = run?.startMode === 'exact' ? start : startDate?.toISOString().slice(0, 10);
  if (!validDate(iso) || !validDate(run?.startedOn) || program?.src?.kind !== 'trainer-program' ||
    !firstDay || iso < firstDay || (run.pausedOn && iso >= run.pausedOn)) return null;
  const number = weekNumber(S, iso), week = program.weeks?.[number - 1];
  if (!week) return null;
  const override = S.supervisedSchedule?.[iso];
  const valid = new Set(list(S.routines).filter(r => r?.origin?.kind === 'trainer-program' &&
    r.origin.trainerId === program.src.trainerId && r.origin.programId === program.src.programId &&
    (r.origin.weekId === week.id || (Array.isArray(override) && override.includes(r.id)))).map(r => r.id));
  const elapsed = Math.round((Date.parse(iso) - Date.parse(run.startedOn)) / 86400000) + (run.startMode === 'exact' ? (run.startDayOffset || 0) : 0);
  const weekday = run.startMode === 'exact' ? (1 + ((elapsed % 7) + 7) % 7) % 7 : new Date(iso).getUTCDay();
  const base = week.days?.[weekday];
  const ids = override ?? base ?? [];
  return { ids: [].concat(ids).filter(id => valid.has(id)), number, program };
}

// Reconcile old clients' native week server-side. A client cannot select the applied week.
function currentPlan(S, now) {
  const iso = memberISODate(S, now), day = assignedDay(S, iso);
  if (!day) return S;
  if (!S.programme.startMode && S.programme.appliedWeek === day.number) return S;
  let days = day.program.weeks[day.number - 1].days || {};
  if (['exact', 'calendar'].includes(S.programme.startMode)) {
    const date = new Date(`${iso}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() - (S.weekStart === 0 ? 0 : 1) + 7) % 7));
    days = {};
    for (let i = 0; i < 7; i++) {
      const when = new Date(+date + i * 86400000);
      const ids = assignedDay(S, when.toISOString().slice(0, 10))?.ids;
      if (ids?.length) days[when.getUTCDay()] = ids;
    }
  }
  if (S.programme.appliedWeek === day.number && isDeepStrictEqual(S.week || {}, days)) return S;
  return { ...S, programme: { ...S.programme, appliedWeek: day.number }, week: days, scheduleMode: 'week', rotation: null, queue: null };
}

export function protectSupervisedState(cur, next, supervised, now = Date.now()) {
  const stored = supervised && cur ? currentPlan(cur, now) : (cur || {});
  const keys = supervised ? [...PLAN, ...INTERNAL] : INTERNAL;
  let changed = false;
  function restore(target, key, value) {
    if (value === undefined && !Object.hasOwn(target, key)) return;
    if (value !== undefined && isDeepStrictEqual(target[key], value)) return;
    if (value === undefined) delete target[key]; else target[key] = structuredClone(value);
    changed = true;
  }
  if (supervised && next.unit !== 'kg' && next.unit !== 'lb' && stored.unit) restore(next, 'unit', stored.unit);
  if (supervised && cur) {
    const keyFor = w => w?.id ?? `${w?.d}|${w?.start}`;
    const old = new Map(list(stored.workouts).map(w => [keyFor(w), w]));
    const kept = new Map();
    for (const w of list(next.workouts)) {
      if (!w || kept.has(keyFor(w))) continue;
      const earlier = old.get(keyFor(w));
      if (earlier) {
        const sameStructure = earlier.d === w.d && earlier.scheduledDate === w.scheduledDate && earlier.routineId === w.routineId &&
          isDeepStrictEqual(earlier.routineIds, w.routineIds) &&
          list(earlier.entries).length === list(w.entries).length &&
          list(earlier.entries).every((e, ix) => e?.id === w.entries[ix]?.id &&
            e?.prescribedId === w.entries[ix]?.prescribedId && list(e?.sets).length === list(w.entries[ix]?.sets).length);
        if (sameStructure) {
          const { assignedPlanCarry: _clientValue, ...workout } = w;
          kept.set(keyFor(w), earlier.assignedPlanCarry ? { ...workout, assignedPlanCarry: true } : workout);
        } else kept.set(keyFor(w), earlier);
        continue;
      }
      const ids = Array.isArray(w.routineIds) ? w.routineIds : [w.routineId];
      const id = ids[0];
      const scheduledDate = w.scheduledDate || w.d;
      const day = assignedDay(stored, scheduledDate);
      const direct = validDate(w.d) && stored.programmes?.[stored.programme?.id]?.src?.kind !== 'trainer-program' &&
        validDate(scheduledDate) && [].concat(stored.dayPlan?.[scheduledDate] ?? stored.week?.[new Date(scheduledDate).getUTCDay()] ?? []).includes(id);
      const currentRoutine = list(stored.routines).find(r => r?.id === id &&
        (day?.ids.includes(id) || (direct && r.origin?.kind === 'trainer')));
      const saved = Number.isFinite(w.start) && list(stored.assignedPlanHistory).find(row => row.id === id && row.until > w.start);
      const previous = saved && saved.date === scheduledDate &&
        Math.abs(Date.parse(scheduledDate) - Date.parse(memberISODate(stored, w.start))) <= 7 * 86400000 ? saved : null;
      const routine = previous || currentRoutine;
      if (!validDate(w.d) || ids.length !== 1 || !routine || (w.routineId != null && w.routineId !== id)) continue;
      const remaining = [...list(routine.ex)];
      const entries = list(w.entries);
      const matches = entries.length > 0 && entries.every(e => {
        const at = remaining.findIndex(ex => ex?.id === (e?.prescribedId || e?.id));
        return at >= 0 && (remaining.splice(at, 1)[0].approvedAlternatives || []).concat(e?.prescribedId || e?.id).includes(e?.id);
      });
      if (matches) {
        const { assignedPlanCarry: _clientValue, ...workout } = w;
        kept.set(keyFor(w), { ...workout, supervised: true, ...(previous && !currentRoutine ? { assignedPlanCarry: true } : {}) });
      }
    }
    for (const [key, w] of old) if (!kept.has(key)) kept.set(key, w);
    if (next.workouts !== undefined || kept.size) restore(next, 'workouts', [...kept.values()]);
    if (next.deleted?.workouts) restore(next.deleted, 'workouts', stored.deleted?.workouts);
    if (next.resetIds?.workouts) restore(next.resetIds, 'workouts', stored.resetIds?.workouts);
  }
  for (const key of keys) {
    const value = key === 'routines' && supervised ? asUnit(stored.routines, stored.unit, next.unit ?? stored.unit) : stored[key];
    restore(next, key, value);
  }
  // A stale tombstone, Undo or per-key stamp must not erase server-owned fields on the next device.
  for (const field of ['edited', 'deleted', 'undone', 'resetIds']) {
    const before = map(stored[field]), after = map(next[field]);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!protectedStamp(key, keys)) continue;
      if (!next[field] || next[field] !== after) next[field] = after;
      restore(after, key, before[key]);
    }
  }
  return changed;
}
