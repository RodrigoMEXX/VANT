import { occurrenceDate, occurrenceRevision, trackedOccurrenceAt } from './occurrence-log.js';
import { prepareOccurrenceMoves } from './occurrence-schedule.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { applyOps, memberISODate, OpError, programRoutineForMember } from './ops.js';
import { assignedDay, validDate } from './supervised.js';
import { cleanProgramExercise, MAX_WEEK_SESSIONS } from './program-schema.js';
import { compileTrainerRowExercise } from './program-compile.js';

const fail = (status, code, message) => { throw new OpError(status, code, message); };
const idsOf = workout => Array.isArray(workout?.routineIds) ? workout.routineIds : [workout?.routineId];
const cleanName = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';

export function readAssignedPlan(S, trainerId, now) {
  const programme = S?.programme;
  const program = S?.programmes?.[programme?.id];
  if (program?.src?.kind !== 'trainer-program' || program.src.trainerId !== trainerId) return null;
  if (!Array.isArray(program.weeks)) return null;
  const ids = new Set(program.weeks.flatMap(week => Object.values(week?.days || {}).flat()));
  for (const dayIds of Object.values(S.supervisedSchedule || {})) if (Array.isArray(dayIds)) for (const id of dayIds) ids.add(id);
  const routines = (S.routines || []).filter(routine => ids.has(routine.id) &&
    routine.origin?.kind === 'trainer-program' && routine.origin.trainerId === trainerId &&
    routine.origin.programId === program.src.programId);
  const completedPrescriptions = {};
  const workoutById = new Map((S.workouts || []).map(workout => [workout.id, workout]));
  const customIds = new Set(routines.flatMap(r => r.ex.flatMap(ex => [ex.id, ...(ex.approvedAlternatives || [])])));
  const workouts = (S.workouts || []).flatMap(w => {
    const routineIds = idsOf(w).filter(id => ids.has(id));
    return routineIds.length ? [{ d: w.scheduledDate || w.d, routineIds, assignedPlanCarry: w.assignedPlanCarry }] : [];
  });
  const sessions = Object.values(S.trainingOccurrences?.items || {}).filter(item => !item.retired &&
    item.trainerId === trainerId && item.programId === program.src.programId &&
    (!programme.occurrenceRun || programme.occurrenceRun === item.run))
    .map(({ id, run, trainerId, programId, date, workoutId, routineId }) => {
      const workout = workoutById.get(workoutId);
      const accepted = occurrenceRevision(S, workout?.occurrence, workout?.start, now);
      if (accepted?.item.id === id) {
        const snapshot = accepted.snapshot;
        completedPrescriptions[JSON.stringify([date, routineId])] = { routine: snapshot.routine, unit: snapshot.unit };
        for (const ex of snapshot.routine.ex) {
          customIds.add(ex.id);
          for (const alternative of ex.approvedAlternatives || []) customIds.add(alternative);
        }
      }
      return { id, run, trainerId, programId, date, workoutId, routineId };
    });
  const customEx = (S.customEx || []).filter(ex => customIds.has(ex.id)).map(({ id, n, name, bp, eq }) => ({ id, n, name, bp, eq }));
  const plan = { programme, programmes: { [program.id]: program }, routines, customEx,
    supervisedSchedule: S.supervisedSchedule, unit: S.unit, weekStart: S.weekStart,
    ...(sessions.length ? { trainingOccurrences: { items: Object.fromEntries(sessions.map(item => [item.id, item])) } } : {}) };
  const token = createHash('sha256').update(JSON.stringify(plan)).digest('base64url');
  return { plan: { ...plan, workouts, completedPrescriptions }, token, today: memberISODate(S, now) };
}

