import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editAssignedPlan, readAssignedPlan } from '../trainers/assigned-plan.js';
import { assignedDay } from '../trainers/supervised.js';
import { compileTrainerProgram } from '../trainers/program-compile.js';
import { applyOps } from '../trainers/ops.js';
import { protectSupervisedState } from '../trainers/supervised.js';
import { reconcileOccurrenceSchedule, moveOccurrence } from '../trainers/occurrence-schedule.js';
import { occurrenceForWorkout, verifyOccurrenceExecutions } from '../trainers/occurrence-log.js';
import { adherenceForRange, occurrenceReadModel } from '../trainers/adherence.js';
import { occurrenceDose, doseSummary } from '../trainers/occurrence-dose.js';

const trainer = { id: 'coach', name: 'Coach', kind: 'trainer' };
const date = '2026-11-23';
const nextDay = '2026-11-24';
const installed = Date.parse(date + 'T06:00:00Z');
const started = installed + 60000;
const week = { id: 'week', sessions: ['am', 'pm'].map((name, index) => ({
  id: name, name, weekday: 1, slot: index ? 'PM' : 'AM',
  exercises: [{ id: name + 'lift', exerciseId: '0025', kind: 'strength', sets: 2, reps: 5, load: 30 }],
})) };
const p = id => ({ id, name: 'Synthetic program', version: 1, weeks: [week] });
const options = { trainer, startDate: date, startMode: 'calendar' };
const fixture = (program = p('p1')) => {
  const prev = { unit: 'kg', reminder: { tz: 'America/Mexico_City' }, workouts: [] };
  const S = structuredClone(prev);
  applyOps(S, [{ op: 'program.install', bundle: compileTrainerProgram(program, options) }], { by: trainer, t: installed });
  reconcileOccurrenceSchedule(prev, S, installed);
  return S;
};
const rows = S => Object.values(S.trainingOccurrences.items);
const claim = (S, item, id = 'log', start = started, ex = {}) => ({
  id, d: date, scheduledDate: item.revisions[0].date, start, end: start + 120000,
  supervised: true, routineId: item.routineId, routineIds: [item.routineId],
  occurrence: { id: item.id, revision: item.revisions[0].id },
  entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 25, r: 5, done: true }, { w: 25, r: 5, done: true }] }],
  ...ex,
});
const sync = (prior, list, now = started + 900000, supervised = true) => {
  const next = structuredClone({ ...prior, workouts: list });
  protectSupervisedState(prior, next, supervised, now);
  verifyOccurrenceExecutions(prior, next, now);
  return next;
};
const analytics = (S, now, from = date, to = date, options = {}) =>
  adherenceForRange(S, { trainerId: trainer.id, from, to, now, ...options });

test('two same-day occurrences are distinct across turns, programs, installs and athletes', () => {
  const S = fixture(), B = fixture();
  const assignments = rows(S);
  assert.equal(assignments.length, 2);
  assert.equal(assignments[0].date, assignments[1].date);
  assert.notEqual(assignments[0].id, assignments[1].id);
  assert.notEqual(assignments[0].id, rows(B)[0].id);
  assert.equal(occurrenceForWorkout(B, claim(S, assignments[0]), started + 900000), null);
  assert.ok(rows(fixture(p('p2'))).every(item => item.programId === 'p2' && !assignments.some(old => old.id === item.id)));
  const repeated = structuredClone(S);
  reconcileOccurrenceSchedule(S, repeated, started);
  assert.deepEqual(repeated.trainingOccurrences, S.trainingOccurrences);
});

