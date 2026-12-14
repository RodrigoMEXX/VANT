import crypto from 'node:crypto';
import { cleanTrainerProgram } from './program-schema.js';

const hash = value => crypto.createHash('sha256').update(String(value)).digest('base64url').slice(0, 18);
const addDays = (iso, days) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const slotLabel = session => session.slot === 'custom' ? session.slotLabel : session.slot;

const nativeMode = { strength: 'reps', plyometric: 'reps', ballistic: 'reps', isometric: 'time', sprint: 'distance', running: 'distance', distance: 'distance', cardio: 'cardio' };
function nativeDose(dose, row, mode) {
  const fields = { restSec: 'restSec' };
  if (row.kind !== 'running' && mode !== 'cardio') fields.load = 'w';
  if (!row.kind || row.kind === 'strength') fields.rir = 'targetRir';
  if (row.kind !== 'sprint') fields.rpe = 'targetRpe';
  if (mode === 'time') fields.duration = 'sec';
  if (mode === 'cardio') Object.assign(fields, { duration: 'min' });
  if (mode === 'reps' || ['sprint', 'running'].includes(row.kind)) fields.reps = 'r';
  if (mode === 'distance') fields.distance = 'm';
  if (row.kind === 'sprint') Object.assign(fields, { intensityPct: 'intensityPct', velocityLossPct: 'velocityLossPct' });
  return Object.fromEntries(Object.entries(fields).flatMap(([key, native]) => {
    const value = Object.hasOwn(dose, key) ? dose[key] : row[key];
    if (value == null) return [];
    if (native === 'min') return [[native, value / 60]];
    const distanceUnit = dose.distanceUnit || row.distanceUnit;
    return [[native, key === 'distance' && distanceUnit === 'km' ? Math.round(value * 1e6) / 1e3 : value]];
  }));
}

export function compileTrainerRowExercise(row, { programId, weekId, sessionId, preserveCustomId = false } = {}) {
  const custom = !row.exerciseId || row.personal;
  const id = custom
    ? preserveCustomId && row.exerciseId
      ? row.exerciseId
      : `tc_${hash(`${programId}:${weekId}:${sessionId}:${row.id}`)}`
    : row.exerciseId;
  const editorDose = Object.fromEntries([
    'variableBlocks', 'variableSets', 'circuitRounds', 'circuitRestSec',
    'restDisplayUnit', 'intensityPct', 'velocityLossPct',
  ].filter(key => row[key] != null).map(key => [key, row[key]]));
  const ex = { id, ...(Object.keys(editorDose).length && { editorDose }) };
  for (const key of ['sets', 'reps', 'rpe', 'rir', 'restSec', 'tempo', 'note', 'mode', 'distance', 'duration', 'pace', 'speed', 'watts', 'height']) {
    if (row[key] != null && row[key] !== '') ex[key] = row[key];
  }
  if (row.group) ex.sg = row.group;
  if (row.load != null) ex.weight = row.load;
  if (row.loadUnit) ex.loadUnit = row.loadUnit;
  if (row.pct1rm != null) ex.pct = row.pct1rm;
  if (row.kind === 'strength') {
    ex.mode = 'reps';
    ex.prescriptionKind = 'strength';
  }
  if (row.approvedAlternatives?.length) ex.approvedAlternatives = row.approvedAlternatives;
  if (row.trackRepTime) ex.trackRepTime = true;
  if ((row.kind && row.kind !== 'strength') || row.variableSets || row.groupKind === 'circuit') {
    const mode = nativeMode[row.kind] || row.mode || 'reps';
    const base = nativeDose(row, row, mode);
    ex.mode = mode;
    ex.prog = 'off';
    if (row.kind) ex.prescriptionKind = row.kind;
    if (row.distanceUnit) ex.distanceUnit = row.distanceUnit;
    if (row.durationUnit) ex.durationUnit = row.durationUnit;
    if (row.durationDisplayUnit) ex.durationDisplayUnit = row.durationDisplayUnit;
    if (row.variableSets) ex.variablePrescription = true;
    for (const key of ['targetRpe', 'targetRir', 'intensityPct', 'velocityLossPct', 'sec', 'm', 'min']) {
      if (base[key] != null) ex[key] = base[key];
    }
    ex.prescribedSets = row.variableSets
      ? row.variableSets.map(set => nativeDose(set, row, mode))
      : Array.from({ length: row.sets || 1 }, () => base);
    if (row.kind && mode !== 'reps') {
      delete ex.reps;
      delete ex.rir;
      if (row.kind === 'running') delete ex.weight;
    }
  }
  return { ex, custom: custom ? {
    id, n: row.name, custom: true,
    ...(row.muscle ? { bp: row.muscle } : {}),
    ...(row.equipment ? { eq: row.equipment } : {}),
    ...(row.video ? { gif: row.video } : {}),
  } : null };
}

