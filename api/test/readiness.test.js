import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWrite as durableWrite } from '../durable.js';
import { atHour, shiftDate } from '../readiness/calendar.js';
import { coachReadiness, exportReadiness, readinessStore, removeReadiness } from '../readiness/store.js';
import { readinessRoutes } from '../readiness/routes.js';
import { morningPhysiology } from '../readiness/physiology.js';
import { fuseReadiness } from '../readiness/fusion.js';
import { adjustReadiness, referenceLoad } from '../readiness/lite.js';
import { trainingFrom } from '../readiness/training.js';

const zone = 'America/Mexico_City';
const date = '2026-12-17';
const athleteId = 'athlete-a';
const time = (day, hhmm) => Date.parse(`${day}T${hhmm}:00-06:00`);
const workout = (d, min, sessionRpe, hhmm = '19:00', id = d) => ({
  id, d, end: time(d, hhmm), start: time(d, hhmm) - min * 60_000, sessionRpe,
});
const daniel = () => ({
  workouts: [
    workout('2026-12-13', 30, 5), workout('2026-12-14', 60, 8), workout('2026-12-15', 40, 3),
    workout('2026-12-16', 75, 8), workout('2026-12-18', 60, 6),
  ],
  dayNotes: Object.fromEntries(['2026-12-17', '2026-12-19', '2026-12-20'].map(day => [day, { tag: 'rest' }])),
});
const calibrated = { k: 600, provisional: false, stale: false };
function setup(t, readPhysiology) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-readiness-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const make = () => readinessStore({ dir, write: durableWrite, readPhysiology });
  const store = make();
  const open = (hhmm = '07:30', state = daniel(), day = date) => store.open(athleteId, state, zone, time(day, hhmm));
  return { open, dir, store, make };
}

test('Daniel: the production adapter calculates the full reference week', () => {
  const input = trainingFrom(daniel(), zone);
  const scores = Array.from({ length: 8 }, (_, i) => {
    const day = shiftDate('2026-12-14', i);
    return input.evaluate(day, atHour(day, 6, zone), calibrated).score;
  });
  assert.deepEqual(scores, [93, 73, 77, 57, 73, 66, 79, 87]);
  assert.equal(scores.slice(0, 7).reduce((sum, value) => sum + value, 0) / 7, 74);
});

test('real and prescribed fields, similar-session median, absent time and undeduplicated sets are handled', () => {
  const history = ['2026-12-10', '2026-12-11', '2026-12-12'].map((d, i) => ({
    ...workout(d, 30, 4 + i), routineIds: ['r'],
  }));
  const actual = { ...workout('2026-12-13', 40, 0), prescribedDurationMin: 90, prescribedSessionRpe: 9 };
  const prescription = { id: 'p', d: '2026-12-14', end: time('2026-12-14', '19:00'), prescribedDurationMin: 40, prescribedSessionRpe: 4 };
  const historical = { ...workout('2026-12-15', 50, null), routineIds: ['r'] };
  const unknown = { ...workout('2026-12-16', 50, null, '07:00', 'u'), entries: [{ sets: [{ rpe: 10 }] }] };
  const untimed = { d: '2026-12-16', id: 'no-clock', sessionRpe: 6 };
  const r = trainingFrom({ workouts: [...history, actual, actual, prescription, historical, unknown, untimed] }, zone)
    .evaluate(date, atHour(date, 6, zone), calibrated);
  assert.deepEqual(r.loads.slice(3).map(s => [s.id, s.load, s.source]), [
    [actual.id, 0, 'reported'], ['p', 160, 'prescribed'], [historical.id, 250, 'historical'], ['u', null, 'unknown'],
  ]);
  assert.equal(r.resolvedDays, 6);
});

