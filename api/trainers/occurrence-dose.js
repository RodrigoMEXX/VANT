import { externalLoadKg, storedWorkoutAnalytics } from './analytics-input.js';
import { isWarmupRow } from './metric-rules.js';

const finite = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
const whole = x => Number.isInteger(x) && x > 0 && x <= 999 ? x : null;
const round = x => Math.round(x * 1000) / 1000;

function rawPlanned(exercise) {
  const doses = exercise.prescribedSets;
  const count = Array.isArray(doses) && doses.length ? doses.length : whole(exercise.sets);
  if (count == null) return null;
  const perSet = Array.isArray(doses) && doses.length;
  const rows = (perSet ? doses : Array.from({ length: count }, () => ({}))).map(dose => ({
    mode: exercise.mode, done: true, w: perSet ? dose.w : exercise.weight, r: perSet ? dose.r : exercise.reps,
    sec: perSet ? dose.sec : exercise.sec, min: perSet ? dose.min : exercise.min, m: perSet ? dose.m : exercise.m,
  }));
  return { id: exercise.id, target: exercise, brand: exercise.brand, sets: rows };
}

function completedRows(entry) {
  return entry.sets.filter(row => row && typeof row === 'object' && !isWarmupRow(row));
}

const workDone = row => row.sides && typeof row.sides === 'object'
  ? Number(row.sides.L?.done === true) + Number(row.sides.R?.done === true) : Number(row.done === true);

export function finishedOutcome(workout, snapshot) {
  if (workout.partial === true || workout.entries?.some(entry => entry?.skipped === true || entry?.skippedNote)) return 'partial';
  const wanted = new Map();
  for (const exercise of snapshot.routine.ex) {
    const plan = rawPlanned(exercise);
    if (!plan) return 'unknown';
    wanted.set(exercise.id, (wanted.get(exercise.id) || 0) + plan.sets.length * (exercise.side ? 2 : 1));
  }
  const did = new Map();
  for (const entry of Array.isArray(workout.entries) ? workout.entries : []) {
    if (!entry || !Array.isArray(entry.sets)) continue;
    const id = entry.prescribedId || entry.id;
    did.set(id, (did.get(id) || 0) + completedRows(entry).reduce((sum, row) => sum + workDone(row), 0));
  }
  return [...wanted].some(([id, count]) => (did.get(id) || 0) < count) ? 'partial' : 'completed';
}

const addOrMissing = (values, get) => {
  const valuesRead = values.map(get);
  return !valuesRead.length || valuesRead.some(value => value === null) ? null : valuesRead.reduce((sum, value) => sum + value, 0);
};

function workoutDoses(entry) {
  return completedRows(entry).filter(row => row.done === true).flatMap(row => [row,
    ...(row.type === 'dropset' && Array.isArray(row.drops) ? row.drops.filter(Boolean) : [])]);
}

const pair = (planned, executed) => planned == null || executed == null ? null : { planned: round(planned), executed: round(executed) };

