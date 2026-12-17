import { externalLoadKg } from './analytics-input.js';
import { createHash } from 'node:crypto';
import { addDays, daysBetween, weekOf } from './projections.js';
import { adherenceForRange } from './adherence.js';
import { readWorkoutRange } from './workout-history.js';
import { aggregateTrainingLoad, compareTrainingLoad } from './training-load.js';
import { EPLEY_REP_CAP, epleyFormula, isWarmupRow } from './metric-rules.js';

export const ANALYTICS_VERSION = '1.1.0';
export const ANALYTICS_MAX_DAYS = 366;
const MAX_DURATION_MS = 86400000;
const round = value => Math.round(value * 1000) / 1000;
const metric = (value, observed, eligible) => ({ value: value == null ? null : round(value), observed, eligible });
const count = () => ({ sum: 0, observed: 0, eligible: 0 });

function observe(counter, value) {
  counter.eligible++;
  if (value == null) return;
  counter.observed++;
  counter.sum += value;
}
const resultOf = item => metric(item.observed ? item.sum : null, item.observed, item.eligible);

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const duration = row => row.reportedDurationMin !== null && row.reportedDurationMin !== undefined
  ? row.reportedDurationMin * 60
  : row.start && row.end && row.end > row.start && row.end - row.start <= MAX_DURATION_MS
    ? (row.end - row.start) / 1000 : null;

const bucket = () => ({ sessions: 0, duration: count(), volume: count() });
const valuesOf = (b, available) => ({
  sessions: available ? b.sessions : null,
  durationSeconds: resultOf(b.duration),
  strengthVolume: resultOf(b.volume),
});

function loadConvention(entry, row) {
  if (row.legacySide) return 'unknown';
  if (entry.convention === 'unknown') return 'unknown';
  return row.layout === 'bilateral' ? 'total' : 'per-limb';
}

function loadInKg(dose, entry, row, unit, allowUnknown = false) {
  if (dose.load === null || !unit || (!allowUnknown && loadConvention(entry, row) === 'unknown')) return null;
  return externalLoadKg(dose.load, unit, entry.convention, row.layout);
}

function exercisePoint(groups, entry, row, dose, workout, unit) {
  if (entry.excludedFromProgression || row.legacySide || (entry.machine && !entry.machineVariant) || dose.reps == null || dose.reps < 1) return;
  const load = loadInKg(dose, entry, row, unit, true);
  if (load === null) return;
  const convention = loadConvention(entry, row);
  const side = dose.side || row.layout;
  const key = JSON.stringify([entry.id, entry.equipment, entry.machineVariant, side, convention]);
  let group = groups.get(key);
  if (!group) {
    group = { id: createHash('sha256').update(key).digest('base64url'), exerciseId: entry.id, name: entry.name || entry.id,
      equipment: entry.equipment || null, brand: entry.brand || null, side, loadConvention: convention, points: new Map() };
    groups.set(key, group);
  }
  let point = group.points.get(workout.d);
  if (!point) {
    point = { date: workout.d, loadKg: null, estimate: null, samples: 0 };
    group.points.set(workout.d, point);
  }
  point.samples++;
  point.loadKg = Math.max(point.loadKg ?? 0, load);
  if (convention === 'unknown' || dose.special || load <= 0 || !Number.isInteger(dose.reps) || dose.reps > EPLEY_REP_CAP) return;
  const estimate = dose.reps === 1 ? load : epleyFormula(load, dose.reps);
  if (!point.estimate || estimate > point.estimate.kg) {
    point.estimate = { kg: estimate, fromKg: load, reps: dose.reps, rir: dose.rir,
      kind: dose.reps === 1 ? 'recorded-single' : 'estimated' };
  }
}

function seriesOf(groups) {
  return [...groups.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1)
    .map(group => ({ ...group, points: [...group.points.values()].reverse().map(point => ({
      ...point, loadKg: round(point.loadKg), estimate: point.estimate && {
        ...point.estimate, kg: round(point.estimate.kg), fromKg: round(point.estimate.fromKg),
      },
    })) }));
}