test('VANT Status Demand includes measured session loads in the athlete’s last seven days', t => {
  const { open } = setup(t);
  const measured = workout(date, 30, 6, '07:00');
  const state = {
    workouts: [measured, measured, workout(date, 55, 8, '16:00'), workout('2026-12-10', 30, 9),
      { ...workout('2026-12-16', 40, null), prescribedSessionRpe: 9 },
      { d: '2026-12-15', id: 'legacy', durationMin: 20, sessionRpe: 0 }],
    activities: { duplicate: { d: date, sport: 'run', at: measured.start, min: 30, sessionRpe: 6 } },
  };
  assert.deepEqual(open('07:30', state).today().demand, { value: 180, max: 1200, incomplete: true });
  assert.deepEqual(open('07:30', { workouts: [{ ...measured, reportedDurationMin: 50 }] }).today().demand,
    { value: 300, max: 600, incomplete: false });
  assert.deepEqual(open('07:30', { workouts: [state.workouts.at(-1)] }).today().demand,
    { value: 0, max: 600, incomplete: false });
  assert.deepEqual(open('07:30', { workouts: [state.workouts.at(-2)] }).today().demand,
    { value: null, max: null, incomplete: true });
});

test('planned sessions without completion leave gaps; explicit rest with prior history can resolve them', () => {
  const workouts = [workout('2026-12-12', 60, 8)];
  const evaluate = state => trainingFrom(state, zone).evaluate(date, atHour(date, 6, zone), calibrated);
  assert.equal(evaluate({}).status, 'calibrating');
  assert.equal(evaluate({ workouts, dayPlan: { '2026-12-16': 'rest' } }).status, 'stale');
  const rest = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [shiftDate(date, i - 7), { tag: 'rest' }]));
  assert.equal(evaluate({ workouts: [workout('2026-11-11', 55, 6)], dayNotes: rest }).score, 100);
  const day = '2026-12-16';
  const state = { workouts: [{ ...workout(day, 60, 8), routineIds: ['a'] }], dayPlan: {},
    routines: [{ id: 'a' }, { id: 'b' }], week: { 3: ['a', 'b'] } };
  assert.equal(evaluate(state).resolvedDays, 0);
});

test('K percentile, floor, weekly freeze, and stale fallback', t => {
  assert.deepEqual(referenceLoad(Array(10).fill(140)), { k: 200, provisional: false, stale: false });
  const { open } = setup(t);
  const state = { workouts: Array.from({ length: 10 }, (_, i) => workout(shiftDate('2026-12-13', -i), 100 + i, 5)) };
  const first = open('10:00', state).today().current;
  assert.equal(first.reference_load, 540);
  state.workouts = state.workouts.map(w => ({ ...w, sessionRpe: 8 }));
  assert.equal(open('10:10', state).today().current.reference_load, 540);
  assert.equal(open('10:10', { workouts: [] }, '2026-12-21').today().current.reference_load, 540);
  assert.equal(open('10:10', { workouts: [] }, '2026-12-21').today().current.reference_stale, true);
});

test('recovers a calibrated K even when the athlete skips several weeks of opening Home', t => {
  const { open } = setup(t);
  const state = { workouts: Array.from({ length: 12 }, (_, i) => workout(shiftDate('2026-10-11', -i), 100, 5)) };
  const later = open('09:00', state).today().current;
  assert.equal(later.reference_load, 500);
  assert.equal(later.reference_provisional, false);
  assert.equal(later.reference_stale, true);
});

