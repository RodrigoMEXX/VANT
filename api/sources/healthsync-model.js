const DAY = 86400e3;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const dayFormatters = new Map();

export const SCOPES = ['workouts', 'recovery', 'activity', 'body', 'advanced'];
export const metricSpecs = {
  hrv_sdnn: ['recovery', 'ms', 5000],
  resting_heart_rate: ['recovery', 'count/min', 300],
  sleep_analysis: ['recovery', 'seconds', 36 * 3600],
  step_count: ['activity', 'count', 300000],
  apple_exercise_time: ['activity', 'minutes', 1440],
  active_energy: ['activity', 'kcal', 20000],
  respiratory_rate: ['recovery', 'count/min', 120],
  body_mass: ['body', 'kg', 1000],
  heart_rate: ['advanced', 'count/min', 300],
  running_power: ['advanced', 'W', 9000],
  cycling_power: ['advanced', 'W', 9000],
  cycling_cadence: ['advanced', 'count/min', 400],
  running_speed: ['advanced', 'm/s', 100],
  apple_sleeping_wrist_temperature: ['advanced', 'degC', 60],
  oxygen_saturation: ['advanced', 'percent', 100],
};

function time(value) {
  if (typeof value !== 'string' || !TIMESTAMP.test(value)) return NaN;
  const day = new Date(value.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return NaN;
  return Date.parse(value);
}
function timezone(zone) {
  if (typeof zone !== 'string' || zone.length > 64) return false;
  if (!dayFormatters.has(zone)) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
      if (dayFormatters.size >= 64) dayFormatters.clear();
      dayFormatters.set(zone, formatter);
    } catch { return false; }
  }
  return true;
}
const dateKey = (ts, zone) => dayFormatters.get(zone).format(ts);
const amount = (value, min, max) => typeof value === 'number' && value >= min && value <= max ? value : undefined;
const detail = (value, min, max) => amount(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value, min, max);
const shortText = (value, max) => typeof value === 'string' && value.length <= max && value.trim() && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : undefined;
function externalId(value) {
  if (typeof value !== 'string' || value.length > 100 || !value.startsWith('healthkit:')) return null;
  if (UUID.test(value.slice(10))) return value.toLowerCase();
  const aggregate = /^healthkit:aggregate:(\w+):\d{4}-\d{2}-\d{2}$/.exec(value);
  return aggregate && Object.hasOwn(metricSpecs, aggregate[1]) ? value : null;
}
const stages = new Set(['in_bed', 'awake', 'asleep_unspecified', 'asleep_core', 'asleep_deep', 'asleep_rem']);
const sports = {
  running: 'run', walking: 'walk', cycling: 'ride', swimming: 'swim', hiking: 'hike', rowing: 'row',
  traditionalStrengthTraining: 'strength', functionalStrengthTraining: 'strength',
  highIntensityIntervalTraining: 'hybrid', crossTraining: 'hybrid',
};

function baseRecord(item, zone) {
  const start = time(item?.start_at), end = time(item?.end_at), id = externalId(item?.id);
  if (!id || !Number.isFinite(start) || !(end >= start)) return null;
  return { id, start, end, timezone: zone, d: dateKey(start, zone),
    sourceName: shortText(item.source_name, 100), sourceBundle: shortText(item.source_bundle_id, 120) };
}

