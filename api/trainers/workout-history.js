import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cleanWorkout, customNames } from './projections.js';
import { validDate } from './supervised.js';
import { storedWorkoutAnalytics } from './analytics-input.js';
import { sessionRpeOf } from './session-rpe.js';

const VERSION = 1;
const CONTINUATION_MS = 30 * 60 * 1000;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('base64url');
const stamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000 ? value : null;
const descendingText = (a, b) => a < b ? 1 : a > b ? -1 : 0;
const dateOf = value => value || null;

export class HistoryError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalidQuery(message) {
  throw new HistoryError(400, 'invalid-history-query', message);
}

export function historyQuery(params) {
  const from = dateOf(params.get('from'));
  const to = dateOf(params.get('to'));
  const timeZone = params.get('timeZone') || null;
  const rawLimit = params.get('limit');
  const cursor = params.get('cursor');
  if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
    invalidQuery('Choose a valid inclusive date range.');
  }
  const limit = rawLimit == null ? 20 : Number(rawLimit);
  if (rawLimit != null && (!/^\d{1,3}$/.test(rawLimit) || limit < 1 || limit > 100)) {
    invalidQuery('Choose a page size between 1 and 100.');
  }
  if (timeZone) {
    if (!/^[a-zA-Z][\w/+.-]{0,79}$/.test(timeZone)) invalidQuery('Choose an IANA time zone.');
    try { new Intl.DateTimeFormat('en', { timeZone }); }
    catch { invalidQuery('Choose an IANA time zone.'); }
  }
  if (params.has('before')) invalidQuery('Use only the history cursor with this contract.');
  if (params.get('history') === 'profile' && cursor !== null) invalidQuery('Continuations must request history=stable.');
  return { from, to, timeZone, limit, cursor };
}

/** Called only with an already-authorized profile and permitted scope. This snapshot can also
 *  feed an internal consumer that needs the entire range without paging an HTTP interface. */
export function readWorkoutRange(profile, { from, to }, { notes = false, analytics = false, includeTrainingOrigins = false } = {}) {
  const workouts = Array.isArray(profile?.workouts) ? profile.workouts : [];
  const rows = [];
  let undatedRecords = 0;
  for (const raw of workouts) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (!validDate(raw.d)) { undatedRecords++; continue; }
    if ((from && raw.d < from) || (to && raw.d > to)) continue;
    rows.push({ raw, start: stamp(raw.start), id: typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id) : '' });
  }
  rows.sort((a, b) => descendingText(a.raw.d, b.raw.d) || (b.start ?? 0) - (a.start ?? 0) || descendingText(a.id, b.id));

  let previousKey = '';
  let tie = 0;
  let partialRecords = 0;
  let missingStart = 0;
  const names = new Set();
  const customById = analytics ? new Map((Array.isArray(profile?.customEx) ? profile.customEx : []).filter(Boolean).map(ex => [String(ex.id), ex])) : null;
  const list = rows.map(({ raw, start, id }) => {
    const key = JSON.stringify([raw.d, start, id]);
    tie = previousKey === key ? tie + 1 : 0;
    previousKey = key;
    if (raw.partial === true) partialRecords++;
    if (start === null) missingStart++;
    const end = stamp(raw.end);
    const historyKey = JSON.stringify([raw.d, start, id, tie]);
    if (analytics) return { d: raw.d, start, end, partial: raw.partial === true, historyKey, id,
      name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : '',
      reportedDurationMin: reportedWorkoutDuration(raw),
      ...(includeTrainingOrigins ? { trainingOrigin: raw.occurrence ? 'prescribed'
        : raw.executionKind === 'additional' ? 'additional' : 'unclassified' } : {}),
      sessionRpe: sessionRpeOf(raw.sessionRpe), durationUnverified: raw.durationUnverified === true,
      analyticsEntries: storedWorkoutAnalytics(raw, customById) };
    const workout = cleanWorkout(raw, { notes });
    for (const entry of workout.entries) {
      names.add(entry.id);
      if (entry.prescribedId) names.add(entry.prescribedId);
    }
    return { ...workout, start, end, mins: start !== null && end !== null ? workout.mins : null, historyKey };
  });
  return {
    list,
    customEx: customNames(profile, [...names]),
    unit: profile?.unit === 'lb' ? 'lb' : 'kg',
    ...(analytics ? { recordedUnit: ['kg', 'lb'].includes(profile?.unit) ? profile.unit : null } : {}),
    coverage: {
      status: !profile ? 'unavailable' : undatedRecords || partialRecords ? 'partial' : list.length ? 'available' : 'empty',
      records: profile ? list.length : null, partialRecords, missingStart, undatedRecords,
    },
  };
}