const nativeExercise = (program, week, session, row) =>
  compileTrainerRowExercise(row, { programId: program.id, weekId: week.id, sessionId: session.id });

/** Compile the trainer hierarchy into ordinary openGym routines plus a flexible native programme. */
export function compileTrainerProgram(raw, { trainer, startDate, initialWeek = 1, startMode, origin = '' } = {}) {
  const program = cleanTrainerProgram(raw);
  const trainerId = String(trainer?.id || '');
  const trainerName = String(trainer?.name || '').slice(0, 60);
  const atWeek = Math.max(1, Math.min(program.weeks.length, Math.round(Number(initialWeek) || 1)));
  const programmeId = `tp_${hash(`${trainerId}:${program.id}`)}`;
  const routines = [], customExercises = [], nativeWeeks = [];

  for (const week of program.weeks) {
    const days = {};
    for (const session of week.sessions) {
      const routineId = `tpr_${hash(`${trainerId}:${program.id}:${week.id}:${session.id}`)}`;
      const built = session.exercises.map(row => nativeExercise(program, week, session, row));
      const circuits = new Map();
      session.exercises.forEach((row, index) => {
        if (!row.group || row.groupKind !== 'circuit') return;
        if (!circuits.has(row.group)) circuits.set(row.group, []);
        circuits.get(row.group).push({ row, ex: built[index].ex });
      });
      let circuitNumber = 0;
      for (const stations of circuits.values()) {
        const explicitRounds = stations.find(({ row }) => row.circuitRounds != null)?.row.circuitRounds;
        const rest = stations.find(({ row }) => row.circuitRestSec != null)?.row.circuitRestSec;
        const rounds = explicitRounds ?? Math.max(...stations.map(({ ex }) => ex.prescribedSets.length));
        const format = stations.find(({ row }) => row.circuitFormat)?.row.circuitFormat;
        const emomRow = stations.find(({ row }) => row.circuitFormat === 'emom' && row.circuitEverySec != null && row.circuitIntervalCount != null)?.row;
        circuitNumber++;
        const name = stations.find(({ row }) => row.circuitName)?.row.circuitName || `Circuito ${circuitNumber}`;
        for (const [index, { ex }] of stations.entries()) {
          ex.sgName = name;
          if (format) ex.circuitFormat = format;
          ex.sgCircuit = emomRow ? { mode: 'emom', every: emomRow.circuitEverySec, count: emomRow.circuitIntervalCount } : { mode: 'circuit', rounds, gap: 0, stationDoses: true };
          if (emomRow) {
            const visits = Math.max(1, Math.ceil((emomRow.circuitIntervalCount - index) / stations.length));
            ex.sets = visits;
            ex.prescribedSets = Array.from({ length: visits }, (_, i) => ({ ...ex.prescribedSets[Math.min(i, ex.prescribedSets.length - 1)], restSec: 0 }));
            ex.restSec = 0;
          } else if (explicitRounds != null || rest != null) {
            ex.sets = rounds;
            ex.prescribedSets = Array.from({ length: rounds }, (_, round) => ({
              ...ex.prescribedSets[Math.min(round, ex.prescribedSets.length - 1)],
              restSec: index === stations.length - 1 && round < rounds - 1 ? rest ?? 0 : 0,
            }));
            ex.restSec = 0;
          }
        }
      }
      const routineOrigin = {
        kind: 'trainer-program', trainerId, trainerName, programId: program.id, version: program.version,
        slot: session.slot,
        ...Object.fromEntries(['localTime','totalSeconds','totalMeters'].filter(key => session[key] != null).map(key => [key, session[key]])),
        weekId: week.id, sessionId: session.id, origin: String(origin || ''),
        ...(session.allowReadinessAdaptation ? { allowReadinessAdaptation: true } : {}),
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
  const firstDayOffset = Math.min(7, ...program.weeks[atWeek - 1].sessions.map(session => (session.weekday + 6) % 7));
  const run = { id: programmeId, startsOn: startDate, startedOn, initialWeek: atWeek, cycle: 1, bump: 0, appliedWeek: atWeek, ...(startMode === 'exact' ? { startMode: 'exact', startDayOffset: firstDayOffset % 7 } : startMode === 'calendar' ? { startMode: 'calendar' } : {}) };
  return { customExercises, routines, programme, run };
}