function metric(item, zone, scopes) {
  if (!item || typeof item.type !== 'string') return 'invalid_metric';
  if (!Object.hasOwn(metricSpecs, item.type)) return 'unsupported_metric';
  const [scope, unit, max] = metricSpecs[item.type];
  if (!scopes.includes(scope)) return 'scope_disabled';
  if (item.unit !== unit) return 'invalid_unit';
  const value = amount(item.value, 0, max);
  if (value === undefined ||
      (value === 0 && ['hrv_sdnn', 'resting_heart_rate', 'heart_rate', 'respiratory_rate', 'body_mass'].includes(item.type))) {
    return 'invalid_value';
  }
  const base = baseRecord(item, zone);
  if (!base) return 'invalid_record_identity_or_interval';
  const aggregate = base.id.match(/^healthkit:aggregate:([^:]+):(\d{4}-\d{2}-\d{2})$/);
  if (aggregate && (aggregate[1] !== item.type || !Number.isFinite(time(aggregate[2] + 'T00:00:00Z')))) return 'invalid_aggregate';
  const row = { ...base, kind: 'metric', type: item.type, value, unit };
  if (aggregate) Object.assign(row, { aggregation: 'day', d: aggregate[2] });
  if (row.type === 'hrv_sdnn') row.method = 'SDNN';
  if (row.type === 'sleep_analysis') {
    const stage = item.metadata?.sleep_stage;
    if (!stages.has(stage) || !(row.end > row.start) || row.end - row.start > 36 * 3600e3) return 'invalid_sleep';
    Object.assign(row, { stage, d: dateKey(row.end, zone), value: (row.end - row.start) / 1000 });
  }
  return row;
}

function workout(item, zone) {
  const base = baseRecord(item, zone);
  const activity = shortText(item?.activity_type, 80);
  const seconds = amount(item?.duration_seconds, 1, 7 * 86400);
  if (!base || base.id.startsWith('healthkit:aggregate:') || !activity || seconds === undefined || !(base.end > base.start)) return 'invalid_workout';
  const meters = amount(item.distance_meters, 0, 1000000);
  const meta = item.metadata;
  return { ...base, kind: 'workout', activity, sport: Object.hasOwn(sports, activity) ? sports[activity] : 'other', seconds, meters,
    kcal: amount(item.active_energy_kcal, 0, 30000),
    avgHr: detail(meta?.average_heart_rate_bpm, 1, 300), maxHr: detail(meta?.max_heart_rate_bpm, 1, 300),
    pace: meters > 0 ? seconds * 1000 / meters : undefined,
  };
}

export function countDiscard(counts, reason) {
  counts.discarded++;
  counts.reasons[reason] = (counts.reasons[reason] || 0) + 1;
}

export function normalizeBatch(body, scopes) {
  if (!body || typeof body !== 'object') return null;
  const { device_id: device, export_id: exportId, timezone: zone } = body;
  const updated = time(body.generated_at);
  const from = time(body.date_range?.start), to = time(body.date_range?.end);
  if (typeof device !== 'string' || !UUID.test(device) || typeof exportId !== 'string' || !UUID.test(exportId) ||
      ![1, 2].includes(body.schema_version) || body.source !== 'ios-healthkit' || !timezone(zone) ||
      !Number.isFinite(updated) || updated > Date.now() + DAY || !(to >= from)) return null;
  const { metrics = [], workouts = [], deletions = [] } = body;
  if (![metrics, workouts, deletions].every(Array.isArray) || metrics.length + workouts.length + deletions.length > 500) return null;
  const reconciliation = Object.fromEntries(Object.entries({ metrics, workouts, deletions }).map(([kind, inputs]) =>
    [kind, { submitted: inputs.length, accepted: 0, duplicates: 0, discarded: 0, reasons: {} }]));
  const rows = [];
  for (const [kind, inputs] of Object.entries({ metrics, workouts })) {
    for (const item of inputs) {
      const result = kind === 'metrics' ? metric(item, zone, scopes)
        : scopes.includes('workouts') ? workout(item, zone) : 'scope_disabled';
      if (typeof result === 'string') countDiscard(reconciliation[kind], result);
      else rows.push(result);
    }
  }
  const validDeletions = [];
  for (const item of deletions) {
    const id = externalId(item?.id);
    if (id && (item.kind === 'metric' || item.kind === 'workout')) validDeletions.push({ id, kind: item.kind });
    else countDiscard(reconciliation.deletions, 'invalid_deletion');
  }
  return {
    device: device.toLowerCase(), exportId: exportId.toLowerCase(), updated,
    empty: metrics.length + workouts.length + deletions.length === 0,
    rows, deletions: validDeletions, reconciliation,
  };
}