function editedExerciseRows(routine, rows) {
  if (!Array.isArray(rows) || rows.length > 100) fail(400, 'bad-exercises', 'Use at most 100 exercise rows.');
  let cleaned;
  try {
    cleaned = rows.map((row, index) => cleanProgramExercise(row.exerciseId || row.name ? row : {
      id: `${routine.id}-ex-${index + 1}`,
      exerciseId: row.id,
      name: '',
      kind: 'strength',
      sets: 3,
      reps: 10,
      ...(row.sets != null ? { sets: row.sets } : {}),
      ...(row.reps != null ? { reps: row.reps } : {}),
    }));
  }
  catch { fail(400, 'bad-exercises', 'Review the exercise rows.'); }
  if (new Set(cleaned.map(row => row.id)).size !== cleaned.length) fail(400, 'bad-exercises', 'Exercise rows must have unique ids.');
  const built = cleaned.map(row => {
    const built = compileTrainerRowExercise(row, {
      programId: routine.origin.programId,
      weekId: routine.origin.weekId,
      sessionId: routine.origin.sessionId,
      preserveCustomId: true,
    });
    return { ...built, ex: { ...built.ex, assignedRowId: row.id } };
  });
  const circuits = new Map();
  cleaned.forEach((row, index) => {
    if (!row.group || row.groupKind !== 'circuit') return;
    if (!circuits.has(row.group)) circuits.set(row.group, []);
    circuits.get(row.group).push({ row, ex: built[index].ex });
  });
  for (const stations of circuits.values()) {
    const explicitRounds = stations.find(({ row }) => row.circuitRounds != null)?.row.circuitRounds;
    const rest = stations.find(({ row }) => row.circuitRestSec != null)?.row.circuitRestSec;
    const rounds = explicitRounds ?? Math.max(...stations.map(({ ex }) => ex.prescribedSets?.length || ex.sets || 1));
    const format = stations.find(({ row }) => row.circuitFormat)?.row.circuitFormat;
    const emomRow = stations.find(({ row }) => row.circuitFormat === 'emom' && row.circuitEverySec != null && row.circuitIntervalCount != null)?.row;
    const name = stations.find(({ row }) => row.circuitName)?.row.circuitName || 'Circuito';
    for (const [index, { ex }] of stations.entries()) {
      ex.sgName = name;
      if (format) ex.circuitFormat = format;
      ex.sgCircuit = emomRow
        ? { mode: 'emom', every: emomRow.circuitEverySec, count: emomRow.circuitIntervalCount }
        : { mode: 'circuit', rounds, gap: 0, stationDoses: true };
      if (emomRow) {
        const visits = Math.max(1, Math.ceil((emomRow.circuitIntervalCount - index) / stations.length));
        ex.sets = visits;
        ex.prescribedSets = Array.from({ length: visits }, (_, i) => ({
          ...ex.prescribedSets?.[Math.min(i, (ex.prescribedSets?.length || 1) - 1)],
          restSec: 0,
        }));
        ex.restSec = 0;
      } else if (explicitRounds != null || rest != null) {
        ex.sets = rounds;
        ex.prescribedSets = Array.from({ length: rounds }, (_, round) => ({
          ...ex.prescribedSets?.[Math.min(round, (ex.prescribedSets?.length || 1) - 1)],
          restSec: index === stations.length - 1 && round < rounds - 1 ? rest ?? 0 : 0,
        }));
        ex.restSec = 0;
      }
    }
  }
  return built;
}

const completedAt = (S, date, id) => {
  const tracked = trackedOccurrenceAt(S, date, id);
  return tracked ? !!tracked.workoutId : (S.workouts || []).some(w => idsOf(w).includes(id) &&
    ((w.scheduledDate || w.d) === date || (S.supervisedSchedule?.[date]?.includes(id) && w.assignedPlanCarry)));
};
function writeScheduleDates(S, dates, stamp) {
  for (const [date, ids] of dates) {
    if (isDeepStrictEqual(assignedDay(S, date).ids, ids)) continue;
    S.supervisedSchedule = { ...S.supervisedSchedule, [date]: ids };
    S.dayPlan = { ...S.dayPlan };
    if (ids.length <= 1) S.dayPlan[date] = ids[0] || 'rest';
    else delete S.dayPlan[date];
    S.edited = { ...S.edited, supervisedSchedule: stamp, ['dayPlan.' + date]: stamp };
  }
}