test('cutoff, recent correction, late backfill, refresh, and response edits preserve the morning contract', t => {
  const { open, dir, make } = setup(t);
  const before = open('05:59').today();
  assert.equal(before.current.local_date, '2026-12-16');
  assert.equal(before.can_claim, false);
  const morning = open('06:00').today();
  assert.equal(morning.current.fused_readiness, 57);
  assert.equal(morning.can_claim, true);
  assert.equal(open('11:59').today().can_claim, true);
  assert.equal(open('12:00').today().can_claim, false);
  assert.equal(open('07:30', { ...daniel(), active: {} }).claim(date).claimed, false);
  const claimed = open().claim(date).snapshot;
  assert.equal(open('07:31').claim(date).claimed, false);
  const respond = (feedback, row = claimed) => open('15:00').respond({
    date, feedback, revision: row.revision, feedback_revision: row.feedback_revision,
  });
  const better = respond('better');
  assert.equal(better.final_readiness, 67);
  assert.deepEqual(respond('better'), better);
  assert.equal(respond('same', better).final_readiness, 57);
  const updated = open('15:00').today().current;
  assert.equal(respond('worse', updated).final_readiness, 47);
  assert.equal(respond('better', updated), null); // stale edit on another device
  const state = daniel();
  state.workouts.push(workout(date, 60, 10, '06:00'), workout(date, 60, 10, '19:00', 'after'));
  assert.equal(open('23:30', state).today().current.revision, claimed.revision);
  state.workouts.push(workout('2026-12-16', 60, 5, '21:00', 'late'));
  const corrected = open('23:45', state).today().current;
  assert.equal(corrected.revision, claimed.revision + 1);
  assert.equal(corrected.evaluation_at, claimed.evaluation_at);
  assert.equal(corrected.reference_load, claimed.reference_load);
  assert.equal(corrected.feedback, 'worse');
  assert.equal(corrected.feedback_seen_base, 57);
  assert.equal(corrected.prompt_presented_at, claimed.prompt_presented_at);
  assert.equal(corrected.final_readiness, corrected.fused_readiness - 10);
  const reopened = make().open(athleteId, state, 'America/Chicago', time(date, '23:45')).history(date, 7);
  assert.equal(reopened.snapshots[0].timezone, zone);
  assert.equal(reopened.summary.valid_days, reopened.snapshots.filter(r => r.final_readiness != null).length);
  assert.equal(coachReadiness(dir, athleteId, date)[0].score, corrected.predicted_readiness);
  assert.equal(Object.hasOwn(coachReadiness(dir, athleteId, date)[0], 'feedback'), false);
  assert.equal(exportReadiness(dir, athleteId).find(r => r.local_date === date).feedback, 'worse');
  removeReadiness(dir, athleteId);
  assert.deepEqual(exportReadiness(dir, athleteId), []);
});

test('DST conversion and null/zero are distinct through fusion and history', () => {
  assert.equal(new Date(atHour('2026-03-07', 6, 'America/New_York')).toISOString(), '2026-03-07T11:00:00.000Z');
  assert.equal(new Date(atHour('2026-03-08', 6, 'America/New_York')).toISOString(), '2026-03-08T10:00:00.000Z');
  assert.equal(adjustReadiness(95, 'better'), 100);
  assert.equal(adjustReadiness(5, 'worse'), 0);
  assert.equal(adjustReadiness(null, 'worse'), null);
  for (let score = 0; score <= 100; score++) {
    assert.equal(fuseReadiness({ predictive: score, trainingConfidence: 'low' }).score, score);
  }
  const p = { predictive: 82, trainingConfidence: 'high' };
  const hrv = { score: 45, mature: true, flags: ['hrv_low'] };
  const rhr = { score: 80, mature: true };
  const sleep = { score: 50, directHigh: true };
  assert.equal(fuseReadiness({ ...p, hrv, rhr, sleep }).base, 70);
  assert.equal(fuseReadiness({ ...p, sleep }).base, 75);
  assert.equal(fuseReadiness({ ...p, hrv }).base, 71);
  assert.equal(fuseReadiness({ ...p, hrv, rhr }).base, 73);
  assert.equal(fuseReadiness({ ...p, hrv, rhr, sleep }).confidence, 'high');
  assert.equal(fuseReadiness({ ...p, hrv: { ...hrv, mature: false }, rhr, sleep }).confidence, 'medium');
  assert.equal(fuseReadiness({ hrv, rhr }).base, 60);
  assert.equal(fuseReadiness({ hrv }).base, null);
  assert.equal(fuseReadiness({ sleep }).base, null);
  assert.equal(fuseReadiness({ ...p, sleep: { score: 0 } }).components.sleep, 0);
  assert.equal(fuseReadiness({ ...p, sleep: { score: NaN } }).components.sleep, null);
});