// Count each elapsed slice once. Keep a known phase when sources agree or only one is detailed.
function summarizeSleepEpisode(rows) {
  const points = rows.flatMap(row => [[row.start, row.stage, 1], [row.end, row.stage, -1]])
    .sort((a, b) => a[0] - b[0]);
  const active = new Map(), phases = {};
  let previous = points[0][0], seconds = 0;
  for (const [at, stage, change] of points) {
    const elapsed = (at - previous) / 1000;
    if (elapsed && active.size) {
      const detailed = [...active.keys()].filter(key => key !== 'asleep_unspecified');
      const phase = detailed.length === 1 ? detailed[0] : 'asleep_unspecified';
      phases[phase] = (phases[phase] || 0) + elapsed;
      seconds += elapsed;
    }
    const count = (active.get(stage) || 0) + change;
    if (count) active.set(stage, count); else active.delete(stage);
    previous = at;
  }
  // If two sources agree on the end, use the dated detailed sample before an unspecified one.
  const wake = rows.reduce((latest, row) => row.end > latest.end ||
    (row.end === latest.end && latest.stage === 'asleep_unspecified' && row.stage !== latest.stage) ? row : latest);
  return { sleep: seconds, phases, sleepStart: points[0][0], sleepEnd: wake.end, wakeDay: wake.d };
}

export function sleepEpisodes(rows) {
  // Cluster in absolute time, even if two sources reported a different local day.
  const nights = [];
  const stages = rows.filter(row => row.type === 'sleep_analysis' && row.stage.startsWith('asleep_'));
  let cluster = [];
  let end = -Infinity;
  for (const row of stages.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))) {
    if (row.start - end > 2 * 3600e3 && cluster.length) { nights.push(cluster); cluster = []; }
    cluster.push(row);
    end = Math.max(end, row.end);
  }
  if (cluster.length) nights.push(cluster);
  return nights.map(summarizeSleepEpisode);
}

export function dailyRecovery(rows) {
  const measured = Map.groupBy(rows.filter(row => row.type !== 'sleep_analysis'), row => row.d);
  const sleepDays = new Map();
  for (const { wakeDay, ...episode } of sleepEpisodes(rows)) {
    const daySleep = sleepDays.get(wakeDay);
    if (!daySleep) {
      sleepDays.set(wakeDay, episode);
      continue;
    }
    daySleep.sleep += episode.sleep;
    daySleep.sleepEnd = episode.sleepEnd;
    for (const [phase, seconds] of Object.entries(episode.phases)) {
      daySleep.phases[phase] = (daySleep.phases[phase] || 0) + seconds;
    }
  }
  const days = new Set([...measured.keys(), ...sleepDays.keys()]);
  return Array.from(days, d => {
    const day = measured.get(d) || [];
    const mean = type => {
      const values = day.filter(row => row.type === type && row.value > 0);
      const individuals = values.filter(row => row.aggregation !== 'day');
      if (individuals.length) {
        const unique = new Map(individuals.map(row => [JSON.stringify([row.start, row.end, row.value]), row.value]));
        return Array.from(unique.values()).reduce((sum, value) => sum + value, 0) / unique.size;
      }
      return values[0]?.value;
    };
    return { d, hrv: mean('hrv_sdnn'), hrvRmssd:mean('hrv_rmssd'), restingHr: mean('resting_heart_rate'), respiratoryRate: mean('respiratory_rate'), ...sleepDays.get(d) };
  }).sort((a, b) => a.d.localeCompare(b.d));
}

export function recoveryBaseline(daily, through, length = 28) {
  const begin = new Date(Date.parse(through) - length * DAY).toISOString().slice(0, 10);
  const history = daily.filter(row => row.d >= begin && row.d < through);
  return Object.fromEntries(['hrv', 'restingHr', 'sleep'].map(key => {
    const values = history.flatMap(row => row[key] == null ? [] : [row[key]]);
    return [key, { days: values.length, average: values.length >= 7
      ? values.reduce((sum, value) => sum + value, 0) / values.length : null }];
  }));
}
