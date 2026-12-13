import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workoutAnalytics } from '../trainers/analytics-core.js';
import { readWorkoutRange } from '../trainers/workout-history.js';
import { LB_KG } from '../trainers/metric-rules.js';

const day = '2026-11-20';
const nextDay = '2026-11-21';
const today = '2026-11-23';
const start = Date.parse(day + 'T12:00:00Z');
const set = (w, r, extra = {}) => ({ done: true, w, r, ...extra });
const entry = (id, sets, target = {}) => ({ id, sets, target: { eq: 'barbell', mode: 'reps', ...target } });
const workout = (id, entries, extra = {}) => ({ id, d: day, start, end: start + 60000, entries, ...extra });
const range = (from = day, to = day) => ({ from, to, today });
const query = (workouts, opts = range(), unit = 'kg') => workoutAnalytics({ unit, workouts }, opts);
const valueOf = (result, key) => result.summary[key].value;

test('uses original lifts for volume and e1RM across profiles while excluding unknown loads', () => {
  const row = { loadInput: { value: 135, unit: 'lb' } };
  const kg = query([workout('lift', [entry('bench', [set(61.235, 10, row), set(50, 10, { loadUnitUnknown: true })])])]);
  const lb = query([workout('lift', [entry('bench', [set(135, 10, row)])])], range(), 'lb');
  assert.equal(valueOf(kg, 'strengthVolume'), 612.35);
  assert.equal(valueOf(lb, 'strengthVolume'), 612.35);
  assert.deepEqual(kg.exercises, lb.exercises);
});

test('aggregates an entire authorized 121-session range deterministically, including same-day doubles', () => {
  const workouts = Array.from({ length: 121 }, (_, index) => workout('w' + index, [entry('press', [set(25, 8)])],
    index === 120 ? { d: nextDay, start: start + 86400000, end: start + 86460000 } : {}));
  const profile = { workouts, unit: 'kg' };
  const r = range(day, nextDay);
  const result = workoutAnalytics(profile, r);
  assert.equal(result.version, '1.1.0');
  assert.equal(valueOf(result, 'sessions'), readWorkoutRange(profile, r).list.length);
  assert.equal(valueOf(result, 'sessions'), 121);
  assert.equal(valueOf(result, 'activeDays'), 2);
  assert.equal(valueOf(result, 'frequencyPerWeek'), 423.5);
  assert.equal(valueOf(result, 'durationSeconds'), 7260);
  assert.equal(valueOf(result, 'typicalDurationSeconds'), 60);
  assert.equal(valueOf(result, 'strengthVolume'), 24200);
  assert.equal(result.exercises[0].points.length, 2);
  assert.deepEqual(workoutAnalytics(profile, r), result);
  assert.deepEqual(workoutAnalytics({ ...profile, workouts: [...workouts].reverse() }, r), result);
  assert.equal(readWorkoutRange(profile, r).list[0].analyticsEntries, undefined, 'the 2A read stays unchanged');
});

test('uses explicit strength conventions and kg normalization, and separates each unilateral side', () => {
  const values = [
    entry('dumbbell', [set(20, 5, { rir: 0 })], { eq: 'dumbbell', dbLoad: 'each' }),
    entry('dumbbell', [set(40, 6)], { eq: 'dumbbell', dbLoad: 'total' }),
    entry('dumbbell', [set(20, 6)], { eq: 'dumbbell', dbLoad: 'as' }),
    entry('dumbbell', [{ done: true, w: 90, r: 99, sides: {
      L: set(20, 5, { rir: 0 }), R: set(12, 8, { rir: undefined }),
    } }], { eq: 'dumbbell', dbLoad: 'each' }),
    entry('single', [{ sides: { L: set(17, 6), R: set(15, 6, { done: false }) } }], { eq: 'kettlebell', dbLoad: 'total' }),
  ];
  const result = query([workout('w', values)]);
  assert.equal(valueOf(result, 'workSets'), 6);
  assert.equal(valueOf(result, 'reps'), 36);
  assert.equal(valueOf(result, 'strengthVolume'), 738);
  assert.equal(result.summary.strengthVolume.observed, 5);
  assert.equal(result.summary.strengthVolume.eligible, 6);
  assert.equal(result.coverage.unilateralWorkSets, 3);
  assert.equal(result.coverage.bilateralWorkSets, 3);
  const groups = result.exercises.filter(row => row.exerciseId === 'dumbbell');
  assert.equal(groups.length, 4);
  assert.equal(groups.find(row => row.side === 'bilateral' && row.loadConvention === 'total').points[0].loadKg, 40);
  assert.equal(groups.find(row => row.loadConvention === 'unknown').points[0].estimate, null);
  assert.equal(groups.find(row => row.side === 'L').points[0].estimate.rir, 0);
  assert.equal(groups.find(row => row.side === 'R').points[0].estimate.rir, null);
  const kg = query([workout('lift', [entry('bench', [set(100 * LB_KG, 5)])])]);
  const lb = query([workout('lift', [entry('bench', [set(100, 5)])])], range(), 'lb');
  assert.equal(valueOf(lb, 'strengthVolume'), valueOf(kg, 'strengthVolume'));
  assert.deepEqual(lb.exercises, kg.exercises);
});