function observation(metric, day, value, options = {}) {
  return {
    id: `${metric}/${day}`, athleteId, provider: 'test', series: 'a', valid: true, metric, value,
    unit: metric === 'hrv' ? 'ms' : 'bpm', method: metric === 'hrv' ? 'rmssd' : 'resting-heart-rate',
    protocol: 'waking', measuredAt: time(day, '06:30'), ...options,
  };
}
const readings = (metric, count, current) => [
  ...Array.from({ length: count }, (_, i) => observation(metric, shiftDate(date, -i - 1), 50)),
  observation(metric, date, current),
];
function night(day, score) {
  return observation('sleep', day, score, {
    kind: 'vant-sleep-score', protocol: 'main-sleep', source: 'direct', coverage: 'high',
  });
}

test('wearables separate protocols and owners, prefer summaries, reject future/noon/post-training and preserve zero', () => {
  const evaluate = (rows, firstSession = () => Infinity) => morningPhysiology(rows, { athleteId, date, zone, now: time(date, '14:00'), firstSession });
  assert.equal(evaluate(readings('hrv', 6, 42)).missing.hrv, 'calibrating');
  assert.equal(evaluate(readings('hrv', 7, 42)).selected.hrv.mature, false);
  const hrv = readings('hrv', 14, 42);
  assert.equal(evaluate(hrv).selected.hrv.mature, true);
  const peers = [
    observation('hrv', date, 100, { id: 'other', athleteId: 'other', dailySummary: true }),
    observation('hrv', date, 99, { id: 'sdnn', method: 'sdnn' }),
    observation('hrv', date, 99, { id: 'device', series: 'b' }),
    observation('hrv', date, 99, { id: 'protocol', protocol: 'unknown' }),
    observation('hrv', date, 99, { id: 'provider', provider: 'other' }),
    observation('hrv', date, 99, { id: 'noon', measuredAt: time(date, '12:00'), dailySummary: true }),
    observation('hrv', date, 99, { id: 'future', measuredAt: time(shiftDate(date, 1), '06:30') }),
    observation('hrv', date, 99, { id: 'post-session', measuredAt: time(date, '08:00'), dailySummary: true }),
  ];
  const result = evaluate([...hrv, ...peers, night(date, 0), night(shiftDate(date, -1), 60),
    observation('hrv', date, 25, { id: 'summary', dailySummary: true })],
  day => day === date ? time(date, '07:00') : Infinity);
  assert.deepEqual(result.provenance.hrv.ids, ['summary']);
  assert.equal(result.provenance.hrv.baseline.n, 14);
  assert.equal(result.selected.hrv.score, 0);
  assert.equal(result.selected.sleep.score, 0);
  assert.equal(evaluate(hrv, () => time(date, '06:30')).selected.hrv, undefined);
  assert.equal(evaluate(hrv.slice(0, -1)).selected.hrv, undefined);
  assert.equal(evaluate([observation('sleep', date, 99, { kind: 'proprietary' })]).selected.sleep, undefined);
});

test('same-day and prior-day synchronization revises the base, preserves response and excludes revoked source', t => {
  let data = [];
  const { open } = setup(t, () => data);
  const claimed = open().claim(date).snapshot;
  const initial = open().respond({ date, revision: claimed.revision, feedback: 'better' });
  data = [...readings('hrv', 14, 40), ...readings('rhr', 14, 65), night(date, 40)];
  const updated = open('15:00').today().current;
  assert.equal(updated.mode, 'hybrid');
  assert.equal(updated.feedback_seen_base, initial.fused_readiness);
  assert.equal(updated.final_readiness, updated.fused_readiness + 10);
  assert.deepEqual(updated.flags, ['hrv_low', 'rhr_high', 'sleep_low']);
  assert.equal(open('10:00').claim(date).claimed, false);
  const prior = open('08:00', daniel(), shiftDate(date, 1)).history(shiftDate(date, 1), 2);
  assert.equal(prior.snapshots[0].mode, 'predictive');
  assert.equal(prior.snapshots[1].mode, 'hybrid');
  data = [];
  const invalidated = open('16:00', {}).today().current;
  assert.equal(invalidated.final_readiness, null);
  assert.equal(invalidated.feedback, 'better');
  assert.deepEqual(invalidated.sources, {});
});

