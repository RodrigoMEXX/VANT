import { OpError } from './ops.js';
import { cleanTrainerProgram } from './program-schema.js';
import { compileTrainerProgram } from './program-compile.js';

const sessionKey = (week, session) => `${week.id}:${session.id}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Build one internal update operation. Past weeks are intentionally absent from the payload. */
export function compileProgramUpdate(previousRaw, nextRaw, { effectiveWeek = 1, ...options } = {}) {
  const previous = cleanTrainerProgram(previousRaw);
  const next = cleanTrainerProgram(nextRaw);
  if (previous.id !== next.id || next.version <= previous.version) throw new OpError(409, 'stale-version', 'program versions do not form an update');
  const week = Math.round(Number(effectiveWeek) || 0);
  if (week < 1 || week > next.weeks.length) throw new OpError(400, 'bad-program', 'effectiveWeek is outside the program');
  const frozenWeeks = new Set(previous.weeks.slice(0, week - 1).map(item => item.id));
  if (next.weeks.slice(week - 1).some(item => frozenWeeks.has(item.id))) {
    throw new OpError(409, 'past-week', 'an existing past week cannot also be used as a future week');
  }

  const before = compileTrainerProgram(previous, options);
  const after = compileTrainerProgram(next, options);
  const previousSessions = new Map(previous.weeks.flatMap((item, index) => index + 1 < week ? [] : item.sessions.map(session => [sessionKey(item, session), session])));
  const nextSessions = new Map(next.weeks.flatMap((item, index) => index + 1 < week ? [] : item.sessions.map(session => [sessionKey(item, session), session])));
  const beforeRoutines = new Map(before.routines.map(routine => [`${routine.origin.weekId}:${routine.origin.sessionId}`, routine]));
  const afterRoutines = new Map(after.routines.map(routine => [`${routine.origin.weekId}:${routine.origin.sessionId}`, routine]));
  const removeRoutineIds = [...previousSessions.keys()].filter(key => !nextSessions.has(key)).map(key => beforeRoutines.get(key)?.id).filter(Boolean);
  const changedKeys = [...nextSessions.keys()].filter(key => !previousSessions.has(key) || !same(previousSessions.get(key), nextSessions.get(key)));
  const unchangedKeys = [...nextSessions.keys()].filter(key => previousSessions.has(key) && same(previousSessions.get(key), nextSessions.get(key)));
  const routines = changedKeys.map(key => afterRoutines.get(key)).filter(Boolean);
  const usedCustom = new Set(routines.flatMap(routine => routine.ex.map(exercise => exercise.id)));
  const programme = { ...after.programme, weeks: after.programme.weeks.map((item, index) => index + 1 < week ? undefined : item) };

  return {
    op: 'program.update',
    update: {
      programId: next.id,
      programmeId: after.programme.id,
      fromVersion: previous.version,
      toVersion: next.version,
      effectiveWeek: week,
      weekCount: after.programme.weeks.length,
      programme,
      routines,
      unchangedRoutineIds: unchangedKeys.map(key => beforeRoutines.get(key)?.id).filter(Boolean),
      removeRoutineIds,
      customExercises: after.customExercises.filter(exercise => usedCustom.has(exercise.id)),
    },
  };
}