function reorderAssignedPlan(S, trainer, current, { weekStart, originalKeys, orderedKeys, days }, stamp) {
  const { programme } = current.plan;
  const startsOn = programme.startsOn || programme.startedOn;
  if (!validDate(weekStart) || programme.pausedOn)
    fail(409, 'invalid-plan-date', 'Choose an active week in the assigned programme.');
  const calendarStart = programme.startMode === 'calendar' ? 1 : S.weekStart === 0 ? 0 : 1;
  const exactAnchor = occurrenceDate(programme.startedOn, -(programme.startDayOffset || 0));
  const aligned = programme.startMode === 'exact' ?
    (Date.parse(weekStart) - Date.parse(exactAnchor)) % 604800000 === 0 :
    new Date(weekStart).getUTCDay() === calendarStart;
  if (!aligned) fail(409, 'invalid-plan-date', 'Choose a complete programme week.');
  const slots = [], dates = new Map(), allIds = [];
  for (let i = 0; i < 7; i++) {
    const date = occurrenceDate(weekStart, i), day = assignedDay(S, date);
    if (!day) continue;
    dates.set(date, [...day.ids]);
    allIds.push(...day.ids);
    day.ids.forEach((id, index) => {
      if (date < current.today || date < startsOn || completedAt(S, date, id) || idsOf(S.active).includes(id)) return;
      slots.push({ date, id, index, key: JSON.stringify([date, id]) });
    });
  }
  const keys = slots.map(slot => slot.key);
  if (allIds.length > MAX_WEEK_SESSIONS || new Set(allIds).size !== allIds.length ||
      keys.length < (days === undefined ? 2 : 1) || !isDeepStrictEqual(originalKeys, keys) ||
      !Array.isArray(orderedKeys) || orderedKeys.length !== keys.length ||
      new Set(orderedKeys).size !== keys.length || !orderedKeys.every(key => keys.includes(key)))
    fail(409, 'stale-plan', 'Reload the plan or choose a valid order of pending sessions.');
  const byKey = new Map(slots.map(slot => [slot.key, slot]));
  const byId = new Map(slots.map(slot => [slot.id, slot]));
  const moves = [], reorderedDates = new Set();
  if (days === undefined) {
    if (isDeepStrictEqual(keys, orderedKeys)) return current;
    orderedKeys.forEach((key, index) => {
      const source = byKey.get(key), destination = slots[index];
      dates.get(destination.date)[destination.index] = source.id;
      if (source.date !== destination.date) moves.push({ id: source.id, date: source.date, target: destination.date });
      if (source.key !== destination.key) reorderedDates.add(destination.date);
    });
  } else {
    // New clients submit the final snapshot of this week, not intermediate gestures.
    // The original token and eligible keys are still the concurrency boundary.
    const reject = () => fail(409, 'stale-plan', 'Reload the plan or choose valid pending session dates.');
    if (!days || typeof days !== 'object' || Array.isArray(days) || Object.keys(days).length !== dates.size ||
        !Object.keys(days).every(date => dates.has(date))) reject();
    const finalKeys = [], finalIds = [];
    const segments = ids => {
      const locks = [], counts = [0];
      for (const id of ids) {
        if (byId.has(id)) counts[counts.length - 1]++;
        else { locks.push(id); counts.push(0); }
      }
      return { locks, counts };
    };
    for (const [date, before] of dates) {
      const after = days[date];
      if (!Array.isArray(after) || after.length > Math.max(1,before.length) ||
          after.some(id => typeof id !== 'string' || !allIds.includes(id))) reject();
      if ((date < current.today || date < startsOn) && !isDeepStrictEqual(before,after)) reject();
      // Only pending slots may be removed or permuted. No extra slots are
      // introduced on occupied days; a genuinely free day receives one.
      const old = segments(before), next = segments(after);
      if (!isDeepStrictEqual(old.locks,next.locks) ||
          (before.length && next.counts.some((n,i) => n > old.counts[i]))) reject();
      if (!isDeepStrictEqual(before,after)) reorderedDates.add(date);
      for (const id of after) {
        finalIds.push(id);
        const source = byId.get(id);
        if (!source) continue;
        finalKeys.push(source.key);
        if (source.date !== date) moves.push({id,date:source.date,target:date});
      }
    }
    if (finalIds.length !== allIds.length || new Set(finalIds).size !== allIds.length ||
        !isDeepStrictEqual(finalKeys,orderedKeys)) reject();
    if (!reorderedDates.size) return current;
    for (const date of dates.keys()) dates.set(date,[...days[date]]);
  }
  const moveTracked = prepareOccurrenceMoves(S, moves, reorderedDates);
  if (!moveTracked) fail(409, 'stale-plan', 'Reload the plan before moving tracked sessions.');
  const routineById = new Map(current.plan.routines.map(routine => [routine.id, routine]));
  const previous = moves.map(({ id, date }) => ({ id, date, until: stamp,
    ex: routineById.get(id).ex.map(({ id, approvedAlternatives }) => ({ id, approvedAlternatives })),
  }));
  if (previous.length) S.assignedPlanHistory = [...(S.assignedPlanHistory || []), ...previous];
  writeScheduleDates(S, dates, stamp);
  moveTracked();
  return readAssignedPlan(S, trainer.id, stamp);
}

