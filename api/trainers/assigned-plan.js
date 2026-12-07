import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { applyOps, memberISODate, OpError } from './ops.js';
import { assignedDay, validDate } from './supervised.js';

const fail = (status, code, message) => { throw new OpError(status, code, message); };
const idsOf = workout => Array.isArray(workout?.routineIds) ? workout.routineIds : [workout?.routineId];
const cleanName = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';

export function readAssignedPlan(S, trainerId, now) {
  const programme = S?.programme;
  const program = S?.programmes?.[programme?.id];
  if (program?.src?.kind !== 'trainer-program' || program.src.trainerId !== trainerId) return null;
  if (!Array.isArray(program.weeks)) return null;
  const ids = new Set(program.weeks.flatMap(week => Object.values(week?.days || {}).flat()));
  const routines = (S.routines || []).filter(routine => ids.has(routine.id) &&
    routine.origin?.kind === 'trainer-program' && routine.origin.trainerId === trainerId &&
    routine.origin.programId === program.src.programId);
  const customIds = new Set(routines.flatMap(r => r.ex.flatMap(ex => [ex.id, ...(ex.approvedAlternatives || [])])));
  const customEx = (S.customEx || []).filter(ex => customIds.has(ex.id)).map(({ id, n, name, bp, eq }) => ({ id, n, name, bp, eq }));
  const workouts = (S.workouts || []).flatMap(w => {
    const routineIds = idsOf(w).filter(id => ids.has(id));
    return routineIds.length ? [{ d: w.scheduledDate || w.d, routineIds, assignedPlanCarry: w.assignedPlanCarry }] : [];
  });
  const plan = { programme, programmes: { [program.id]: program }, routines, customEx,
    supervisedSchedule: S.supervisedSchedule, unit: S.unit, weekStart: S.weekStart };
  const token = createHash('sha256').update(JSON.stringify(plan)).digest('base64url');
  return { plan: { ...plan, workouts }, token, today: memberISODate(S, now) };
}

function editedExercises(routine, edits, customEx) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 100 || edits.length < routine.ex.length)
    fail(400, 'bad-exercises', 'Keep the existing exercise rows and add up to 100 total.');
  return edits.map((edit, index) => {
    const original = routine.ex[index];
    if (!edit || (original ? edit.index !== index : edit.index !== undefined))
      fail(400, 'bad-exercises', 'The exercise rows are out of order.');
    const id = edit.id;
    if (!original || original.id !== id) {
      if (!(typeof id === 'string' && /^\d{1,12}$/.test(id)) && !customEx.some(ex => ex.id === id))
        fail(400, 'bad-exercises', 'Choose a valid exercise.');
    }
    const ex = original ? { ...original, id } : { id, mode: 'reps', sets: 3, reps: 10 };
    if (original && original.id !== id) delete ex.approvedAlternatives;
    for (const [field, max] of [['sets', 30], ['reps', 1000]]) {
      if (edit[field] === undefined) continue;
      if (ex.prescribedSets?.length || (ex.mode && ex.mode !== 'reps') ||
        !Number.isInteger(edit[field]) || edit[field] < 1 || edit[field] > max)
        fail(400, 'bad-exercises', 'Invalid series or repetitions.');
      ex[field] = edit[field];
    }
    return ex;
  });
}

export function editAssignedPlan(S, trainer, { token, changes } = {}, stamp, live = false) {
  const current = readAssignedPlan(S, trainer.id, stamp);
  if (!current || token !== current.token) fail(409, 'stale-plan', 'Reload the plan before publishing.');
  if (!Array.isArray(changes) || !changes.length || changes.length > 30)
    fail(400, 'bad-changes', 'Choose between 1 and 30 sessions.');
  if (live) fail(409, 'active-session', 'The athlete is training. Wait until the workout finishes.');

  const dates = new Map(), seen = new Set(), edits = [];
  const scheduleFor = date => {
    const day = assignedDay(S, date);
    if (!day) fail(409, 'invalid-plan-date', 'Choose a date within the assigned programme.');
    if (!dates.has(date)) dates.set(date, [...day.ids]);
    return dates.get(date);
  };
  for (const change of changes) {
    const { id, date, target = date, position = 'last' } = change || {};
    if (!validDate(date) || !validDate(target) || !['first', 'last'].includes(position) || seen.has(id))
      fail(400, 'bad-changes', 'Choose a valid session, date and position.');
    seen.add(id);
    const routine = current.plan.routines.find(r => r.id === id);
    if (!routine || !scheduleFor(date).includes(id)) fail(409, 'stale-plan', 'This session is no longer on that date.');
    if ((S.workouts || []).some(w => idsOf(w).includes(id) &&
      ((w.scheduledDate || w.d) === date || (S.supervisedSchedule?.[date]?.includes(id) && w.assignedPlanCarry))))
      fail(409, 'completed-session', 'This session was already completed.');
    if (idsOf(S.active).includes(id)) fail(409, 'active-session', 'This session is in progress.');
    const name = change.name === undefined ? routine.name : cleanName(change.name);
    if (!name || (change.name !== undefined && name.length > 80)) fail(400, 'bad-name', 'Enter a session name of up to 80 characters.');
    const ex = change.exercises === undefined ? routine.ex : editedExercises(routine, change.exercises, current.plan.customEx);
    if (date !== target) {
      if (target < current.today) fail(409, 'target-past', 'Choose today or a future date.');
      scheduleFor(target);
      dates.set(date, dates.get(date).filter(rid => rid !== id));
    }
    edits.push({ id, date, target, position, name, ex, routine });
  }

  for (const { id, date, target, position } of edits) if (target !== date) {
    const ids = dates.get(target);
    if (ids.includes(id)) fail(409, 'stale-plan', 'This session is already on the destination date.');
    if (position === 'first') ids.unshift(id);
    else ids.push(id);
  }
  const routineOps = edits.flatMap(({ id, routine, name, ex }) =>
    name !== routine.name || !isDeepStrictEqual(ex, routine.ex) ? [{ op: 'routine.put', id, routine: { name, ex } }] : []);
  const previous = edits.filter(({ routine, ex, date, target }) => date !== target || !isDeepStrictEqual(routine.ex, ex))
    .map(({ id, date, routine }) => ({
      id, date, until: stamp, ex: routine.ex.map(({ id, approvedAlternatives }) => ({ id, approvedAlternatives })),
    }));
  if (previous.length) S.assignedPlanHistory = [...(S.assignedPlanHistory || []), ...previous];
  if (routineOps.length) applyOps(S, routineOps, { by: trainer, t: stamp });
  for (const [date, ids] of dates) {
    if (isDeepStrictEqual(assignedDay(S, date).ids, ids)) continue;
    S.supervisedSchedule = { ...S.supervisedSchedule, [date]: ids };
    S.dayPlan = { ...S.dayPlan };
    if (ids.length <= 1) S.dayPlan[date] = ids[0] || 'rest';
    else delete S.dayPlan[date];
    S.edited = { ...S.edited, supervisedSchedule: stamp, ['dayPlan.' + date]: stamp };
  }
  return readAssignedPlan(S, trainer.id, stamp);
}