function aggregate(rows, range, source, { today, weekStart, includeSeries = true }) {
  const available = source.coverage.status !== 'unavailable';
  const days = daysBetween(range.from, range.to) + 1;
  const active = new Set();
  const durations = [];
  const totals = bucket();
  const workSets = count();
  const reps = count();
  const weeks = new Map();
  const exercises = new Map();
  let warmups = 0, unilateral = 0, bilateral = 0, partialSessions = 0, unknownMode = 0;
  const weekFor = date => weekOf(date, { weekStart });
  for (const workout of rows) {
    active.add(workout.d);
    totals.sessions++;
    if (workout.partial === true) partialSessions++;
    const week = weekFor(workout.d);
    if (!weeks.has(week)) weeks.set(week, bucket());
    const weekly = weeks.get(week);
    weekly.sessions++;
    const seconds = duration(workout);
    observe(totals.duration, seconds);
    observe(weekly.duration, seconds);
    if (seconds !== null) durations.push(seconds);

    for (const entry of workout.analyticsEntries) for (const row of entry.rows) {
      for (const dose of row.doses) {
        if (isWarmupRow(row)) {
          if (dose.done) warmups++;
          continue;
        }
        observe(workSets, dose.done === null ? null : Number(dose.done));
        if (dose.done !== true) continue;
        if (row.layout === 'bilateral') bilateral++;
        else unilateral++;
        if (row.mode === null) unknownMode++;
        if (row.mode !== 'reps' || entry.completionOnly) continue;
        for (const performed of [dose, ...dose.drops]) {
          const recordedReps = Number.isInteger(performed.reps) ? performed.reps : null;
          observe(reps, recordedReps);
          if (entry.assisted) continue;
          const kg = loadInKg(performed, entry, row, source.recordedUnit);
          const volume = kg !== null && recordedReps !== null ? kg * recordedReps : null;
          observe(totals.volume, volume);
          observe(weekly.volume, volume);
        }
        if (includeSeries && !entry.assisted && Number.isInteger(dose.reps)) {
          exercisePoint(exercises, entry, row, dose, workout, source.recordedUnit);
        }
      }
    }
  }
  const timeline = [];
  if (includeSeries) for (let week = weekFor(range.from); week <= range.to; week = addDays(week, 7)) {
    const end = addDays(week, 6);
    const from = week < range.from ? range.from : week;
    const to = end > range.to ? range.to : end;
    timeline.push({ from, to, complete: from === week && to === end && to < today,
      open: to >= today, ...valuesOf(weeks.get(week) || bucket(), available) });
  }
  const partial = source.coverage.undatedRecords > 0 || partialSessions > 0 ||
    unknownMode > 0 || [totals.duration, workSets, reps, totals.volume].some(item => item.observed < item.eligible);
  return {
    range: { ...range, days, open: range.to >= today },
    summary: {
      sessions: metric(available ? rows.length : null, rows.length, rows.length),
      activeDays: metric(available ? active.size : null, active.size, days),
      frequencyPerWeek: metric(available ? rows.length * 7 / days : null, rows.length, days),
      durationSeconds: resultOf(totals.duration),
      typicalDurationSeconds: metric(median(durations), durations.length, rows.length),
      workSets: resultOf(workSets),
      reps: resultOf(reps),
      strengthVolume: resultOf(totals.volume),
    },
    coverage: {
      status: !available ? 'unavailable' : partial ? 'partial' : rows.length ? 'available' : 'empty',
      sessions: available ? rows.length : null, partialSessions, undatedRecords: source.coverage.undatedRecords,
      warmupSetsExcluded: warmups, unilateralWorkSets: unilateral, bilateralWorkSets: bilateral, unknownMode,
    },
    timeline, exercises: seriesOf(exercises),
    trainingLoad: aggregateTrainingLoad(rows, range, { duration, weekFor, source, includeSeries }),
  };
}

function compare(current, previous) {
  if (current.range.open || previous.range.open) return { status: 'open-period', range: previous.range, metrics: {} };
  if (current.coverage.undatedRecords || previous.coverage.undatedRecords) return { status: 'undated-records', range: previous.range, metrics: {} };
  if (current.coverage.sessions == null || previous.coverage.sessions == null) return { status: 'unavailable', range: previous.range, metrics: {} };
  const counts = new Set(['sessions', 'activeDays', 'frequencyPerWeek']);
  const differences = {};
  for (const [key, currentMetric] of Object.entries(current.summary)) {
    const baseline = previous.summary[key];
    if (currentMetric.value == null || baseline.value == null || (!counts.has(key) &&
        (current.coverage.partialSessions || previous.coverage.partialSessions ||
          currentMetric.observed !== currentMetric.eligible || baseline.observed !== baseline.eligible ||
          (['reps', 'strengthVolume'].includes(key) && (current.coverage.unknownMode || previous.coverage.unknownMode))))) continue;
    const change = currentMetric.value - baseline.value;
    differences[key] = { previous: baseline.value, delta: round(change), percent: baseline.value > 0 ? round(100 * change / baseline.value) : null };
  }
  return { status: Object.keys(differences).length ? 'available' : 'insufficient', range: previous.range, metrics: differences };
}

/** Server-side, pure for the supplied profile and dates. Caller must authorize the workout and metric categories first. */
export function workoutAnalytics(profile, { from, to, today, occurrenceContext, includeTrainingOrigins = false }) {
  const days = daysBetween(from, to) + 1;
  const prior = { from: addDays(from, -days), to: addDays(from, -1) };
  const compareClosed = to < today;
  const source = readWorkoutRange(profile, { from: compareClosed ? prior.from : from, to }, { analytics: true, includeTrainingOrigins });
  const options = { today, weekStart: profile?.weekStart === 0 ? 0 : 1 };
  const current = aggregate(source.list.filter(row => row.d >= from), { from, to }, source, options);
  const previous = compareClosed
    ? aggregate(source.list.filter(row => row.d < from), prior, source, { ...options, includeSeries: false })
    : null;
  const comparison = previous
    ? compare(current, previous)
    : { status: 'open-period', range: { ...prior, days, open: false }, metrics: {} };
  current.trainingLoad.comparison = compareTrainingLoad(current.trainingLoad, previous?.trainingLoad, comparison.range);
  return { version: ANALYTICS_VERSION, loadUnit: 'kg', recordedUnit: source.recordedUnit, source: 'synced-workouts',
    ...current, comparison,
    ...(occurrenceContext ? { adherence: adherenceForRange(profile, { from, to, ...occurrenceContext }) } : {}) };
}
