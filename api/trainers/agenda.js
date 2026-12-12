import { occurrenceReadModel } from './adherence.js';
import { memberISODate } from './ops.js';
import { cleanWorkout, customNames } from './projections.js';
import { assignedDay, validDate } from './supervised.js';

const DAY = 86400000;
const list = value => Array.isArray(value) ? value : [];

export function agendaDates(from, to) {
  if (!validDate(from) || !validDate(to)) return [];
  const count = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  return count < 1 || count > 7 ? [] : Array.from({ length: count }, (_, index) =>
    new Date(Date.parse(from) + index * DAY).toISOString().slice(0, 10));
}

function matchingWorkouts(workouts, date, routine) {
  // The server validates supervised logs against the prescribed routine. An explicit
  // scheduled date and the current routine's revision bound this association.
  return list(workouts).filter(workout => {
    const ids = Array.isArray(workout?.routineIds) ? workout.routineIds : [workout?.routineId];
    return workout?.supervised === true && workout.scheduledDate === date && !workout.assignedPlanCarry &&
      ids.length === 1 && ids[0] === routine.id && (workout.routineId == null || workout.routineId === routine.id) &&
      Number.isFinite(routine._ts) && Number.isFinite(workout.start) && workout.start >= routine._ts &&
      Number.isFinite(workout.end) && workout.end >= workout.start;
  });
}

function projectedDay(S, day, date, ctx, routines, pendingId, occurrences) {
  const { trainerId, memberId, programmes, levels, today, requests = [] } = ctx;
  const program = day.program;
  if (program.src.trainerId !== trainerId) return [];
  const programId = program.src.programId;
  const source = programmes?.[programId];
  return [...new Set(day.ids)].flatMap((routineId, index) => {
    const matches = routines.get(routineId);
    if (!matches?.length) return [];
    const [routine] = matches;
    const { weekId, sessionId, version } = routine.origin;
    const snapshot = source?.published?.version === version ? source.published : source?.versions?.[version];
    const template = snapshot?.weeks?.find(week => week.id === weekId)?.sessions?.find(session => session.id === sessionId);
    const slotLabel = template?.slot === 'custom' ? template.slotLabel : template?.slot;
    const unique = matches.length === 1 && day.ids.indexOf(routineId) === day.ids.lastIndexOf(routineId) && !!weekId && !!sessionId;
    const revision = unique && !pendingId
      ? JSON.stringify([program.id, program._ts, S.programme.startedOn, S.programme.startsOn, version, weekId, sessionId, routine._ts])
      : null;
    const moves = requests.filter(request => request.routineId === routineId && request.programmeId === program.id &&
      request.version === program.src.version && (request.sourceDate === date || request.targetDate === date));
    const lastMove = moves.filter(request => request.status === 'accepted')
      .sort((a, b) => (b.answeredAt || 0) - (a.answeredAt || 0))[0];
    const moved = lastMove?.targetDate === date && list(S.supervisedSchedule?.[date]).includes(routineId) &&
      Array.isArray(S.supervisedSchedule?.[lastMove.sourceDate]) && !S.supervisedSchedule[lastMove.sourceDate].includes(routineId);
    const occurrence = !pendingId && occurrences?.get(JSON.stringify([date, routineId]));
    const eligible = !occurrence && revision && levels.workouts && levels.workouts !== 'off'
      ? matchingWorkouts(S.workouts, date, routine) : [];
    const workout = occurrence ? occurrence.proof : eligible.length === 1 ? eligible[0] : null;
    const status = occurrence ? (occurrence.state === 'pending' ? 'scheduled' : occurrence.state)
      : pendingId ? 'pending' : workout ? (workout.partial ? 'partial' : 'completed')
        : !revision || eligible.length > 1 ? 'unknown' : moved ? 'rescheduled' : date >= today ? 'scheduled' : 'unknown';
    return [{
      id: JSON.stringify([memberId, date, routineId, pendingId || '']),
      memberId, date, programId, programName: program.name, week: day.number,
      name: routine.name, slotLabel, position: index + 1, total: new Set(day.ids).size,
      status, pending: !!pendingId,
      ...(revision ? { routineId, revision } : {}),
      ...(occurrence && occurrence.item.date !== occurrence.item.originalDate ? { sourceDate: occurrence.item.originalDate }
        : moved && !pendingId ? { sourceDate: lastMove.sourceDate } : {}),
      ...(occurrence ? { occurrenceId: occurrence.item.id } : workout ? { bindingVerified: false } : {}),
      ...(pendingId ? { suggestionId: pendingId } : {}),
      ...(workout ? { workout } : {}),
      ...(occurrence?.proof ? { occurrencePlan: occurrence.snapshot, prescriptionDate: occurrence.revision.date,
        prescriptionVersion: occurrence.snapshot.version } : {}),
    }];
  });
}