export function occurrenceDose(S, workout, snapshot) {
  const planned = snapshot.routine.ex.map(rawPlanned);
  const actual = Array.isArray(workout.entries) ? workout.entries.filter(entry => entry && Array.isArray(entry.sets)) : [];
  const custom = new Map((Array.isArray(S.customEx) ? S.customEx : []).filter(Boolean).map(item => [String(item.id), item]));
  const byId = actual.reduce((index, entry) => {
    const id = entry.prescribedId || entry.id;
    if (!index.has(id)) index.set(id, []);
    index.get(id).push(entry);
    return index;
  }, new Map());
  const rows = [];
  for (const [index, plan] of planned.entries()) {
    const source = snapshot.routine.ex[index];
    const candidates = byId.get(source.id) || [];
    if (!plan || candidates.length !== 1 || planned.filter(row => row?.id === source.id).length !== 1) {
      rows.push({ metrics: {} });
      continue;
    }
    const [done] = candidates;
    const [expected] = storedWorkoutAnalytics({ entries: [plan] }, custom);
    const [logged] = storedWorkoutAnalytics({ entries: [done] }, custom);
    if (!expected || !logged) { rows.push({ metrics: {} }); continue; }
    const actualRows = completedRows(done);
    const modes = new Set([...expected.rows.map(row => row.mode), ...logged.rows.filter(row => !isWarmupRow(row)).map(row => row.mode)]);
    const comparableMode = modes.size === 1 && !modes.has(null);
    const side = !!source.side;
    const compatibleSides = actualRows.every(row => !!row.sides === side);
    const recordedOutcome = actualRows.length > 0 && actualRows.every(row => side
      ? row.sides && [row.sides.L, row.sides.R].every(limb => typeof limb?.done === 'boolean')
      : typeof row.done === 'boolean');
    const metrics = {};
    if (compatibleSides && recordedOutcome) metrics.sets = pair(plan.sets.length * (side ? 2 : 1),
      actualRows.reduce((value, row) => value + workDone(row), 0));
    const sameExercise = done.id === source.id && expected.equipment === logged.equipment;
    if (!comparableMode || !sameExercise || side || !compatibleSides) {
      rows.push({ exerciseId: expected.id, name: expected.name, metrics });
      continue;
    }
    const performed = workoutDoses(done);
    const mode = [...modes][0];
    if (mode === 'reps' && !expected.completionOnly && !logged.completionOnly) {
      const reps = row => Number.isInteger(row.r) && row.r >= 0 ? row.r : null;
      metrics.reps = pair(addOrMissing(plan.sets, reps), addOrMissing(performed, reps));
      const sameMachine = (!expected.machine && !logged.machine) ||
        (expected.machineVariant && expected.machineVariant === logged.machineVariant);
      if (sameMachine && !expected.assisted && !logged.assisted && expected.convention !== 'unknown' && logged.convention !== 'unknown') {
        const prescribedLoad = row => externalLoadKg(finite(row.w), snapshot.unit, expected.convention, 'bilateral');
        const executedLoad = row => externalLoadKg(finite(row.w), S.unit, logged.convention, 'bilateral');
        const total = (rows, load) => addOrMissing(rows, row => {
          const kg = load(row);
          const repetitions = reps(row);
          return kg == null || repetitions == null ? null : kg * repetitions;
        });
        metrics.volume = pair(total(plan.sets, prescribedLoad), total(performed, executedLoad));
        const max = (rows, load) => rows.length && rows.every(row => load(row) != null) ? Math.max(...rows.map(load)) : null;
        metrics.load = pair(max(plan.sets, prescribedLoad), max(performed, executedLoad));
      }
    }
    if (mode === 'time' || mode === 'cardio') {
      const seconds = row => mode === 'time' ? finite(row.sec) : finite(row.min) == null ? null : row.min * 60;
      metrics.duration = pair(addOrMissing(plan.sets, seconds), addOrMissing(performed, seconds));
    }
    if (mode === 'distance') metrics.distance = pair(addOrMissing(plan.sets, row => finite(row.m)),
      addOrMissing(performed, row => finite(row.m)));
    rows.push({ exerciseId: expected.id, name: expected.name, metrics });
  }
  return rows;
}

export function doseSummary(rows) {
  const summary = {};
  for (const key of ['sets', 'reps', 'volume', 'duration', 'distance']) {
    const values = rows.flatMap(row => row.metrics[key] ? [row.metrics[key]] : []);
    if (!values.length) continue;
    const planned = round(values.reduce((sum, pair) => sum + pair.planned, 0));
    const executed = round(values.reduce((sum, pair) => sum + pair.executed, 0));
    summary[key] = { planned, executed, samples: values.length,
      percent: values.length === rows.length && planned > 0 ? round(100 * executed / planned) : null };
  }
  return summary;
}
