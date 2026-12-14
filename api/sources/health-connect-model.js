import { amount, countDiscard, dateKey, shortText, time, timezone, UUID } from './healthsync-model.js';

const DAY = 86400e3;
export const ANDROID_SOURCE = 'android-health-connect';
export const ANDROID_SCOPES = ['workouts', 'recovery', 'activity', 'body', 'advanced'];
export const ANDROID_DEVICE_PREFIX = 'hc:';
const MAX_WINDOW = 30 * DAY;
export const ANDROID_RETENTION = 90 * DAY;

function metricSpec(scope, unit, bounds, shape, record, label, aggregation) {
  return { scope, unit, bounds, shape, record, label, aggregation, visibility: 'owner' };
}

// Contracted units from the Android adapter. Provider availability and delivery are independent.
export const healthConnectMetrics = {
  hrv_rmssd: metricSpec('recovery', 'ms', [1, 5000], 'point', 'HeartRateVariabilityRmssdRecord', 'HRV (RMSSD)', 'mean-by-origin'),
  resting_heart_rate: metricSpec('recovery', 'bpm', [1, 300], 'point', 'RestingHeartRateRecord', 'Resting heart rate', 'mean-by-origin'),
  respiratory_rate: metricSpec('recovery', 'count/min', [1, 120], 'point', 'RespiratoryRateRecord', 'Respiratory rate', 'mean-by-origin'),
  oxygen_saturation: metricSpec('recovery', 'percent', [0, 100], 'point', 'OxygenSaturationRecord', 'Oxygen saturation', 'mean-by-origin'),
  body_temperature: metricSpec('recovery', 'degC', [20, 50], 'point', 'BodyTemperatureRecord', 'Body temperature', 'none'),
  sleep_analysis: metricSpec('recovery', 's', [1, 36 * 3600], 'interval', 'SleepSessionRecord', 'Sleep episode and stages', 'elapsed-by-origin'),
  step_count: metricSpec('activity', 'count', [0, 300000], 'interval', 'StepsRecord', 'Steps', 'platform-deduplicated'),
  distance: metricSpec('activity', 'm', [0, 1000000], 'interval', 'DistanceRecord', 'Distance', 'platform-deduplicated'),
  active_energy: metricSpec('activity', 'kcal', [0, 30000], 'interval', 'ActiveCaloriesBurnedRecord', 'Active energy', 'platform-deduplicated'),
  total_energy: metricSpec('activity', 'kcal', [0, 30000], 'interval', 'TotalCaloriesBurnedRecord', 'Total energy', 'platform-deduplicated'),
  elevation_gain: metricSpec('activity', 'm', [0, 20000], 'interval', 'ElevationGainedRecord', 'Elevation gain', 'platform-deduplicated'),
  floors_climbed: metricSpec('activity', 'count', [0, 10000], 'interval', 'FloorsClimbedRecord', 'Floors climbed', 'platform-deduplicated'),
  body_mass: metricSpec('body', 'kg', [1, 1000], 'point', 'WeightRecord', 'Body mass', 'latest-by-origin'),
  height: metricSpec('body', 'm', [0.2, 3], 'point', 'HeightRecord', 'Height', 'latest-by-origin'),
  body_fat: metricSpec('body', 'percent', [0, 100], 'point', 'BodyFatRecord', 'Body fat', 'latest-by-origin'),
  lean_body_mass: metricSpec('body', 'kg', [0.1, 1000], 'point', 'LeanBodyMassRecord', 'Lean body mass', 'latest-by-origin'),
  bone_mass: metricSpec('body', 'kg', [0.1, 100], 'point', 'BoneMassRecord', 'Bone mass', 'latest-by-origin'),
  body_water_mass: metricSpec('body', 'kg', [0.1, 1000], 'point', 'BodyWaterMassRecord', 'Body water mass', 'latest-by-origin'),
  basal_metabolic_rate: metricSpec('body', 'kcal/day', [0, 12000], 'point', 'BasalMetabolicRateRecord', 'Basal metabolic rate', 'latest-by-origin'),
  heart_rate: metricSpec('advanced', 'bpm', [1, 300], 'series', 'HeartRateRecord', 'Heart rate', 'none'),
  speed: metricSpec('advanced', 'm/s', [0, 100], 'series', 'SpeedRecord', 'Speed', 'none'),
  power: metricSpec('advanced', 'W', [0, 9000], 'series', 'PowerRecord', 'Power', 'none'),
  steps_cadence: metricSpec('advanced', 'count/min', [0, 400], 'series', 'StepsCadenceRecord', 'Step cadence', 'none'),
  cycling_cadence: metricSpec('advanced', 'count/min', [0, 400], 'series', 'CyclingPedalingCadenceRecord', 'Cycling cadence', 'none'),
  vo2_max: metricSpec('advanced', 'mL/kg/min', [1, 100], 'point', 'Vo2MaxRecord', 'VO₂ max', 'none'),
};

