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
  running: 'run', walking: 'walk', cycling: 'ride', swimming: 'swim', hiking: 'hike',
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
  if (!item || typeof item.type !== 'string' || !Object.hasOwn(metricSpecs, item.type)) return null;
  const [scope, unit, max] = metricSpecs[item.type];
  const value = amount(item.value, 0, max);
  if (!scopes.includes(scope) || item.unit !== unit || value === undefined) return null;
  const base = baseRecord(item, zone);
  if (!base) return null;
  const aggregate = base.id.match(/^healthkit:aggregate:([^:]+):(\d{4}-\d{2}-\d{2})$/);
  if (aggregate && aggregate[1] !== item.type) return null;
  const row = { ...base, kind: 'metric', type: item.type, value, unit };
  if (aggregate) Object.assign(row, { aggregation: 'day', d: aggregate[2] });
  if (row.type === 'hrv_sdnn') row.method = 'SDNN';
  if (row.type === 'sleep_analysis') {
    const stage = item.metadata?.sleep_stage;
    if (!stages.has(stage) || !(row.end > row.start) || row.end - row.start > 36 * 3600e3) return null;
    Object.assign(row, { stage, d: dateKey(row.end, zone), value: (row.end - row.start) / 1000 });
  }
  return row;
}

function workout(item, zone) {
  const base = baseRecord(item, zone);
  const activity = shortText(item?.activity_type, 80);
  const seconds = amount(item?.duration_seconds, 1, 7 * 86400);
  if (!base || !activity || seconds === undefined || !(base.end > base.start)) return null;
  const meters = amount(item.distance_meters, 0, 1000000);
  const meta = item.metadata;
  return { ...base, kind: 'workout', activity, sport: Object.hasOwn(sports, activity) ? sports[activity] : 'other', seconds, meters,
    kcal: amount(item.active_energy_kcal, 0, 30000),
    avgHr: detail(meta?.average_heart_rate_bpm, 1, 300), maxHr: detail(meta?.max_heart_rate_bpm, 1, 300),
    pace: meters > 0 ? seconds * 1000 / meters : undefined,
  };
}

export function normalizeBatch(body, scopes) {
  const { device_id: device, export_id: exportId, timezone: zone } = body;
  const updated = time(body.generated_at);
  const from = time(body.date_range?.start), to = time(body.date_range?.end);
  if (typeof device !== 'string' || !UUID.test(device) || typeof exportId !== 'string' || !UUID.test(exportId) ||
      ![1, 2].includes(body.schema_version) || body.source !== 'ios-healthkit' || !timezone(zone) ||
      !Number.isFinite(updated) || updated > Date.now() + DAY || !(to >= from)) return null;
  const { metrics = [], workouts = [], deletions = [] } = body;
  if (![metrics, workouts, deletions].every(Array.isArray) || metrics.length + workouts.length + deletions.length > 500) return null;
  return {
    device: device.toLowerCase(), exportId: exportId.toLowerCase(), updated,
    empty: metrics.length + workouts.length + deletions.length === 0,
    rows: [
      ...metrics.map(row => metric(row, zone, scopes)),
      ...(scopes.includes('workouts') ? workouts.map(row => workout(row, zone)) : []),
    ].filter(Boolean),
    deletions: deletions.flatMap(item => {
      const id = externalId(item?.id);
      return id && (item.kind === 'metric' || item.kind === 'workout') ? [{ id, kind: item.kind }] : [];
    }),
  };
}

// Boundaries are swept once per source; simultaneous detailed stages remain ambiguous.
function sleepDay(rows) {
  const sources = Map.groupBy(rows.filter(row => row.stage.startsWith('asleep_')), row => row.sourceBundle || row.sourceName || '');
  let best;
  for (const source of sources.values()) {
    const points = source.flatMap(row => [[row.start, row.stage, 1], [row.end, row.stage, -1]]).sort((a, b) => a[0] - b[0]);
    const active = new Map(), phases = {};
    let previous = points[0][0], seconds = 0;
    for (const [at, stage, op] of points) {
      const elapsed = (at - previous) / 1000;
      if (elapsed && active.size) {
        const detailed = Array.from(active.keys()).filter(key => key !== 'asleep_unspecified');
        const phase = detailed.length === 1 ? detailed[0] : 'asleep_unspecified';
        phases[phase] = (phases[phase] || 0) + elapsed;
        seconds += elapsed;
      }
      const n = (active.get(stage) || 0) + op;
      if (n) active.set(stage, n); else active.delete(stage);
      previous = at;
    }
    const detailed = seconds - (phases.asleep_unspecified || 0);
    const bestDetailed = best ? best.sleep - (best.phases.asleep_unspecified || 0) : 0;
    if (!best || seconds > best.sleep || (seconds === best.sleep && detailed > bestDetailed)) {
      best = { sleep: seconds, phases, sleepStart: points[0][0], sleepEnd: points.at(-1)[0] };
    }
  }
  return best;
}

export function dailyRecovery(rows) {
  const nights = [];
  const stageRows = rows.filter(row => row.type === 'sleep_analysis' && row.stage.startsWith('asleep_'));
  const bySource = Map.groupBy(stageRows, row => row.sourceBundle || row.sourceName || '');
  for (const source of bySource.values()) {
    let end = -Infinity;
    let cluster = [];
    for (const row of source.sort((a, b) => a.start - b.start)) {
      if (row.start - end > 2 * 3600e3) { if (cluster.length) nights.push(cluster); cluster = []; }
      cluster.push(row);
      end = Math.max(end, row.end);
    }
    if (cluster.length) nights.push(cluster);
  }
  const assigned = nights.flatMap(night => {
    const latest = night.reduce((last, row) => row.end > last.end ? row : last);
    return night.map(row => ({ ...row, d: latest.d }));
  });
  const measured = rows.filter(row => row.type !== 'sleep_analysis').concat(assigned);
  return Array.from(Map.groupBy(measured, row => row.d), ([d, day]) => {
    const mean = type => {
      const values = day.filter(row => row.type === type);
      const individuals = values.filter(row => row.aggregation !== 'day');
      if (individuals.length) return individuals.reduce((sum, row) => sum + row.value, 0) / individuals.length;
      return values[0]?.value;
    };
    return { d, hrv: mean('hrv_sdnn'), restingHr: mean('resting_heart_rate'), ...sleepDay(day.filter(row => row.type === 'sleep_analysis')) };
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
