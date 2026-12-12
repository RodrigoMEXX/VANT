import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workoutAnalytics } from '../trainers/analytics-core.js';
import { reconcileSessionRpe, sessionRpeOf } from '../trainers/session-rpe.js';

const date = '2026-11-20', yesterday = '2026-11-19', today = '2026-11-21';
const start = Date.parse(date + 'T10:00:00Z'), now = start + 3600000;
const rating = (value, at = now) => ({ value, recordedAt: at, revision: at, source: 'athlete' });
const lift = { id: '0025', target: { eq: 'barbell', mode: 'reps' }, sets: [{ done: true, w: 60, r: 5, rpe: 10 }] };
const cardio = { id: 'bike', target: { eq: 'cardio' }, sets: [{ done: true, min: 30 }] };
const workout = (id, rpe, fields = {}) => ({ id, d: date, start, end: start + 1800000,
  entries: [lift], ...(rpe === undefined ? {} : { sessionRpe: rating(rpe) }), ...fields });
const measure = (workouts, range = {}) => workoutAnalytics({ unit: 'kg', workouts }, { from: date, to: date, today, ...range }).trainingLoad;

test('observed load, arithmetic mean and mode coverage include partial, linked and free sessions', () => {
  const free = workout('free', 6, { executionKind: 'additional' });
  const load = measure([
    free, { ...free },
    workout('supervised', 0, { partial: true, supervised: true, occurrence: { id: 'occ', revision: 'rev' }, entries: [cardio] }),
    workout('unrated', undefined),
    workout('bad-duration', 3, { start, end: start - 1 }),
  ]);
  assert.equal(load.load, 180);
  assert.equal(load.averageRpe, 3);
  assert.equal(load.recorded, 4, 'replaying the same workout does not double load');
  assert.equal(load.evaluated, 3);
  assert.equal(load.observed, 2);
  assert.equal(load.status, 'subtotal');
  assert.equal(load.coverage, 0.5);
  assert.equal(load.daily[0].load, 180);
  assert.equal(load.weekly[0].load, 180);
  assert.deepEqual(load.modalities.map(({ id, load: sum }) => [id, sum]), [['cardio', 0], ['strength', 180]]);
  assert.deepEqual(load.sessions.map(r => [r.name, r.rpe, r.sessionTrainingLoad, r.partial]),
    [['', null, null, false], ['', 0, 0, true], ['', 6, 180, false], ['', 3, null, false]]);
  assert.equal(load.comparison.status, 'insufficient');
});

test('distinguishes no source, a rated zero, an unrated duration, missing prior and comparable closed periods', () => {
  assert.equal(workoutAnalytics(null, { from: date, to: date, today }).trainingLoad.status, 'unavailable');
  assert.equal(measure([]).status, 'empty');
  assert.equal(measure([workout('zero', 0)]).load, 0);
  assert.equal(measure([workout('not-rated')]).load, null);
  assert.equal(measure([workout('idle', 9, { durationUnverified: true })]).load, null);
  assert.equal(measure([workout('corrected', 9, { durationUnverified: false })]).load, 270);
  assert.equal(measure([workout('no-prior', 5)]).comparison.status, 'insufficient');
  const prior = workout('prev', 5, { d: yesterday, start: start - 86400000, end: start - 86400000 + 1800000 });
  const both = measure([workout('next', 6), prior]);
  assert.deepEqual(both.comparison, { status: 'available', range: { from: yesterday, to: yesterday, days: 1, open: false },
    previous: 150, delta: 30, percent: 20 });
  assert.equal(measure([prior, workout('open', 6)], { today: date }).comparison.status, 'open-period');
  assert.equal(measure([prior, workout('normal', 6), workout('undated', 7, { d: null })]).comparison.status, 'insufficient');
  assert.equal(measure([prior, workout('normal', 6), workout('undated', 7, { d: null })]).status, 'subtotal');
});

test('sync validates domain and timestamp, retains old/third-party copies, and resolves repeated corrections', () => {
  for (const value of [-1, 10.1, 11, '6', null]) assert.equal(sessionRpeOf(rating(value)), null);
  assert.equal(sessionRpeOf({ ...rating(6), source: 'coach' }), null);
  const occurrence = { id: 'mo', revision: 'rev1' };
  const stored = { workouts: [workout('w', 6, { occurrence })] };
  for (const [value, auth] of [[undefined, true], [rating(11), true], [rating(10, now + 90000000), true], [rating(10, now + 1), false]]) {
    const incoming = { workouts: [workout('w', undefined, { sessionRpe: value, occurrence })] };
    reconcileSessionRpe(stored, incoming, now, auth);
    assert.deepEqual(incoming.workouts[0].sessionRpe, rating(6));
    assert.deepEqual(incoming.workouts[0].occurrence, occurrence);
  }
  const update = { workouts: [workout('w', undefined, { sessionRpe: rating(0, now + 1), occurrence })] };
  reconcileSessionRpe(stored, update, now + 1, true);
  assert.equal(update.workouts[0].sessionRpe.value, 0);
  assert.equal(reconcileSessionRpe(update, update, now + 2, true), false);
  reconcileSessionRpe(update, stored, now + 2, true);
  assert.equal(stored.workouts[0].sessionRpe.value, 0);
  const bad = { workouts: [workout('new', 12)] };
  reconcileSessionRpe(stored, bad, now, true);
  assert.equal(bad.workouts[0].sessionRpe, undefined);
});

test('long ranges have every recorded session and retain unknown modalities without distributing guessed load', () => {
  const rows = Array.from({ length: 121 }, (_, index) => workout('session-' + index, 6, { entries: [] }));
  const result = measure(rows, { from: '2026-10-01' });
  assert.equal(result.recorded, rows.length);
  assert.equal(result.sessions.length, rows.length);
  assert.equal(result.load, 121 * 180);
  assert.equal(result.daily.length, 51);
  assert.equal(result.modalities[0].id, 'unknown');
});