const originPattern = /^[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)+$/;
const ownOrigin = 'ch.duartesantos.opengym';
const sleepStages = new Set(['unknown', 'awake', 'sleeping', 'out_of_bed', 'light', 'deep', 'rem', 'awake_in_bed']);
const sports = new Set(['run', 'walk', 'ride', 'swim', 'hike', 'strength', 'hybrid', 'row', 'ski',
  'gym', 'football', 'racket', 'ball', 'climb', 'fight', 'yoga', 'dance', 'other']);

function androidId(item, device) {
  const id = typeof item?.id === 'string' && /^healthconnect:([a-f0-9-]{36})$/i.exec(item.id);
  if (!id || !UUID.test(id[1])) return null;
  return 'healthconnect:' + device + ':' + id[1].toLowerCase();
}

function identity(item, { device, zone, from, to, updated }) {
  const id = androidId(item, device);
  const origin = shortText(item?.data_origin, 150);
  const start = time(item?.start_at), end = time(item?.end_at), modified = time(item?.modified_at);
  if (!id || !origin || !originPattern.test(origin) || !(start >= from && end <= to && end >= start) ||
      !Number.isFinite(modified) || modified > updated + DAY) return 'invalid_record_identity_or_interval';
  if (origin === ownOrigin || origin.startsWith(ownOrigin + '.')) return 'own_origin';
  const offset = offsetMinutes => Number.isInteger(offsetMinutes) ? amount(offsetMinutes, -1080, 1080) : undefined;
  const offsetStart = offset(item.start_offset_minutes), offsetEnd = offset(item.end_offset_minutes);
  return {
    id, externalId: 'healthconnect:' + id.split(':').at(-1), sourceBundle: origin, sourceName: origin,
    start, end, modified, timezone: zone, startOffsetMinutes: offsetStart, endOffsetMinutes: offsetEnd,
    d: offsetStart === undefined ? dateKey(start, zone) : new Date(start + offsetStart * 60000).toISOString().slice(0, 10),
    manufacturer: shortText(item.device?.manufacturer, 80), deviceModel: shortText(item.device?.model, 80),
    recordingMethod: ['unknown', 'active', 'automatic', 'manual'].includes(item.recording_method)
      ? item.recording_method : undefined,
  };
}

function sleepDetails(item, base) {
  const stages = item.stages ?? [];
  if (!Array.isArray(stages) || stages.length > 256) return null;
  const result = [];
  let previous = base.start;
  for (const entry of stages) {
    const start = time(entry?.start_at), end = time(entry?.end_at);
    if (!(start >= previous && end > start && end <= base.end) || !sleepStages.has(entry.stage)) return null;
    result.push({ stage: entry.stage, start, end });
    previous = end;
  }
  return result;
}

function series(points, base, bounds) {
  if (!Array.isArray(points) || !points.length || points.length > 256) return null;
  const result = [];
  let previous = -Infinity;
  for (const entry of points) {
    const at = time(entry?.at), value = amount(entry?.value, ...bounds);
    if (!(at > previous && at >= base.start && at <= base.end) || value === undefined) return null;
    result.push({ at, value });
    previous = at;
  }
  return result;
}

function metric(item, base, scopes) {
  if (typeof item.type !== 'string' || !Object.hasOwn(healthConnectMetrics, item.type)) return 'unsupported_metric';
  const spec = healthConnectMetrics[item.type];
  if (!scopes.includes(spec.scope)) return 'scope_disabled';
  if (item.unit !== spec.unit) return 'invalid_unit';
  if ((spec.shape === 'point') !== (base.start === base.end)) return 'invalid_shape';
  if (spec.shape === 'series') {
    const samples = series(item.samples, base, spec.bounds);
    return samples ? { ...base, kind: 'metric', type: item.type, unit: spec.unit, shape: spec.shape, samples } : 'invalid_series';
  }
  const value = amount(item.value, ...spec.bounds);
  if (value === undefined || (item.type === 'step_count' && !Number.isInteger(value))) return 'invalid_value';
  const row = { ...base, kind: 'metric', type: item.type, unit: spec.unit, value, shape: spec.shape };
  if (row.type === 'hrv_rmssd') row.method = 'RMSSD';
  if (row.type === 'vo2_max' && Number.isInteger(item.measurement_method)) {
    row.method = amount(item.measurement_method, 0, 5);
  }
  if (row.type === 'sleep_analysis') {
    if (value !== (base.end - base.start) / 1000) return 'invalid_sleep';
    const stages = sleepDetails(item, base);
    if (!stages) return 'invalid_sleep';
    row.stages = stages;
    row.valueMeaning = 'elapsed';
  }
  return row;
}

function workoutDetails(entries, base, segment) {
  if (entries === undefined) return undefined;
  if (!Array.isArray(entries) || entries.length > 256) return null;
  const details = [];
  let previous = base.start;
  for (const entry of entries) {
    const start = time(entry?.start_at), end = time(entry?.end_at);
    if (!(start >= previous && end > start && end <= base.end)) return null;
    const meters = amount(entry.distance_meters, 0, 1000000);
    const type = Number.isInteger(entry.segment_type) ? amount(entry.segment_type, 0, 10000) : undefined;
    const reps = Number.isInteger(entry.repetitions) ? amount(entry.repetitions, 0, 100000) : undefined;
    if (segment && type === undefined) return null;
    if (!segment && entry.distance_meters != null && meters === undefined) return null;
    if (segment && entry.repetitions != null && reps === undefined) return null;
    details.push(segment ? { start, end, type, reps } : { start, end, meters });
    previous = end;
  }
  return details;
}

