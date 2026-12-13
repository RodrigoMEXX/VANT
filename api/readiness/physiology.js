import { atHour, clockAt, shiftDate } from './calendar.js';
import { normalizePhysiology } from './fusion.js';
import { median } from './training.js';

const protocols = new Set(['overnight', 'waking', 'apple-health-morning']);

// The source is server-side and must return only candidates still permitted for this athlete.
// No client-supplied physiology or proprietary recovery score enters the snapshot.
export function morningPhysiology(candidates, { athleteId, date, zone, now, firstSession, preferred = {} }) {
  const noon = atHour(date, 12, zone);
  const oldest = shiftDate(date, -28);
  const selected = {};
  const provenance = {};
  const missing = {};
  const seriesFor = new Map();
  const seen = new Set();
  let sleep = null;
  for (const row of candidates) {
    if (!row || row.athleteId !== athleteId || row.valid !== true || !row.id || !row.provider) continue;
    if (Number.isFinite(row.ingestedAt) && row.ingestedAt > now) continue;
    const time = row.endAt ?? row.measuredAt;
    if (!Number.isFinite(time) || time <= 0 || time > now || time > 8.64e15) continue;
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
    provenance[metric] = {
      provider: series.provider, method: series.method, protocol: series.protocol, series: series.key,
      baseline: { center, mad, scale, n, mature: normalized.mature, dates: series.history, ids: baseline.map(x => x.ids) },
      ids: current.ids,
    };
  }
  if (sleep && sleep.time < noon) {
    selected.sleep = { score: sleep.value, directHigh: sleep.source === 'direct' && sleep.coverage === 'high' };
    provenance.sleep = { provider: sleep.provider, source: sleep.source, coverage: sleep.coverage, ids: [sleep.id] };
  } else missing.sleep = 'unavailable';
  return { selected, provenance, missing };
}