export function projectAgenda(S, dates, ctx, suggestions = []) {
  S ||= {};
  const indexRoutines = rows => {
    const index = new Map();
    for (const routine of list(rows)) {
      if (routine?.origin?.kind !== 'trainer-program' || routine.origin.trainerId !== ctx.trainerId) continue;
      if (!index.has(routine.id)) index.set(routine.id, []);
      index.get(routine.id).push(routine);
    }
    return index;
  };
  const routines = indexRoutines(S.routines);
  const occurrences = new Map(occurrenceReadModel(S, { trainerId: ctx.trainerId, now: ctx.now ?? Date.now(), live: ctx.live,
    canReadWorkouts: !!ctx.levels.workouts && ctx.levels.workouts !== 'off' })
    .map(row => [JSON.stringify([row.item.date, row.item.routineId]), row]));
  const collect = (state, index, suggestionId, firstWeek = 1) => dates.flatMap(date => {
    if (date < (state.programme?.startsOn || state.programme?.startedOn || '')) return [];
    const day = assignedDay(state, date);
    return day && day.number >= firstWeek ? projectedDay(state, day, date, ctx, index, suggestionId, occurrences) : [];
  });
  const installed = collect(S, routines);
  const proposed = suggestions.flatMap(item => list(item.ops).flatMap(op => {
    if (op.op === 'program.install') {
      const { programme, run, routines: proposedRoutines } = op.bundle;
      const state = { programme: run, programmes: { [programme.id]: programme }, routines: proposedRoutines };
      return collect(state, indexRoutines(proposedRoutines), item.id);
    }
    if (op.op === 'program.update' && S.programme?.id === op.update.programmeId &&
        S.programmes?.[S.programme.id]?.src?.version === op.update.fromVersion) {
      const { programme, routines: changed, removeRoutineIds, effectiveWeek } = op.update;
      const replaced = new Set([...list(changed).map(routine => routine.id), ...list(removeRoutineIds)]);
      const proposedRoutines = [...list(S.routines).filter(routine => !replaced.has(routine.id)), ...list(changed)];
      const state = { programme: S.programme, programmes: { [programme.id]: programme }, routines: proposedRoutines, weekStart: S.weekStart };
      return collect(state, indexRoutines(proposedRoutines), item.id, effectiveWeek);
    }
    return [];
  }));
  return [...installed, ...proposed];
}

export function agendaContext(S, { trainerId, memberId, programmes, levels, grantId, now, live }) {
  return { trainerId, memberId, programmes, levels, now, live, today: memberISODate(S || {}, now),
    requests: list(S?.scheduleRequests).filter(request => request.trainerId === trainerId && request.grantId === grantId) };
}

export function agendaSummary({ workout, occurrencePlan, ...row }) {
  return row;
}

export function agendaRecord(workout, S, notes) {
  if (!workout) return null;
  const record = cleanWorkout(workout, { notes });
  const customEx = customNames(S, record.entries.map(entry => entry.id));
  return { record, customEx, unit: S.unit === 'lb' ? 'lb' : 'kg' };
}