function workout(item, base, scopes) {
  if (!scopes.includes('workouts')) return 'scope_disabled';
  const activity = Number.isInteger(item.exercise_type) ? amount(item.exercise_type, 0, 10000) : undefined;
  const seconds = (base.end - base.start) / 1000;
  if (activity === undefined || seconds < 1 || seconds > 7 * 86400) return 'invalid_workout';
  const summary = {
    activeSeconds: [item.active_seconds, 0, seconds],
    movingSeconds: [item.moving_seconds, 0, seconds],
    meters: [item.distance_meters, 0, 1000000],
    kcal: [item.active_energy_kcal, 0, 30000],
    totalKcal: [item.total_energy_kcal, 0, 30000],
    minHr: [item.min_hr_bpm, 1, 300],
    avgHr: [item.avg_hr_bpm, 1, 300],
    maxHr: [item.max_hr_bpm, 1, 300],
    ascentMeters: [item.ascent_meters, 0, 20000],
    descentMeters: [item.descent_meters, 0, 20000],
  };
  const values = {};
  for (const [key, [input, min, max]] of Object.entries(summary)) {
    if (input == null) continue;
    const value = amount(input, min, max);
    if (value === undefined) return 'invalid_workout_summary';
    values[key] = value;
  }
  const { minHr, avgHr, maxHr } = values;
  if (minHr > avgHr || avgHr > maxHr || minHr > maxHr || values.kcal > values.totalKcal) return 'invalid_workout_summary';
  const laps = scopes.includes('advanced') ? workoutDetails(item.laps, base, false) : undefined;
  const segments = scopes.includes('advanced') ? workoutDetails(item.segments, base, true) : undefined;
  if (laps === null || segments === null) return 'invalid_workout_detail';
  return { ...base, kind: 'workout', activity: String(activity), sport: sports.has(item.sport) ? item.sport : 'other',
    subtype: shortText(item.subtype, 60), title: shortText(item.title, 150), seconds, elapsedSeconds: seconds,
    ...values, summaryMethod: Object.keys(values).length ? 'reported' : undefined,
    elapsedPaceSecondsPerKm: values.meters > 0 ? seconds * 1000 / values.meters : undefined, laps, segments };
}

export function normalizeHealthConnectBatch(body, scopes, device, now = Date.now()) {
  if (!body || body.schema_version !== 1 || body.source !== ANDROID_SOURCE || typeof body.device_id !== 'string' ||
      body.device_id.toLowerCase() !== device || typeof body.export_id !== 'string' || !UUID.test(body.export_id) ||
      typeof body.timezone !== 'string' || !/^[A-Za-z]/.test(body.timezone) || !timezone(body.timezone)) return null;
  const zone = body.timezone;
  const updated = time(body.generated_at), from = time(body.date_range?.start), to = time(body.date_range?.end);
  if (!(updated >= now - ANDROID_RETENTION && updated <= now + DAY &&
    from >= now - ANDROID_RETENTION && to >= from && to <= updated && to - from <= MAX_WINDOW)) return null;
  const { metrics = [], workouts = [], deletions = [] } = body;
  if (![metrics, workouts, deletions].every(Array.isArray) || metrics.length + workouts.length + deletions.length > 500) return null;
  const inputs = { metrics, workouts, deletions };
  const reconciliation = Object.fromEntries(Object.entries(inputs).map(([kind, items]) =>
    [kind, { submitted: items.length, accepted: 0, duplicates: 0, discarded: 0, reasons: {} }]));
  const rows = [];
  const changes = [];
  for (const [kind, items] of Object.entries(inputs)) {
    for (const item of items) {
      if (kind === 'deletions') {
        const id = androidId(item, device);
        if (id && (item.kind === 'workout' || (item.kind === 'metric' &&
            (item.type === undefined || (typeof item.type === 'string' && Object.hasOwn(healthConnectMetrics, item.type)))))) {
          changes.push({ id, kind: item.kind, type: item.type });
        }
        else countDiscard(reconciliation[kind], 'invalid_deletion');
        continue;
      }
      const base = identity(item, { device, zone, from, to, updated });
      const result = typeof base === 'string' ? base :
        kind === 'metrics' ? metric(item, base, scopes) : workout(item, base, scopes);
      if (typeof result === 'string') countDiscard(reconciliation[kind], result);
      else rows.push(result);
    }
  }
  return { device: ANDROID_DEVICE_PREFIX + device, exportId: body.export_id.toLowerCase(), updated, rows,
    deletions: changes, reconciliation, empty: metrics.length + workouts.length + deletions.length === 0 };
}