test('authenticated routes serialize competing claims, isolate accounts and reject edits to previous days', async t => {
  const { store } = setup(t);
  let now = time(date, '07:30');
  const routes = readinessRoutes({
    json: (res, status, body) => ({ status, body }), readBody: async req => req.body,
    readSession: req => req.id && { id: req.id }, readState: id => id === athleteId ? daniel() : {},
    store, now: () => now,
  });
  const call = (method, endpoint = '', body, id = athleteId, query = '') => routes[method + ' /api/readiness' + endpoint]({
    id, url: '/api/readiness' + endpoint + '?timezone=' + encodeURIComponent(zone) + query, body,
  }, {});
  assert.equal((await call('GET', '', null, null)).status, 401);
  const claims = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/claim', { date })));
  assert.equal(claims.filter(r => r.body.claimed).length, 1);
  const current = (await call('GET')).body.current;
  assert.equal(current.fused_readiness, 57);
  assert.equal((await call('GET', '', null, 'unrelated')).body.current.fused_readiness, null);
  assert.equal((await call('PUT', '/feedback', { athlete_id: athleteId, date, feedback: 'same', revision: 1 }, 'coach')).status, 403);
  assert.equal((await call('GET', '', null, 'coach', '&athlete_id=' + athleteId)).status, 403);
  const saved = await call('PUT', '/feedback', { date, revision: current.revision, feedback: 'same', score: 100 });
  assert.equal(saved.body.snapshot.final_readiness, 57);
  assert.equal((await call('GET', '/history', null, athleteId, '&days=32')).status, 400);
  now = time(shiftDate(date, 1), '07:30');
  assert.equal((await call('PUT', '/feedback', { date, revision: 1, feedback: 'better' })).status, 409);
  assert.equal((await call('GET')).body.current.local_date, shiftDate(date, 1));
});

test('Apple Health uses daily SDNN summaries as a provisional reference for a timed reading from the same import device', async () => {
  const { appleHealthCandidates } = await import('../readiness/apple-health.js');
  const { morningPhysiology } = await import('../readiness/physiology.js');
  const date = '2026-12-13', zone = 'UTC', athleteId = 'athlete';
  const at = (day, hour) => Date.parse(day + 'T' + hour + ':00:00Z');
  const hr = { type: 'hrv_sdnn', unit: 'ms', value: 60, device: 'phone', sourceName: 'Apple Health' };
  const days = Array.from({ length: 8 }, (_, i) => '2026-12-0' + (i + 1));
  const summaries = days.map((d, i) => ({
    ...hr, id: 'daily-' + i, aggregation: 'day', d, start: at(d, '00'), end: at(d, '00') + 86400000,
  }));
  const rows = [...summaries, {
    ...hr, id: 'watch-1', sourceName: 'Watch', start: at(date, '03'), end: at(date, '03') + 60_000,
  }, {
    id: 'sleep', type: 'sleep_analysis', stage: 'asleep_core', d: date,
    start: at('2026-12-12', '23'), end: at(date, '07'),
  }];
  const now = at(date, '15');
  const assess = inputs => morningPhysiology(appleHealthCandidates(inputs.map(row => ({ ...row, ingestedAt: now })), { athleteId, zone, now }),
    { athleteId, date, zone, now, firstSession: () => Infinity });
  const result = assess(rows);
  assert.equal(result.selected.hrv.score, 85);
  assert.equal(result.selected.hrv.mature, false);
  assert.equal(result.provenance.hrv.protocol, 'apple-health-daily-context');
  assert.equal(result.provenance.hrv.baseline.n, 8);
  assert.equal(result.selected.sleep.score, 100);
  assert.equal(assess(rows.map(r => r.aggregation ? { ...r, device: 'other' } : r)).selected.hrv, undefined);
  assert.equal(assess(rows.map(r => r.aggregation ? { ...r, end: r.start + 12 * 3600000 } : r)).selected.hrv, undefined);
});
