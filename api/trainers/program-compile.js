import crypto from 'node:crypto';
import { cleanTrainerProgram } from './program-schema.js';

const hash = value => crypto.createHash('sha256').update(String(value)).digest('base64url').slice(0, 18);
const addDays = (iso, days) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const slotLabel = session => session.slot === 'custom' ? session.slotLabel : session.slot;

function nativeExercise(program, week, session, row) {
  const custom = !row.exerciseId || row.personal;
  const id = custom ? `tc_${hash(`${program.id}:${program.version}:${week.id}:${session.id}:${row.id}`)}` : row.exerciseId;
  const ex = { id };
  for (const key of ['sets', 'reps', 'rpe', 'rir', 'restSec', 'tempo', 'note', 'mode', 'distance', 'duration', 'pace', 'speed', 'watts', 'height']) {
    if (row[key] != null && row[key] !== '') ex[key] = row[key];
  }
  if (row.load != null) ex.weight = row.load;
  if (row.pct1rm != null) ex.pct = row.pct1rm;
  return { ex, custom: custom ? {
    id, n: row.name, custom: true,
    ...(row.muscle ? { bp: row.muscle } : {}),
    ...(row.equipment ? { eq: row.equipment } : {}),
    ...(row.video ? { gif: row.video } : {}),
  } : null };
}

/** Compile the trainer hierarchy into ordinary openGym routines plus a flexible native programme. */
export function compileTrainerProgram(raw, { trainer, startDate, initialWeek = 1, origin = '' } = {}) {
  const program = cleanTrainerProgram(raw);
  const trainerId = String(trainer?.id || '');
  const trainerName = String(trainer?.name || '').slice(0, 60);
  const atWeek = Math.max(1, Math.min(program.weeks.length, Math.round(Number(initialWeek) || 1)));
  const programmeId = `tp_${hash(`${trainerId}:${program.id}:${program.version}`)}`;
  const routines = [], customExercises = [], nativeWeeks = [];

  for (const week of program.weeks) {
    const days = {};
    for (const session of week.sessions) {
      const routineId = `tpr_${hash(`${trainerId}:${program.id}:${program.version}:${week.id}:${session.id}`)}`;
      const built = session.exercises.map(row => nativeExercise(program, week, session, row));
      const routineOrigin = {
        kind: 'trainer-program', trainerId, trainerName, programId: program.id, version: program.version,
        weekId: week.id, sessionId: session.id, origin: String(origin || ''),
      };
      routines.push({
        id: routineId,
        name: session.name || `${week.id} ${slotLabel(session)}`,
        emoji: 'dumbbell',
        ex: built.map(item => item.ex),
        origin: routineOrigin,
      });
      for (const item of built) if (item.custom && !customExercises.some(exercise => exercise.id === item.custom.id)) customExercises.push(item.custom);
      (days[session.weekday] ||= []).push(routineId);
    }
    nativeWeeks.push({ id: week.id, days });
  }

  const programme = {
    id: programmeId,
    name: program.name,
    at: Date.parse(`${startDate}T00:00:00Z`),
    weeks: nativeWeeks,
    days: JSON.parse(JSON.stringify(nativeWeeks[0]?.days || {})),
    src: { kind: 'trainer-program', trainerId, programId: program.id, version: program.version, origin: String(origin || '') },
  };
  const startedOn = addDays(startDate, -(atWeek - 1) * 7);
  const run = { id: programmeId, startedOn, initialWeek: atWeek, cycle: 1, bump: 0, appliedWeek: atWeek };
  return { customExercises, routines, programme, run };
}