export function editAssignedPlan(S, trainer, { token, changes, reorder } = {}, stamp, live = false) {
  const current = readAssignedPlan(S, trainer.id, stamp);
  if (!current || token !== current.token) fail(409, 'stale-plan', 'Reload the plan before publishing.');
  if (reorder !== undefined) {
    if (!reorder || typeof reorder !== 'object' || Array.isArray(reorder) || changes !== undefined)
      fail(400, 'bad-changes', 'Choose an order or individual edits, not both.');
    if (live) fail(409, 'active-session', 'The athlete is training. Wait until the workout finishes.');
    return reorderAssignedPlan(S, trainer, current, reorder, stamp);
  }
  if (!Array.isArray(changes) || !changes.length || changes.length > 30)
    fail(400, 'bad-changes', 'Choose between 1 and 30 sessions.');
  if (live) fail(409, 'active-session', 'The athlete is training. Wait until the workout finishes.');

  const dates = new Map(), seen = new Set(), edits = [], customExercises = new Map();
  const removed = [];
  const scheduleFor = date => {
    const day = assignedDay(S, date);
    if (!day) fail(409, 'invalid-plan-date', 'Choose a date within the assigned programme.');
    if (!dates.has(date)) dates.set(date, [...day.ids]);
    return dates.get(date);
  };
  for (const change of changes) {
    const { id, date, target = date, position = 'last' } = change || {};
    const { add, remove, restart } = change || {};
    if ([add, remove, restart].filter(Boolean).length > 1 ||
        !validDate(date) || !validDate(target) || !['first', 'last'].includes(position) || seen.has(id))
      fail(400, 'bad-changes', 'Choose a valid session, date and position.');
    seen.add(id);
    let routine;
    if (add === true) {
      if (target < current.today) fail(409, 'target-past', 'Choose today or a future date.');
      scheduleFor(target);
      const { program, number } = assignedDay(S, target);
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !change.exercises?.length)
        fail(400, 'bad-exercises', 'Add at least one exercise to the new session.');
      routine = { id, ex: [], origin: { ...program.src, weekId: program.weeks[number - 1].id, sessionId: id } };
    } else {
      routine = current.plan.routines.find(r => r.id === id);
      if (!routine || !scheduleFor(date).includes(id)) fail(409, 'stale-plan', 'This session is no longer on that date.');
    }
    const completed = add !== true && completedAt(S, date, id);
    if (completed && change.restart !== true)
      fail(409, 'completed-session', 'This session was already completed.');
    if (change.restart === true && !completed) fail(409, 'stale-plan', 'Only completed sessions can be restarted.');
    if (add !== true && idsOf(S.active).includes(id)) fail(409, 'active-session', 'This session is in progress.');
    if (remove === true) {
      dates.set(date, dates.get(date).filter(rid => rid !== id));
      removed.push({ id, date, routine });
      continue;
    }
    const name = change.name === undefined ? routine.name : cleanName(change.name);
    if (!name || (change.name !== undefined && name.length > 80)) fail(400, 'bad-name', 'Enter a session name of up to 80 characters.');
    const built = change.exercises === undefined ? null : editedExerciseRows(routine, change.exercises);
    const ex = built ? programRoutineForMember({ ex: built.map(item => item.ex) }, S.unit).ex : routine.ex;
    for (const item of built || []) if (item.custom) customExercises.set(item.custom.id, item.custom);
    let origin = routine.origin;
    if (change.allowReadinessAdaptation != null) {
      origin = { ...origin };
      if (change.allowReadinessAdaptation) origin.allowReadinessAdaptation = true;
      else delete origin.allowReadinessAdaptation;
    }
    if (change.restart === true && target < current.today) fail(409, 'target-past', 'Choose today or a future date.');
    const reorder = date === target && change.position != null;
    if (restart === true || add === true) scheduleFor(target);
    else if (date !== target) {
      if (target < current.today) fail(409, 'target-past', 'Choose today or a future date.');
      scheduleFor(target);
      dates.set(date, dates.get(date).filter(rid => rid !== id));
    }
    edits.push({ id, date, target, position, reorder, name, ex, routine, origin, create: restart === true || add === true });
  }

  // Capture identities before any schedule, routine or ledger mutations. This
  // also handles a batch that permutes dates without retiring the original rows.
  const reorderedDates = new Set(edits.filter(edit => edit.reorder).map(edit => edit.date));
  const moveTracked = prepareOccurrenceMoves(S, edits.filter(edit => !edit.create && edit.date !== edit.target), reorderedDates);
  if (!moveTracked) fail(409, 'stale-plan', 'Reload the plan before moving tracked sessions.');

  for (const edit of edits.filter(edit => edit.create)) {
    const [created] = applyOps(S, [{ op: 'routine.put', routine: { name: edit.name, ex: edit.ex }, origin: edit.origin }], { by: trainer, t: stamp });
    const ids = dates.get(edit.target);
    if (edit.position === 'first') ids.unshift(created.summary.id); else ids.push(created.summary.id);
  }
  for (const { id, date, target, position, reorder, create } of edits) if (!create && (target !== date || reorder)) {
    if (reorder) dates.set(target, dates.get(target).filter(rid => rid !== id));
    const ids = dates.get(target);
    if (ids.includes(id)) fail(409, 'stale-plan', 'This session is already on the destination date.');
    if (position === 'first') ids.unshift(id);
    else ids.push(id);
  }
  const routineOps = edits.filter(edit => !edit.create).flatMap(({ id, routine, name, ex, origin }) =>
    name !== routine.name || !isDeepStrictEqual(ex, routine.ex) || !isDeepStrictEqual(origin, routine.origin)
      ? [{ op: 'routine.put', id, routine: { name, ex }, origin }]
      : []);
  const previous = [...removed, ...edits.filter(({ routine, ex, date, target, create }) =>
    !create && (date !== target || !isDeepStrictEqual(routine.ex, ex)))]
    .map(({ id, date, routine }) => ({
      id, date, until: stamp, ex: routine.ex.map(({ id, approvedAlternatives }) => ({ id, approvedAlternatives })),
    }));
  if (previous.length) S.assignedPlanHistory = [...(S.assignedPlanHistory || []), ...previous];
  const customOps = [...customExercises.values()].map(exercise => ({ op: 'custom.put', exercise }));
  if (customOps.length || routineOps.length) applyOps(S, [...customOps, ...routineOps], { by: trainer, t: stamp });
  writeScheduleDates(S, dates, stamp);
  moveTracked();
  return readAssignedPlan(S, trainer.id, stamp);
}
