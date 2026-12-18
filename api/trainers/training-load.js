import { addDays } from './projections.js';

export const TRAINING_LOAD_VERSION = '1.0.0';
const round = value => Math.round(value * 1000) / 1000;
const bucket = () => ({ sum: 0, rpeSum: 0, recorded: 0, evaluated: 0, withDuration: 0, observed: 0 });

function observe(target, row) {
  target.recorded++;
  if (row.durationSeconds !== null) target.withDuration++;
  if (row.rpe !== null) {
    target.evaluated++;
    target.rpeSum += row.rpe;
  }
  if (row.sessionTrainingLoad !== null) {
    target.observed++;
    target.sum += row.sessionTrainingLoad;
  }
}

function summarize(b) {
  return {
    load: b.observed ? round(b.sum) : null,
    averageRpe: b.evaluated ? round(b.rpeSum / b.evaluated) : null,
    recorded: b.recorded,
    evaluated: b.evaluated,
    withDuration: b.withDuration,
    observed: b.observed,
    coverage: b.recorded ? round(b.observed / b.recorded) : null,
    status: !b.recorded ? 'empty' : b.observed === b.recorded ? 'complete' : b.observed ? 'subtotal' : 'insufficient',
  };
}

function modality(entries) {
  const modes = new Set();
  for (const entry of entries) for (const row of entry.rows) {
    if (!row.doses.some(dose => dose.done === true)) continue;
    if (row.mode === 'cardio' || (row.mode === 'distance' && entry.equipment === 'cardio')) modes.add('cardio');
    else if (row.mode === 'reps' && !entry.completionOnly && entry.equipment && entry.equipment !== 'cardio') modes.add('strength');
    else return 'unknown';
  }
  if (modes.size === 2) return 'mixed';
  return modes.values().next().value || 'unknown';
}

export function aggregateTrainingLoad(rows, range, { duration, weekFor, source, includeSeries }) {
  const total = bucket();
  const origins = new Map();
  const days = new Map(), weeks = new Map(), modalities = new Map();
  const sessions = [];
  const seen = new Set();
  for (const workout of rows) {
    // Explicit id, date and start distinguish a replay from two historical records with a shared
    // legacy id. Rows without an explicit identity remain separate.
    if (workout.id && workout.start !== null) {
      const identity = JSON.stringify([workout.id, workout.d, workout.start]);
      if (seen.has(identity)) continue;
      seen.add(identity);
    }
    const seconds = workout.durationUnverified ? null : duration(workout);
    const report = workout.sessionRpe;
    const load = report && seconds !== null ? seconds / 60 * report.value : null;
    const row = { historyKey: workout.historyKey, date: workout.d, start: workout.start, name: workout.name,
      partial: workout.partial, modality: includeSeries ? modality(workout.analyticsEntries) : 'unknown',
      durationSeconds: seconds, rpe: report?.value ?? null, recordedAt: report?.recordedAt ?? null,
      source: report?.source ?? null, sessionTrainingLoad: load };
    observe(total, row);
    if (!includeSeries) continue;
    if (workout.trainingOrigin) {
      if (!origins.has(workout.trainingOrigin)) origins.set(workout.trainingOrigin, bucket());
      observe(origins.get(workout.trainingOrigin), row);
    }
    for (const [map, key] of [[days, row.date], [weeks, weekFor(row.date)], [modalities, row.modality]]) {
      if (!map.has(key)) map.set(key, bucket());
      observe(map.get(key), row);
    }
    sessions.push({ ...row, sessionTrainingLoad: load === null ? null : round(load) });
  }
  const summaries = summarize(total);
  const sourceStatus = source.coverage.status;
  if (sourceStatus === 'unavailable' || source.coverage.undatedRecords > 0) {
    summaries.status = sourceStatus === 'unavailable' ? 'unavailable'
      : summaries.observed ? 'subtotal' : 'insufficient';
  }
  const daily = [], weekly = [];
  if (includeSeries && sourceStatus !== 'unavailable') {
    for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
      daily.push({ from: date, to: date, ...summarize(days.get(date) || bucket()) });
    }
    for (let week = weekFor(range.from); week <= range.to; week = addDays(week, 7)) {
      const end = addDays(week, 6);
      weekly.push({ from: week < range.from ? range.from : week, to: end > range.to ? range.to : end,
        ...summarize(weeks.get(week) || bucket()) });
    }
  }
  return {
    version: TRAINING_LOAD_VERSION, unit: 'AU', ...summaries, undated: source.coverage.undatedRecords,
    daily, weekly, modalities: [...modalities].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([id, value]) => ({ id, ...summarize(value) })),
    ...(origins.size ? { origins: Object.fromEntries([...origins].map(([id, values]) => [id, summarize(values)])) } : {}),
    sessions,
  };
}

export function compareTrainingLoad(current, previous, range) {
  if (!previous) return { status: 'open-period', range };
  if (current.status !== 'complete' || previous.status !== 'complete') return { status: 'insufficient', range };
  const delta = current.load - previous.load;
  return { status: 'available', range, previous: previous.load, delta: round(delta),
    percent: previous.load > 0 ? round(100 * delta / previous.load) : null };
}
