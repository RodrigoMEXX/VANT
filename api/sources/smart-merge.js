import { occurrenceRevision, zonedOccurrenceDay } from '../trainers/occurrence-log.js';

const MINUTE = 60000;
const DAY = MINUTE * 1440;
export const SMART_MERGE_VERSION = 1;
const scopes = ['run', 'strength', 'ride', 'swim', 'walk', 'row', 'hybrid'];
const kinds = { running: 'run', sprint: 'run', strength: 'strength', cycling: 'ride', swimming: 'swim', walking: 'walk', rowing: 'row' };
// Known catalogue IDs from the existing native Health Connect exercise classification.
const cardio = { '3666': 'walk', '0685': 'run', '0684': 'run', '3656': 'run', '2138': 'ride', '0798': 'ride' };
const valid = value => Number.isFinite(value) && value > 0;

function discipline(exercises) {
  const types = new Set((exercises || []).map(exercise =>
    cardio[exercise.id] ?? kinds[exercise.prescriptionKind] ?? (exercise.mode === 'reps' ? 'strength' : null)));
  if (!types.size || types.has(null)) return null;
  return types.size === 1 ? [...types][0] : 'hybrid';
}

function fit(actual, expected, lower, upper) {
  if (!valid(actual) || !valid(expected)) return 0;
  const ratio = actual / expected;
  return ratio >= lower && ratio <= upper ? 10 : ratio >= 0.5 && ratio <= 2 ? 5 : 0;
}

export function sameRecording(a, b) {
  if (a.sport !== b.sport || !scopes.includes(a.sport)) return false;
  const exact = a.start === b.start && a.end === b.end && a.seconds === b.seconds;
  const context = a.sourceBundle && b.sourceBundle && a.sourceBundle !== b.sourceBundle;
  if (valid(a.meters) && valid(b.meters) && Math.abs(a.meters - b.meters) > Math.max(100, Math.max(a.meters, b.meters) * .04)) return false;
  if (exact && (a.sourceBundle === b.sourceBundle && a.sourceBundle || context)) return true;
  return a.sport !== 'strength' && context && valid(a.meters) && valid(b.meters) &&
    Math.abs(a.start - b.start) <= 90000 && Math.abs(a.seconds - b.seconds) <= 120 &&
    Math.min(a.end, b.end) - Math.max(a.start, b.start) >= .9 * Math.min(a.end - a.start, b.end - b.start);
}

export function smartCandidates(state, activity, now = Date.now()) {
  const ledger = state?.trainingOccurrences;
  if (ledger?.version !== 1 || !scopes.includes(activity.sport) || !valid(activity.start) ||
      activity.end <= activity.start || activity.end > now + 120000 ||
      /^(ch\.duartesantos\.opengym|com\.trainvant|app\.trainvant)(\.|$)/i.test(activity.sourceBundle || '')) return [];
  const times = new Map();
  return Object.values(ledger.items || {}).flatMap(item => {
    if (item.retired || item.decision?.state === 'excused') return [];
    const revision = (item.revisions || []).find(r => r.from <= activity.start && (!r.until || r.until > activity.start));
    if (!revision) return [];
    if (!times.has(item.zone)) {
      const day = zonedOccurrenceDay(item.zone, activity.start);
      const clock = new Intl.DateTimeFormat('en-GB', { timeZone: item.zone, hourCycle: 'h23',
        hour: '2-digit', minute: '2-digit' }).format(activity.start);
      times.set(item.zone, { day, minutes: clockMinutes(clock) });
    }
    const { day, minutes } = times.get(item.zone);
    const gap = Math.abs(Date.parse(day) - Date.parse(revision.date)) / DAY;
    if (gap > 1) return [];
    const match = occurrenceRevision(state, { id: item.id, revision: revision.id }, activity.start, now);
    if (!match) return [];
    const routine = match.snapshot.routine;
    const sport = discipline(routine.ex);
    const exact = sport === activity.sport;
    if (!exact && !(sport === 'hybrid' && activity.sport === 'run')) return [];
    const workout = item.workoutId && state.workouts?.find(w => w.id === item.workoutId &&
      w.occurrence?.id === item.id && w.occurrence.revision === revision.id);
    const overlap = workout && Math.min(workout.end, activity.end) - Math.max(workout.start, activity.start);
    const strong = !!(exact && workout && Math.abs(workout.start - activity.start) <= 15 * MINUTE &&
      overlap >= .5 * Math.max(workout.end - workout.start, activity.end - activity.start));
    const hasHour = typeof routine.localTime === 'string';
    const slot = ['AM', 'PM'].includes(routine.slot) ? routine.slot : null;
    const delta = hasHour ? Math.abs(minutes - clockMinutes(routine.localTime)) : null;
    const fitsSlot = slot === (minutes < 720 ? 'AM' : 'PM');
    const time = strong ? 30 : hasHour ? delta <= 30 ? 30 : delta <= 90 ? 18 : 0 : fitsSlot ? 15 : 0;
    const conflict = !strong && (workout || (hasHour ? delta > 90 : slot && !fitsSlot));
    const workoutDuration = fit(activity.seconds, routine.totalSeconds, .75, 1.33);
    const volume = fit(activity.meters, routine.totalMeters, .8, 1.25);
    const score = (gap ? 5 : 20) + (exact ? 30 : 12) + time + workoutDuration + volume;
    if (score < 50 && !strong) return [];
    const coverage = [20, 30, hasHour || slot || workout ? 30 : 0,
      valid(routine.totalSeconds) && valid(activity.seconds) ? 10 : 0,
      valid(routine.totalMeters) && valid(activity.meters) ? 10 : 0].reduce((a,b) => a + b, 0);
    const legacy = !!(strong && activity.completedWorkoutId === workout.id);
    return [{ legacy, occurrenceId: item.id, revisionId: revision.id, date: revision.date, name: routine.name,
      localTime: routine.localTime, slot, workoutId: strong ? workout.id : null, score, coverage, strong,
      auto: !conflict && exact && (strong || (!gap && score >= 90)),
      untimed: !conflict && !gap && exact && !hasHour && (workoutDuration || volume) && score >= 60 }];
  }).sort((a,b) => Number(b.legacy) - Number(a.legacy) || Number(b.strong) - Number(a.strong) || b.score - a.score || a.occurrenceId.localeCompare(b.occurrenceId));
}

const clockMinutes = clock => clock.split(':').reduce((hour, minute) => Number(hour) * 60 + Number(minute));

export function smartAssignments(matrix) {
  const contenders = new Map();
  for (const [id, options] of matrix) for (const option of options) {
    const list = contenders.get(option.occurrenceId) || [];
    list.push({ id, ...option });
    contenders.set(option.occurrenceId, list);
  }
  return [...matrix].flatMap(([id, options]) => {
    const best = options[0], next = options[1];
    if (!best || !(best.auto || best.untimed && !next)) return [];
    if (next && !(best.legacy && !next.legacy) && !(best.strong && !next.strong) && best.score - next.score < 15) return [];
    const rivals = contenders.get(best.occurrenceId).filter(row => row.id !== id);
    if (rivals.some(row => !(best.legacy && !row.legacy) && (!best.strong && best.untimed || (row.strong === best.strong && best.score - row.score < 15) ||
      row.strong && !best.strong || row.legacy && !best.legacy))) return [];
    return [[id, best]];
  });
}