test('reprogramming keeps identity and an offline execution still binds to its started prescription', () => {
  const initial = fixture(), [item] = rows(initial);
  const changedAt = started + 100000;
  const next = structuredClone(initial);
  moveOccurrence(next, item.routineId, date, nextDay);
  next.supervisedSchedule = { [date]: [rows(initial)[1].routineId], [nextDay]: [item.routineId] };
  const routine = next.routines.find(row => row.id === item.routineId);
  routine.ex[0].weight = 55;
  routine.origin.version = 2;
  routine._ts = changedAt;
  reconcileOccurrenceSchedule(initial, next, changedAt);
  const moved = next.trainingOccurrences.items[item.id];
  assert.equal(moved.date, nextDay);
  assert.equal(moved.originalDate, date);
  assert.equal(moved.revisions.length, 2);
  assert.equal(analytics(next, changedAt, date, nextDay).summary.rescheduled, 1);
  const active = { occurrence: claim(initial, item).occurrence, startedAt: started };
  assert.equal(occurrenceReadModel(next, { trainerId: trainer.id, live: active, now: changedAt, canReadWorkouts: true })
    .find(row => row.item.id === item.id).state, 'in-progress');
  const old = claim(initial, item);
  assert.equal(occurrenceForWorkout(next, { ...old, start: changedAt + 50 }, changedAt + 500000), null);
  const synced = sync(next, [old], changedAt + 500000);
  const result = analytics(synced, changedAt + 500000, date, nextDay);
  assert.equal(result.summary.completed, 1);
  assert.equal(result.rows.find(row => row.id === item.id).version, 1);
  assert.equal(synced.trainingOccurrences.snapshots[item.revisions[0].snapshot].routine.ex[0].weight, 30);
  assert.deepEqual(result.dose.volume, { planned: 300, executed: 250, samples: 1, percent: 83.333 });
});

test('finished partials, deliberate no-shows and excused sessions govern the denominator', () => {
  const S = fixture(), [morning, evening] = rows(S);
  const partial = claim(S, morning, 'partial', started, { entries: [{ id: '0025', sets: [{ w: 20, r: 4, done: true }] }] });
  const next = sync(S, [partial]);
  const later = Date.parse('2026-12-02T10:00:00Z');
  let result = analytics(next, later);
  assert.equal(result.summary.partial, 1);
  assert.equal(result.summary.unknown, 1);
  assert.equal(result.summary.adherence.percent, null);
  next.trainingOccurrences.items[evening.id].decision = { state: 'missed', at: later };
  result = analytics(next, later);
  assert.equal(result.summary.missed, 1);
  assert.deepEqual(result.summary.adherence, { eligible: 2, completed: 0, percent: 0 });
  next.trainingOccurrences.items[evening.id].decision = { state: 'excused', at: later };
  result = analytics(next, later);
  assert.equal(result.summary.excused, 1);
  assert.equal(result.summary.adherence.eligible, 1);
  const late = sync(next, [...next.workouts, claim(next, evening, 'late')], later);
  result = analytics(late, later);
  assert.equal(result.summary.completed, 1);
  assert.equal(result.summary.excused, 0);
  assert.equal(result.summary.adherence.percent, 50);
});

test('retries are idempotent and preserve older unlinked history, explicit additional logs and unrelated real attempts', () => {
  const S = fixture(), [first] = rows(S);
  S.workouts.push({ id: 'legacy', d: date, start: started, routineId: first.routineId, entries: [] });
  const work = claim(S, first);
  const saved = sync(S, [...S.workouts, work], undefined, false);
  const replay = { ...work, id: 'replay' };
  const different = claim(S, first, 'second-attempt', started + 10);
  const forged = { ...claim(S, first, 'forged'), occurrence: { ...work.occurrence, revision: 'or_' + 'z'.repeat(32) } };
  const retry = sync(saved, [work, replay, different, forged, { ...saved.workouts[0], occurrence: work.occurrence },
    { id: 'free', d: date, executionKind: 'additional', entries: [] }], undefined, false);
  assert.deepEqual(retry.workouts.map(row => row.id), ['log', 'second-attempt', 'forged', 'legacy', 'free']);
  assert.equal(retry.workouts.find(row => row.id === 'legacy').occurrence, undefined);
  assert.equal(retry.workouts.find(row => row.id === 'forged').occurrence, undefined);
  assert.equal(retry.trainingOccurrences.items[first.id].workoutId, 'log');
  const result = analytics(retry, Date.parse('2026-12-03T00:00:00Z'));
  assert.equal(result.coverage.unlinkedWorkouts, 2);
  assert.equal(result.summary.additional, 2);
  assert.equal(result.summary.adherence.percent, null);
});