test('distinguishes zero, missing samples, warm-up, cardio, partial sessions and invalid duration', () => {
  const values = [
    entry('bench', [set(90, 5, { phase: 'warm-up' }), set(0, 0), set(undefined, 4),
      set(20, 4, { type: 'dropset', drops: [{ w: 10, r: 2 }] }),
      set(20, 6, { type: 'restpause', clusters: [{ r: 3 }] })]),
    entry('bike', [set(120, 20, { min: 40 })], { eq: 'cardio' }),
    entry('jump', [{ done: true }], { prescriptionKind: 'plyometric' }),
    entry('uncharted', [{ done: true }], { mode: undefined }),
  ];
  const mixed = query([
    workout('partial', values, { partial: true }),
    workout('invalid', [], { end: start - 1000 }),
    workout('excess', [], { end: start + 86400001 }),
    workout('missing', [], { start: null }),
  ]);
  assert.equal(mixed.coverage.status, 'partial');
  assert.equal(mixed.coverage.partialSessions, 1);
  assert.equal(mixed.coverage.warmupSetsExcluded, 1);
  assert.equal(mixed.coverage.unknownMode, 1);
  assert.deepEqual(mixed.summary.durationSeconds, { value: 60, observed: 1, eligible: 4 });
  assert.equal(valueOf(mixed, 'workSets'), 7);
  assert.equal(valueOf(mixed, 'reps'), 16);
  assert.equal(valueOf(mixed, 'strengthVolume'), 220);
  assert.equal(mixed.exercises[0].points[0].estimate, null, 'drop-sets and rest-pause rows do not estimate 1RM');
  const zero = query([workout('known-zero', [entry('press', [set(0, 5)])])]);
  assert.equal(valueOf(zero, 'strengthVolume'), 0);
  const noLoad = query([workout('missing-load', [entry('press', [set(null, 5)])])]);
  assert.equal(valueOf(noLoad, 'strengthVolume'), null);
  const empty = query([]);
  assert.equal(empty.coverage.status, 'empty');
  assert.equal(valueOf(empty, 'sessions'), 0);
  assert.equal(valueOf(empty, 'durationSeconds'), null);
  assert.equal(valueOf(workoutAnalytics(null, range()), 'sessions'), null);
});

test('keeps equipment and exercise variants separate and labels recorded singles', () => {
  const result = query([workout('x', [
    entry('press', [set(100, 1, { rir: 0 }), set(70, 13)]),
    entry('press', [set(80, 5)], { eq: 'dumbbell', dbLoad: 'total' }),
    { ...entry('press', [set(85, 5)], { eq: 'lever machine' }), brand: 'Brand A' },
    { ...entry('press', [set(60, 5)], { eq: 'lever machine' }), brand: 'Brand B' },
    { ...entry('press', [set(95, 5)], { eq: 'lever machine' }) },
    { ...entry('actual-variant', [set(35, 5)]), prescribedId: 'press' },
    { ...entry('excluded', [set(45, 5)]), noProg: true },
    entry('assisted', [set(40, 10)], { eq: 'leverage machine', assisted: true }),
  ])]);
  assert.equal(result.exercises.length, 5);
  assert.equal(result.exercises.find(item => item.equipment === 'barbell' && item.exerciseId === 'press').points[0].estimate.kind, 'recorded-single');
  assert.equal(result.exercises.find(item => item.exerciseId === 'actual-variant').points[0].estimate.kg, 40.833);
  assert.equal(result.exercises.filter(item => item.equipment === 'lever machine').length, 2);
  assert.ok(!result.exercises.some(item => ['assisted', 'excluded'].includes(item.exerciseId)));
});

test('compares equal closed periods selectively, and reports edges, current weeks and zero baselines', () => {
  const result = query([
    workout('prior', [entry('press', [set(20, 5)])], { d: '2026-11-19' }),
    workout('current', [entry('press', [set(undefined, 5)])]),
    workout('current-2', [entry('press', [set(20, 5)])], { end: undefined }),
  ]);
  assert.equal(result.comparison.status, 'available');
  assert.deepEqual(result.comparison.range, { from: '2026-11-19', to: '2026-11-19', days: 1, open: false });
  assert.deepEqual(result.comparison.metrics.sessions, { previous: 1, delta: 1, percent: 100 });
  assert.equal(result.comparison.metrics.strengthVolume, undefined);
  assert.equal(result.comparison.metrics.durationSeconds, undefined);
  const noBaseline = query([workout('current', [])]);
  assert.deepEqual(noBaseline.comparison.metrics.sessions, { previous: 0, delta: 1, percent: null });
  const open = query([workout('current', [])], range('2026-11-16', today));
  assert.equal(open.comparison.status, 'open-period');
  assert.deepEqual(open.timeline.map(week => [week.complete, week.open]), [[true, false], [false, true]]);
});