const invalidCursor = () => new HistoryError(400, 'invalid-history-cursor', 'The workout history cursor is invalid for this query.');
const staleCursor = () => new HistoryError(409, 'stale-history-cursor', 'Workout history changed or the cursor expired. Reload the range.');

export function createWorkoutHistory(secret) {
  const sign = encoded => createHmac('sha256', secret).update('vant:trainer:workout-history:v1:').update(encoded).digest('base64url');
  function decode(cursor) {
    if (!secret || !/^[A-Za-z0-9_-]{1,768}\.[A-Za-z0-9_-]{43}$/.test(cursor)) throw invalidCursor();
    const [encoded, signature] = cursor.split('.');
    if (!timingSafeEqual(Buffer.from(sign(encoded)), Buffer.from(signature))) throw invalidCursor();
    try { return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); }
    catch { throw invalidCursor(); }
  }

  function continuation(context, query, now) {
    const queryKey = hash([VERSION, context.actorId, context.memberId, query.from, query.to, query.timeZone, query.limit]);
    const accessKey = hash([context.levels, context.via, context.grantRevisions]);
    if (query.cursor === null) return { queryKey, accessKey, offset: 0, expires: now + CONTINUATION_MS };
    const saved = decode(query.cursor);
    if (saved?.queryKey !== queryKey || !Number.isSafeInteger(saved.offset) || saved.offset < 1) throw invalidCursor();
    if (saved.accessKey !== accessKey || saved.expires <= now) throw staleCursor();
    return saved;
  }

  function page(profile, context, query, continuation) {
    const allowed = context.levels.workouts !== 'off';
    const history = {
      version: VERSION, athleteId: context.memberId, from: query.from, to: query.to,
      timeZone: query.timeZone, dateBasis: 'stored-date', limit: query.limit,
      order: ['date:desc', 'start:desc:nulls-last', 'id:desc'], source: 'synced-workouts',
      permissions: { workouts: context.levels.workouts, notes: context.levels.notes },
      coverage: { status: 'not-shared', records: null }, nextCursor: null,
    };
    if (!allowed) return { history };
    const range = readWorkoutRange(profile, query, { notes: context.levels.notes !== 'off' });
    const { offset, queryKey, accessKey, expires } = continuation;
    const snapshot = hash(range);
    if (continuation.snapshot && snapshot !== continuation.snapshot) throw staleCursor();
    const list = range.list.slice(offset, offset + query.limit);
    const names = new Set(list.flatMap(row => row.entries.flatMap(entry => [String(entry.id), String(entry.prescribedId ?? entry.id)])));
    const end = offset + list.length;
    history.coverage = range.coverage;
    if (end < range.list.length) {
      if (!secret) throw new HistoryError(503, 'history-unavailable', 'Workout history pagination is unavailable.');
      const encoded = Buffer.from(JSON.stringify({ queryKey, accessKey, snapshot, offset: end, expires })).toString('base64url');
      history.nextCursor = encoded + '.' + sign(encoded);
    }
    return { history, workouts: { list, next: null }, customEx: range.customEx.filter(ex => names.has(String(ex.id))), unit: range.unit };
  }

  return { continuation, page };
}


export function reportedWorkoutDuration(workout) {
  const minutes = workout?.reportedDurationMin;
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes : null;
}
