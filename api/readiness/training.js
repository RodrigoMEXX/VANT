import { reportedWorkoutDuration } from '../trainers/workout-history.js';
import { sessionRpeOf } from '../trainers/session-rpe.js';
import { clockAt, shiftDate, validDate, weekday, weekOf } from './calendar.js';
import { CONFIG, coverageState, demandIndex, referenceLoad, residualFatigue, scoreFromFatigue, sessionLoad } from './lite.js';

const MINUTE = 60_000;
const WINDOW = CONFIG.windowHours * 60 * MINUTE;
const records = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
const duration = v => Number.isFinite(v) && v > 0;
const rpe = v => Number.isFinite(v) && v >= 0 && v <= 10;
const timestamp = v => Number.isFinite(v) && v > 0 && v <= 8.64e15;
const routineIds = w => Array.isArray(w.routineIds) ? w.routineIds.filter(x => typeof x === 'string') : typeof w.routineId === 'string' ? [w.routineId] : [];
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

function completedSessions(state) {
  const byId = new Map();
  for (const w of records(state.workouts)) {
    const id = String(w.id ?? `${w.d}|${w.start}`);
    if (!byId.has(id) || (w._ts || 0) > (byId.get(id)._ts || 0)) byId.set(id, w);
  }
  const workouts = [...byId].map(([id, w]) => {
    const ids = routineIds(w);
    const start = timestamp(w.start) ? w.start : null;
    const realEnd = timestamp(w.end) ? w.end : null;
    const reportedMinutes = reportedWorkoutDuration(w);
    const timedEnd = start !== null && duration(w.durationMin) && timestamp(start + w.durationMin * MINUTE)
      ? start + w.durationMin * MINUTE : null;
    const end = realEnd ?? timedEnd;
    return {
      id, ids, day: w.d, start, end, endSource: realEnd === null || w.completionTimeEstimated ? 'estimated' : 'reported',
      minutes: reportedMinutes ?? (start !== null && realEnd !== null && realEnd > start ? (realEnd - start) / MINUTE : w.durationMin),
      prescribedMinutes: w.prescribedDurationMin,
      reportedRpe: sessionRpeOf(w.sessionRpe)?.value ?? w.sessionRpe, prescribedRpe: w.prescribedSessionRpe,
      group: ids.length ? JSON.stringify([...new Set(ids)].sort()) : null,
    };
  });
  const intervals = new Set(workouts.filter(w => w.start !== null && w.end !== null).map(w => `${w.start}|${w.end}`));
  // Exact duplicate intervals must not be order-dependent: prefer a real RPE, then
  // a manual observation, then the most recent edit / stable identity.
  const activityEntries=Object.entries(state.activities||{}).sort(([idA,a],[idB,b])=>
    Number(rpe(sessionRpeOf(b?.sessionRpe)?.value ?? b?.sessionRpe))-Number(rpe(sessionRpeOf(a?.sessionRpe)?.value ?? a?.sessionRpe)) ||
    Number(b?.src==='manual')-Number(a?.src==='manual') || (b?._ts||0)-(a?._ts||0) || idA.localeCompare(idB));
  for (const [id, a] of activityEntries) {
    if (!a || !validDate(a.d) || !duration(a.min) || typeof a.sport !== 'string') continue;
    const start = timestamp(a.at) ? a.at : null;
    const end = start !== null && timestamp(start + a.min * MINUTE) ? start + a.min * MINUTE : null;
    // Exact matching intervals identify the same local workout. Native import already excludes
    // its own origin and overlapping logged sessions.
    if (start !== null && end !== null) {
      const interval = `${start}|${end}`;
      if (intervals.has(interval)) continue;
      intervals.add(interval);
    }
    workouts.push({
      id: 'activity:' + id, ids: [], day: a.d, start, end, endSource: 'estimated',
      minutes: a.min, reportedRpe: sessionRpeOf(a.sessionRpe)?.value ?? a.sessionRpe, group: 'sport:' + a.sport,
      activitySource: a.src || 'unknown', sport: a.sport, meters: Number.isFinite(a.km) ? a.km * 1000 : null,
    });
  }
  return workouts;
}