test('legacy enrollment is prospective and preserves unavailable coverage and separate workout permission', () => {
  const S = fixture();
  delete S.trainingOccurrences;
  delete S.programme.occurrenceRun;
  const next = structuredClone(S);
  reconcileOccurrenceSchedule(S, next, installed, { enrol: true });
  assert.equal(next.trainingOccurrences?.trackedFrom?.coach, nextDay);
  const response = analytics(next, installed, date, date);
  assert.equal(response.summary.planned, null);
  assert.equal(response.coverage.status, 'partial');
  assert.deepEqual(analytics(next, installed, date, date, { access: false }).coverage, { status: 'not-shared' });
});

test('compares known sets, strength load and work time without mixing units or unavailable operands', () => {
  const snapshot = { unit: 'lb', routine: { ex: [
    { id: '0025', mode: 'reps', weight: 100, sets: 2, reps: 5 },
    { id: 'timer', mode: 'time', sec: 20, sets: 2 },
    { id: 'distance', mode: 'distance', m: 200, sets: 1 },
  ] } };
  const executed = { entries: [
    { id: '0025', sets: [{ done: true, w: 50, r: 4 }, { phase: 'warmup', done: true, w: 20, r: 3 }] },
    { id: 'timer', sets: [{ done: true, sec: 10 }] },
    { id: 'distance', sets: [{ done: true, min: 7 }] },
  ] };
  const detail = occurrenceDose({ unit: 'kg' }, executed, snapshot);
  assert.deepEqual(detail[0].metrics.load, { planned: 45.359, executed: 50 });
  assert.deepEqual(detail[1].metrics.duration, { planned: 40, executed: 10 });
  assert.equal(detail[2].metrics.distance, undefined);
  assert.equal(doseSummary(detail).reps.percent, null);
  assert.equal(doseSummary(detail).duration.percent, null);
});

test('assigned-plan batch moves preserve occurrence identity and original dates, including offline completion', () => {
  const program = { ...p('p3'), weeks: [{ ...week, sessions: [
    ...week.sessions.map((s, i) => ({ ...s, weekday: i ? 3 : 1 })),
    { ...week.sessions[0], id: 'third', name: 'third', weekday: 5 },
  ] }] };
  const initial = fixture(program), current = structuredClone(initial);
  const days = [date, '2026-11-25', '2026-11-27'];
  const ids = days.map(d => assignedDay(initial, d).ids[0]);
  const old = ids.map(id => rows(initial).find(i => i.routineId === id));
  const changedAt = started + 100000;
  const moves = [2, 0, 1].map((source, target) => ({ id: ids[source], date: days[source], target: days[target] }));
  const token = readAssignedPlan(current, trainer.id, changedAt).token;
  editAssignedPlan(current, trainer, { token, changes: moves }, changedAt);
  reconcileOccurrenceSchedule(initial, current, changedAt);
  assert.deepEqual(days.map(d => assignedDay(current, d).ids), [[ids[2]], [ids[0]], [ids[1]]]);
  assert.equal(rows(current).length, 3);
  for (const [target, source] of [2, 0, 1].entries()) {
    const item = current.trainingOccurrences.items[old[source].id];
    assert.equal(item.date, days[target]);
    assert.equal(item.originalDate, days[source]);
    assert.equal(item.retired, undefined);
    assert.equal(item.revisions[0].id, old[source].revisions[0].id);
    assert.equal(item.revisions[0].until, changedAt);
    assert.equal(item.revisions[1].date, days[target]);
  }
  const workout = claim(initial, old[0]);
  assert.equal(occurrenceForWorkout(current, { ...workout, start: changedAt + 50 }, changedAt + 500000), null);
  const synced = sync(current, [workout], changedAt + 500000);
  assert.equal(synced.trainingOccurrences.items[old[0].id].workoutId, 'log');
  const matching = occurrenceReadModel(synced, { trainerId: trainer.id, now: changedAt + 500000, canReadWorkouts: true })
    .filter(row => row.item.routineId === ids[0]);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].state, 'completed');
  assert.throws(() => editAssignedPlan(current, trainer, { token, changes: moves }, changedAt + 1), { code: 'stale-plan' });
});

