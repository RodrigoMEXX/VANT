import { finishedOutcome, occurrenceDose, doseSummary } from './occurrence-dose.js';
import { OCCURRENCE_FIELD, GRACE_DAYS, list, occurrenceDate, occurrenceRevision, zonedOccurrenceDay } from './occurrence-log.js';

export const ADHERENCE_VERSION = '1.0.0';

export function occurrenceReadModel(S, { trainerId, live = null, now, canReadWorkouts = false }) {
  const ledger = S?.[OCCURRENCE_FIELD];
  const workouts = canReadWorkouts ? new Map(list(S?.workouts).filter(Boolean).map(w => [w.id, w])) : new Map();
  const liveMatch = canReadWorkouts && live && occurrenceRevision(S, live.occurrence, live.startedAt, now);
  const then = new Map();
  const rows = [];
  for (const item of Object.values(ledger?.items || {})) {
    if (item.trainerId !== trainerId) continue;
    const workout = workouts.get(item.workoutId);
    const proof = workout?.occurrence?.id === item.id ? workout : null;
    if (item.retired && !proof) continue;
    const revision = proof ? item.revisions.find(row => row.id === proof.occurrence.revision) : item.revisions.at(-1);
    const snapshot = ledger.snapshots?.[revision?.snapshot];
    if (!snapshot) continue;
    const today = then.get(item.zone) || zonedOccurrenceDay(item.zone, now);
    then.set(item.zone, today);
    const deadline = occurrenceDate(item.date, GRACE_DAYS);
    const closed = deadline < today;
    const inProgress = liveMatch?.item?.id === item.id;
    const state = proof ? finishedOutcome(proof, snapshot)
      : inProgress ? 'in-progress' : !canReadWorkouts ? 'unknown'
        : item.workoutId ? 'unknown' : item.decision?.state || (closed ? 'unknown' : item.date !== item.originalDate ? 'rescheduled' : 'pending');
    rows.push({ item, proof, revision, snapshot, state, closed, deadline });
  }
  return rows;
}

const counters = () => ({ pending: 0, 'in-progress': 0, completed: 0, partial: 0, missed: 0, excused: 0, rescheduled: 0, unknown: 0 });
export function occurrencePublic(row) {
  const { item, snapshot, revision, state, closed, deadline, proof } = row;
  return {
    id: item.id, date: item.date, originalDate: item.originalDate, zone: item.zone, deadline, closed,
    name: snapshot.routine.name, program: snapshot.program, week: snapshot.week, version: snapshot.version, state,
    performed: proof ? { date: proof.d } : null, prescriptionDate: revision.date,
  };
}

function adherenceRange(S, { from, to, trainerId, now, live }) {
  const track = S?.[OCCURRENCE_FIELD]?.trackedFrom?.[trainerId] || null;
  const filtered = occurrenceReadModel(S, { trainerId, now, live, canReadWorkouts: true }).filter(row => row.item.date >= from && row.item.date <= to);
  const rows = filtered.sort((a, b) => a.item.date < b.item.date ? -1 : a.item.date > b.item.date ? 1 : a.item.id.localeCompare(b.item.id));
  const distribution = counters();
  for (const row of rows) distribution[row.state]++;
  const dateRange = list(S?.workouts).filter(w => w?.d >= from && w.d <= to);
  const trackedWorkoutIds = new Set(filtered.flatMap(row => row.proof ? [row.proof.id] : []));
  const additional = dateRange.filter(w => w.executionKind === 'additional').length;
  const unknownWorkouts = dateRange.filter(w => !w.occurrence && w.executionKind !== 'additional').length;
  const eligible = rows.filter(row => row.closed && row.state !== 'excused');
  const completed = eligible.filter(row => row.state === 'completed').length;
  const verified = eligible.filter(row => ['completed', 'partial', 'missed'].includes(row.state)).length;
  const dueUnknown = eligible.length - verified;
  const hasCoverage = track && from >= track;
  const percent = hasCoverage && !unknownWorkouts && eligible.length && dueUnknown === 0
    ? Math.round(1000 * completed / eligible.length) / 10 : null;
  const status = !track ? 'untracked' : !hasCoverage || unknownWorkouts || dueUnknown ? 'partial' : rows.length ? 'available' : 'empty';
  return { rows,
    coverage: { status, trackedFrom: track, verifiedOutcomes: verified, eligibleOutcomes: eligible.length,
      linkedWorkouts: trackedWorkoutIds.size, unlinkedWorkouts: unknownWorkouts, openOccurrences: rows.filter(row => !row.closed).length },
    summary: { planned: hasCoverage || rows.length ? rows.length : null, additional, ...distribution,
      adherence: { completed, eligible: eligible.length, percent } },

  };
}

export function adherenceCoverageForRange(S, context) {
  const { coverage, summary } = adherenceRange(S, context);
  return { coverage, summary };
}

export function adherenceForRange(S, { access = true, editable = false, ...context }) {
  const base = { version: ADHERENCE_VERSION, source: 'tracked-occurrences' };
  if (!access) return { ...base, coverage: { status: 'not-shared' } };
  const { rows, ...result } = adherenceRange(S, context);
  const comparable = rows.filter(row => row.proof).flatMap(row => occurrenceDose(S, row.proof, row.snapshot));
  return { ...base, ...result, editable, dose: doseSummary(comparable), rows: rows.map(occurrencePublic) };
}
