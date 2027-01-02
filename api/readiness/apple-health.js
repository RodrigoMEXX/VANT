import { atHour, clockAt, shiftDate, validDate } from './calendar.js';
import { sleepEpisodes } from '../sources/healthsync-model.js';

const HOUR = 3_600_000;
const SLEEP_TARGET_SECONDS = 8 * 3600;

// Sleep contributes a duration-based estimate. Apple Health does not supply a VANT Sleep Score.
export function appleHealthCandidates(rows, { athleteId, zone, now, provider = 'Apple Health' }) {
  const available = rows.filter(row => row.end <= now && row.ingestedAt <= now);
  const mainSleep = new Map();
  for (const episode of sleepEpisodes(available)) {
    const day = clockAt(episode.sleepEnd, zone).date;
    if (episode.sleepEnd >= atHour(day, 12, zone) || episode.sleepStart >= atHour(day, 6, zone) ||
      episode.sleep < 3 * 3600) continue;
    const previous = mainSleep.get(day);
    if (!previous || episode.sleep > previous.sleep) mainSleep.set(day, episode);
  }

  const candidates = [];
  for (const episode of mainSleep.values()) {
    candidates.push({
      athleteId, provider, valid: true, id: episode.sleepStart + ':' + episode.sleepEnd,
      metric: 'sleep', kind: 'sleep-duration-estimate', protocol: 'main-sleep', source: 'estimated', coverage: 'medium',
      value: Math.min(100, 100 * episode.sleep / SLEEP_TARGET_SECONDS), durationMinutes: episode.sleep / 60, endAt: episode.sleepEnd,
    });
  }

  for (const row of available) {
    if (!row.device || !(row.sourceBundle || row.sourceName)) continue;
    const rmssd=provider==='Health Connect'&&row.type==='hrv_rmssd'&&row.unit==='ms';
    const hrv = (row.type === 'hrv_sdnn' && row.unit === 'ms')||rmssd;
    const rhr = row.type === 'resting_heart_rate' && row.unit === 'count/min';
    if (!hrv && !rhr) continue;
    if (row.aggregation === 'day') {
      if (hrv && !rmssd && validDate(row.d) && row.start === atHour(row.d, 0, zone) &&
        row.end >= atHour(shiftDate(row.d, 1), 0, zone) - 1000 &&
        row.end <= atHour(shiftDate(row.d, 1), 0, zone)) {
        candidates.push({
          athleteId, provider, valid: true, id: row.id, ingestedAt: row.ingestedAt,
          metric: 'hrv', method: 'sdnn', unit: 'ms', protocol: 'apple-health-daily-reference',
          referenceDay: row.d, referenceDevice: row.device, endAt: row.end, value: row.value,
        });
      }
      continue;
    }
    const day = clockAt(row.end, zone).date;
    const overnight = [mainSleep.get(day), mainSleep.get(clockAt(row.end + 12 * HOUR, zone).date)]
      .find(episode => episode && row.start >= episode.sleepStart && row.end <= episode.sleepEnd);
    // A dated morning sample is a separate series from sleep samples. The engine filters
    // readings taken after the first workout and requires seven comparable baseline days.
    if (!overnight && (row.start < atHour(day, 6, zone) || row.end >= atHour(day, 12, zone))) continue;
    candidates.push({
      athleteId, provider, valid: true, id: row.id, ingestedAt: row.ingestedAt,
      metric: hrv ? 'hrv' : 'rhr', method: hrv ? (rmssd?'rmssd':'sdnn') : 'resting-heart-rate', unit: hrv ? 'ms' : 'bpm',
      referenceDevice: row.device, series: JSON.stringify([row.device, row.sourceBundle || row.sourceName]),
      protocol: overnight ? 'overnight' : provider==='Health Connect'?'waking':'apple-health-morning', mainSleep: !!overnight,
      endAt: overnight?.sleepEnd ?? row.end, value: row.value,
    });
  }
  return candidates;
}
