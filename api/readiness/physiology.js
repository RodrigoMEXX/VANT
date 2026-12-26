import { atHour, clockAt, shiftDate } from './calendar.js';
import { normalizePhysiology } from './fusion.js';
import { median } from './training.js';

export const validManualMinutes = minutes => Number.isInteger(minutes) && minutes >= 0 && minutes <= 720 && minutes % 15 === 0;

export function manualSleepScore(minutes, priorMinutes, target = 480) {
  if (!validManualMinutes(minutes)) return null;
  const duration = Math.min(100, 100 * minutes / target);
  const prior = priorMinutes.filter(n => Number.isFinite(n) && n >= 0 && n <= 1440);
  const center = prior.length >= 4 ? median(prior) : null;
  const mad = center === null ? null : prior.reduce((sum,n) => sum + Math.abs(n-center),0) / prior.length;
  const regularity = mad === null ? null : Math.max(0,100*(1-mad/120));
  return { score: regularity === null ? duration : 0.8*duration+0.2*regularity, regularity, prior_nights: prior.length };
}

const protocols = new Set(['overnight', 'waking', 'apple-health-morning']);

// The source is server-side and must return only candidates still permitted for this athlete.
// No client-supplied physiology or proprietary recovery score enters the snapshot.
export function morningPhysiology(candidates, { athleteId, date, zone, now, firstSession, preferred = {} }) {
  const noon = atHour(date, 12, zone);
  const oldest = shiftDate(date, -28);
  const selected = {};
  const provenance = {};
  const missing = {};
  const dailySummaries = {};
  const seriesFor = new Map();
  const seen = new Set();
  const dailyReferences = new Map();
  const contextualSamples = new Map();
  let sleep = null, wearableSleep = null;
  for (const row of candidates) {
    if (!row || row.athleteId !== athleteId || row.valid !== true || !row.id || !row.provider) continue;
    if (Number.isFinite(row.ingestedAt) && row.ingestedAt > now) continue;
    const time = row.endAt ?? row.measuredAt;
    if (!Number.isFinite(time) || time <= 0 || time > now || time > 8.64e15) continue;
    if (row.protocol === 'apple-health-daily-reference') {
      const day = row.referenceDay;
      if (day < oldest || day >= date || !row.referenceDevice || !Number.isFinite(row.value) || row.value <= 0) continue;
      if (!dailyReferences.has(row.referenceDevice)) dailyReferences.set(row.referenceDevice, new Map());
      const days = dailyReferences.get(row.referenceDevice);
      const previous = days.get(day);
      if (!previous || time > previous.endAt || time === previous.endAt && String(row.id) < String(previous.id)) days.set(day, row);
      continue;
    }
    const clock = clockAt(time, zone);
    if (clock.date < oldest || clock.date > date || clock.time >= '12:00:00') continue;
    if (time >= firstSession(clock.date)) continue;
    if (row.metric === 'sleep') {
      const validSource = row.kind === 'vant-sleep-score' && ['manual', 'direct'].includes(row.source) ||
        row.kind === 'sleep-duration-estimate' && row.source === 'estimated';
      if (clock.date !== date || !validSource || row.protocol !== 'main-sleep' ||
          !['low', 'medium', 'high'].includes(row.coverage) ||
          !Number.isFinite(row.value) || row.value < 0 || row.value > 100) continue;
      if (!sleep || time > sleep.time || (time === sleep.time && String(row.id) < String(sleep.id))) sleep = { ...row, time };
      if (row.source !== 'manual' && (!wearableSleep || time > wearableSleep.time ||
        (time === wearableSleep.time && String(row.id) < String(wearableSleep.id)))) wearableSleep = { ...row, time };
      continue;
    }
    if (row.protocol === 'overnight' && row.mainSleep !== true) continue;
    if (!row.series || !protocols.has(row.protocol) || !Number.isFinite(row.value) || row.value <= 0) continue;
    if (row.metric === 'hrv' ? row.unit !== 'ms' || !['rmssd', 'sdnn'].includes(row.method)
      : row.metric !== 'rhr' || row.unit !== 'bpm' || row.method !== 'resting-heart-rate') continue;
    const key = JSON.stringify([row.metric, row.provider, row.series, row.method, row.protocol]);
    const identity = JSON.stringify([key, row.id]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (row.metric === 'hrv' && row.provider === 'Apple Health' && clock.date === date && row.referenceDevice) {
      if (!contextualSamples.has(key)) contextualSamples.set(key, []);
      contextualSamples.get(key).push(row);
    }
    if (!seriesFor.has(key)) seriesFor.set(key, { key, metric: row.metric, rows: new Map(), provider: row.provider, method: row.method, protocol: row.protocol });
    const series = seriesFor.get(key);
    if (!series.rows.has(clock.date)) series.rows.set(clock.date, []);
    series.rows.get(clock.date).push({ id: row.id, value: row.value, time, summary: row.dailySummary === true });
  }

  for (const metric of ['hrv', 'rhr']) {
    const available = [...seriesFor.values()].filter(s => s.metric === metric && s.rows.has(date)).map(s => {
      const history = [...s.rows.keys()].filter(d => d < date).sort();
      return { ...s, history };
    });
    available.sort((a, b) => (a.key === preferred[metric] ? -1 : b.key === preferred[metric] ? 1 : 0)
      || Number(b.history.length >= 7) - Number(a.history.length >= 7)
      || Number(b.protocol === 'overnight') - Number(a.protocol === 'overnight') || a.key.localeCompare(b.key));
    const series = available[0];
    if (!series || series.history.length < 7) {
      missing[metric] = series ? 'calibrating' : 'unavailable';
      continue;
    }
    const daily = day => {
      const rows = series.rows.get(day);
      const summary = rows.filter(r => r.summary).sort((a, b) => b.time - a.time || String(a.id).localeCompare(String(b.id)))[0];
      const chosen = summary ? [summary] : rows;
      return { value: median(chosen.map(r => r.value)), ids: chosen.map(r => String(r.id)).sort() };
    };
    const baseline = series.history.map(daily);
    const current = daily(date);
    const { center, mad, scale, n, ...normalized } = normalizePhysiology(metric, current.value, baseline.map(x => x.value));
    selected[metric] = normalized;
    // An observed daily median of one valid sample is still an observed summary;
    // only the value is shared, never the sample identifier, timing or source.
    dailySummaries[metric] = current.value;
    provenance[metric] = {
      provider: series.provider, method: series.method, protocol: series.protocol, series: series.key,
      baseline: { center, mad, scale, n, mature: normalized.mature, dates: series.history, ids: baseline.map(x => x.ids) },
      ids: current.ids,
    };
  }
  if (!selected.hrv && sleep) {
    // Full-day summaries are a contextual reference, never a nocturnal baseline.
    // Keep today on one watch and use references imported by the same device.
    const groups = [...contextualSamples].sort(([keyA, a], [keyB, b]) =>
      Number(b[0].mainSleep) - Number(a[0].mainSleep) || keyA.localeCompare(keyB));
    for (const [key, samples] of groups) {
      const history = [...(dailyReferences.get(samples[0].referenceDevice) || [])].sort(([a], [b]) => a.localeCompare(b));
      if (history.length < 7) continue;
      const { center, mad, scale, n, score } = normalizePhysiology('hrv', median(samples.map(row => row.value)),
        history.map(([, row]) => row.value));
      selected.hrv = { score, mature: false, flags: [] };
      provenance.hrv = {
        provider: samples[0].provider, method: 'sdnn', protocol: 'apple-health-daily-context',
        series: key, source: 'estimated',
        baseline: { center, mad, scale, n, mature: false, dates: history.map(([day]) => day), ids: history.map(([, row]) => row.id) },
        ids: [...new Set(samples.map(row => row.id))].sort(),
      };
      delete missing.hrv;
      break;
    }
  }

  if (sleep && sleep.time < noon) {
    selected.sleep = { score: sleep.value, directHigh: sleep.source === 'direct' && sleep.coverage === 'high' };
    provenance.sleep = { provider: sleep.provider, source: sleep.source, coverage: sleep.coverage, ids: [sleep.id] };
  } else missing.sleep = 'unavailable';
  const observation = row => row ? {
    score: row.value, kind:row.kind, source: row.source, provider: row.provider, coverage: row.coverage,
    duration_minutes: Number.isFinite(row.durationMinutes) && row.durationMinutes >= 0 && row.durationMinutes <= 1440 ? row.durationMinutes : null,
    observed_at: new Date(row.time).toISOString(), directHigh: row.source === 'direct' && row.coverage === 'high',
  } : null;
  return { selected, provenance, missing, dailySummaries, wearableSleep: observation(wearableSleep), sleepObservation: observation(sleep) };
}