test('ambiguous tracked move is rejected without mutating the draft or ledger', () => {
  const S = fixture(), [item] = rows(S);
  S.trainingOccurrences.items.duplicate = { ...structuredClone(item), id: 'duplicate' };
  const token = readAssignedPlan(S, trainer.id, started).token;
  const before = structuredClone(S);
  assert.throws(() => editAssignedPlan(S, trainer, { token, changes: [
    { id: item.routineId, date, target: nextDay },
  ] }, started), { code: 'stale-plan' });
  assert.deepEqual(S, before);
});

test('explicit reorder uses stable occurrence identities and keeps an older offline revision valid', () => {
  const initial=fixture(), S=structuredClone(initial), [a,b]=rows(initial), changedAt=started+100000;
  // Same-day order changes don't create a new prescription interval, as date/content stay identical.
  const keys=[a,b].map(item=>JSON.stringify([item.date,item.routineId]));
  const token=readAssignedPlan(S,trainer.id,changedAt).token;
  editAssignedPlan(S,trainer,{token,reorder:{weekStart:date,originalKeys:keys,orderedKeys:[...keys].reverse()}},changedAt);
  reconcileOccurrenceSchedule(initial,S,changedAt);
  assert.deepEqual(assignedDay(S,date).ids,[b.routineId,a.routineId]);
  assert.deepEqual(S.trainingOccurrences,initial.trainingOccurrences);
  const synced=sync(S,[claim(initial,a)],changedAt+500000);
  assert.equal(synced.trainingOccurrences.items[a.id].workoutId,'log');
  assert.equal(occurrenceReadModel(synced,{trainerId:trainer.id,canReadWorkouts:true,now:changedAt+500000})
    .find(row=>row.item.id===a.id).state,'completed');
});

for (const mode of ['reorder', 'position']) test('L2 refuses ambiguous intraday ' + mode + ' before writing', () => {
  const S = fixture(), [first, last] = rows(S);
  S.trainingOccurrences.items.duplicate = { ...structuredClone(last), id: 'duplicate' };
  const token = readAssignedPlan(S, trainer.id, started).token;
  const keys = [first, last].map(item => JSON.stringify([date, item.routineId]));
  const payload = mode === 'reorder'
    ? { reorder: { weekStart: date, originalKeys: keys, orderedKeys: [...keys].reverse() } }
    : { changes: [{ id: last.routineId, date, position: 'first' }] };
  const before = structuredClone(S);
  assert.throws(() => editAssignedPlan(S, trainer, { token, ...payload }, started), { code: 'stale-plan' });
  assert.deepEqual(S, before);
});

test('L2 moving the other intraday slot cannot displace an ambiguous neighbor', () => {
  const S = fixture(), [first, last] = rows(S);
  S.trainingOccurrences.items.duplicate = { ...structuredClone(first), id: 'duplicate' };
  const token = readAssignedPlan(S, trainer.id, started).token;
  const before = structuredClone(S);
  assert.throws(() => editAssignedPlan(S, trainer, { token, changes: [
    { id: last.routineId, date, position: 'first' },
  ] }, started), { code: 'stale-plan' });
  assert.deepEqual(S, before);
});

test('missing individual prescription fields are not replaced with base targets in adherence', () => {
  const snapshot={unit:'kg',routine:{ex:[
    {id:'0025',mode:'reps',sets:2,reps:8,weight:50,prescribedSets:[{r:8,w:50},{}]},
    {id:'timer',mode:'time',sets:2,sec:30,prescribedSets:[{sec:30},{}]},
    {id:'distance',mode:'distance',sets:2,m:25,prescribedSets:[{m:25},{}]},
  ]}};
  const workout={entries:[
    {id:'0025',sets:[{done:true,r:8,w:50},{done:true,r:9,w:60}]},
    {id:'timer',sets:[{done:true,sec:30},{done:true,sec:40}]},
    {id:'distance',sets:[{done:true,m:25},{done:true,m:50}]},
  ]};
  const result=occurrenceDose({unit:'kg'},workout,snapshot);
  assert.equal(result[0].metrics.reps,null);
  assert.equal(result[0].metrics.load,null);
  assert.equal(result[1].metrics.duration,null);
  assert.equal(result[2].metrics.distance,null);
  assert.deepEqual(result[0].metrics.sets,{planned:2,executed:2});
});