// Only recorded completion is usable. A date without a defensible time still contributes to
// coverage as unknown. The stamped edit time is never treated as a completion time.
export function trainingFrom(state, zone) {
  const days = new Map();
  const comparable = new Map();
  const sessions = completedSessions(state);
  const firstByDay = new Map();
  for (const session of sessions) {
    const startDay = session.start === null ? session.day : clockAt(session.start, zone).date;
    const start = session.start ?? 0;
    firstByDay.set(startDay, Math.min(firstByDay.get(startDay) ?? Infinity, start));
    const day = session.end === null ? session.day : clockAt(session.end, zone).date;
    if (!validDate(day)) continue;
    session.day = day;
    if (session.start !== null && session.end !== null && startDay < day) firstByDay.set(day, 0);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(session);
    if (session.group && session.end !== null && rpe(session.reportedRpe)) {
      if (!comparable.has(session.group)) comparable.set(session.group, []);
      comparable.get(session.group).push(session);
    }
  }
  const known = new Set(records(state.routines).map(r => r.id));
  const planFor = date => {
    const override = state.dayPlan?.[date];
    if (override === 'rest') return [];
    if (known.has(override)) return [override];
    // An unpinned floating queue has no historical day assignment.
    const floating = date >= state.queue?.startsOn && Array.isArray(state.queue?.ids) ? state.queue.ids : [];
    return [].concat(state.week?.[weekday(date)] || []).filter(id => known.has(id) && !floating.includes(id));
  };

  function loadOf(s) {
    const minutes = duration(s.minutes) ? s.minutes : s.prescribedMinutes;
    const durationSource = duration(s.minutes) ? 'reported' : duration(minutes) ? 'prescribed' : 'unknown';
    let intensity = s.reportedRpe;
    let intensitySource = 'reported';
    if (!rpe(intensity)) {
      intensity = s.prescribedRpe;
      intensitySource = 'prescribed';
    }
    if (!rpe(intensity)) {
      const since = shiftDate(s.day, -28);
      const history = (comparable.get(s.group) || [])
        .filter(w => w.day >= since && w.end < s.end).map(w => w.reportedRpe);
      intensity = history.length >= 3 ? median(history) : null;
      intensitySource = rpe(intensity) ? 'historical' : 'unknown';
    }
    const load = s.end === null ? null : sessionLoad(minutes, intensity);
    return {
      id: s.id, completedAtMs: s.end, load,
      source: load === null ? 'unknown' : intensitySource === 'historical' ? 'historical'
        : durationSource === 'prescribed' || intensitySource === 'prescribed' ? 'prescribed'
          : s.endSource === 'estimated' ? 'estimated' : 'reported',
      durationSource, intensitySource, timeSource: s.end === null ? 'unknown' : s.endSource,
    };
  }

  const loads = new Map();
  const forDay = date => {
    if (!loads.has(date)) loads.set(date, (days.get(date) || []).map(loadOf));
    return loads.get(date);
  };
  function coverage(date) {
    const daily = forDay(date);
    const completed = new Set((days.get(date) || []).flatMap(w => w.ids));
    const planned = planFor(date);
    if (!daily.length && state.dayNotes?.[date]?.tag === 'rest') return 'rest';
    if (!daily.length || daily.some(s => s.load === null) || planned.some(id => !completed.has(id))) return 'unknown';
    return 'active';
  }
  function weekly(monday, previousK) {
    const daily = [];
    for (let i = 28; i >= 1; i--) {
      const date = shiftDate(monday, -i);
      if (coverage(date) === 'active') daily.push(forDay(date).reduce((sum, s) => sum + s.load, 0));
    }
    return referenceLoad(daily, previousK);
  }
  const earliestTraining = [...days.keys()].sort().find(date => forDay(date).some(s => s.load !== null));
  function recoverReference(week, knownWeek, frozenWeeks) {
    // Only a Monday whose prior 28 days include recorded training can calibrate.
    const candidates = new Map();
    const oldest = knownWeek ? shiftDate(knownWeek, -21) : null;
    for (const date of days.keys()) {
      if (date >= week || oldest && date < oldest || coverage(date) !== 'active' || !forDay(date).some(s => s.load > 0)) continue;
      for (let i = 1; i <= 4; i++) {
        const monday = shiftDate(weekOf(date), 7 * i);
        if (monday < week && (!knownWeek || monday > knownWeek) && !Object.hasOwn(frozenWeeks, monday)) {
          candidates.set(monday, (candidates.get(monday) ?? 0) + 1);
        }
      }
    }
    const eligible = [...candidates].filter(([, count]) => count >= 10).map(([monday]) => monday);
    for (const monday of eligible.sort().reverse()) {
      const ref = weekly(monday);
      if (!ref.provisional) return { monday, ref };
    }
    return null;
  }
  function evaluate(date, cutoff, reference) {
    const dayStates = Array.from({ length: 7 }, (_, i) => coverage(shiftDate(date, i - 7)));
    const relevant = [];
    for (let i = 15; i >= 0; i--) {
      for (const s of forDay(shiftDate(date, -i))) {
        if (s.completedAtMs !== null && s.completedAtMs >= cutoff - WINDOW && s.completedAtMs < cutoff) relevant.push(s);
      }
    }
    relevant.sort((a, b) => a.completedAtMs - b.completedAtMs || a.id.localeCompare(b.id));
    const valid = relevant.filter(s => s.load !== null);
    const { status, confidence, resolvedDays } = coverageState({
      days: dayStates, hasValidLoadInWindow: valid.length > 0,
      hasEstablishedPriorHistory: earliestTraining < date,
      kCalibrated: !reference.provisional, referenceStale: reference.stale,
      allLoadsReported: relevant.every(s => s.source === 'reported'),
    });
    const fatigue = status === 'estimated' ? residualFatigue(valid, cutoff, reference.k) : null;
    return { status, confidence, resolvedDays, fatigue, score: fatigue === null ? null : scoreFromFatigue(fatigue).base, loads: relevant };
  }
  function recentDemand(date, now, reference) {
    let total = 0;
    let activeDays = 0;
    let incomplete = false;
    for (let i = 0; i < 7; i++) {
      let measured = false;
      for (const session of days.get(shiftDate(date, -i)) || []) {
        if (session.end !== null && session.end > now) continue;
        const load = sessionLoad(session.minutes, session.reportedRpe);
        if (load === null) {
          incomplete = true;
          continue;
        }
        total += load;
        measured = true;
      }
      if (measured) activeDays++;
    }
    return { value: activeDays ? total : null, max: activeDays ? reference.k * activeDays : null, incomplete };
  }

  // The legacy projection above is intentionally unchanged. Reuse the same normalized
  // completed sessions and loadOf, with a stricter receipt boundary for the live index.
  function residualDemand(date, now, reference) {
    const oldest = clockAt(now - WINDOW, zone).date;
    const candidates = sessions.filter(s => validDate(s.day) && s.day >= oldest && s.day <= date &&
      (s.end === null ? s.start === null || s.start <= now : s.end >= now - WINDOW && s.end <= now));
    const imported = s => ['ah', 'hc', 'import', 'or'].includes(s.activitySource);
    const overlaps = (a, b) => a.start !== null && a.end !== null && b.start !== null && b.end !== null &&
      a.start < b.end && b.start < a.end;
    // Only matching boundaries identify a duplicate of a local workout. A short
    // overlap alone is not evidence that two different sessions are the same.
    const local = candidates.filter(s => !s.activitySource);
    const selected = candidates.filter(s => !imported(s));
    const matchesActivity = (a, b) => a.activitySource && b.activitySource && a.sport === b.sport &&
      a.sport !== 'other' && overlaps(a, b) && Math.abs(a.start - b.start) <= 90_000 &&
      Math.abs(a.minutes - b.minutes) <= 2 &&
      (a.meters == null || b.meters == null || Math.abs(a.meters - b.meters) <= Math.max(100, a.meters * 0.04));
    const importCandidates = candidates.filter(imported).sort((a, b) =>
      Number(rpe(sessionRpeOf(b.reportedRpe)?.value ?? b.reportedRpe)) - Number(rpe(sessionRpeOf(a.reportedRpe)?.value ?? a.reportedRpe)) ||
      (a.start ?? Infinity) - (b.start ?? Infinity) || a.id.localeCompare(b.id));
    for (const s of importCandidates) {
      const matchesLocal = w => overlaps(s,w) && Math.abs(s.start-w.start)<=90_000 &&
        Math.abs(s.end-w.end)<=120_000 && Math.abs(s.minutes-w.minutes)<=2;
      if (local.some(matchesLocal) || selected.some(w => matchesActivity(s, w))) continue;
      selected.push(s);
    }
    const entries = selected.map(s => ({
      day: s.day, ...loadOf({ ...s, reportedRpe: sessionRpeOf(s.reportedRpe)?.value ?? s.reportedRpe }),
    }));
    const valid = entries.filter(s => Number.isFinite(s.load));
    const observedDays = new Set(valid.map(s => s.day));
    const uncertainDays = new Set(entries.filter(s => s.load === null).map(s => s.day));
    const explicitRest = d => !observedDays.has(d) && !uncertainDays.has(d) && state.dayNotes?.[d]?.tag === 'rest';
    let complete = true, allRest = true;
    for (let d = oldest; d <= date; d = shiftDate(d, 1)) {
      if (!explicitRest(d)) allRest = false;
      // Missing or uncompleted planned sessions lower confidence, never add load.
      if (!explicitRest(d) && (!observedDays.has(d) || uncertainDays.has(d) || coverage(d) !== 'active')) complete = false;
    }
    const fatigue = valid.length || allRest ? residualFatigue(valid, now, reference.k, { includeCutoff: true }) : null;
    const estimated = valid.some(s => s.source !== 'reported');
    const sumFor = (from, through) => {
      const rows = valid.filter(s => s.day >= from && s.day <= through);
      if (rows.length) return rows.reduce((sum, s) => sum + s.load, 0);
      for (let d = from; d <= through; d = shiftDate(d, 1)) if (!explicitRest(d)) return null;
      return 0;
    };
    const incomplete = !complete || estimated || !!reference.provisional || !!reference.stale;
    return {
      algorithm_version: 'demand-residual-2.0.0', local_date: date, timezone: zone,
      value: fatigue === null ? null : demandIndex(fatigue), max: 21, unit: 'index_0_21', fatigue,
      status: fatigue === null ? 'missing' : incomplete ? 'partial' : 'ready', incomplete, estimated,
      reference_load: reference.k, reference_week: weekOf(date), reference_provisional: !!reference.provisional,
      reference_stale: !!reference.stale, calculated_at: new Date(now).toISOString(),
      daily_au: sumFor(date, date), weekly_au: sumFor(shiftDate(date, -6), date),
    };
  }

  function firstSession(date) {
    // An untimed session prevents confirming that a measurement was taken before training.
    const activeStart = state.active?.start;
    const activeToday = !state.active?.editingWorkoutId && timestamp(activeStart) &&
      clockAt(activeStart, zone).date === date;
    return Math.min(firstByDay.get(date) ?? Infinity, activeToday ? activeStart : Infinity);
  }
  return { weekly, recoverReference, evaluate, recentDemand, residualDemand, firstSession };
}
