import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWrite } from '../durable.js';
import { clockAt, shiftDate } from '../readiness/calendar.js';
import { readinessStore } from '../readiness/store.js';
import { residualFatigue } from '../readiness/lite.js';
import { trainingFrom } from '../readiness/training.js';

const zone = 'America/Mexico_City';
const H = 3600_000;
const now = Date.parse('2026-12-18T16:00:00Z');
const day = ms => clockAt(ms, zone).date;
const reference = { k: 600, provisional: false, stale: false };
const workout = (id, end, min = 90, sessionRpe = 10) => ({
  id, d: day(end), start: end - min * 60_000, end, sessionRpe,
});
const demand = (state, at = now, tz = zone, ref = reference) => trainingFrom(state, tz).residualDemand(clockAt(at, tz).date, at, ref);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, String(a) + ' != ' + b);
const index = f => 21 * (1 - Math.exp(-1.435 * f));

test('Demand residual uses completed sessions including the exact instant, not a midnight reset', () => {
  const state = { workouts: [workout('one', now - 24 * H), workout('two', now)] };
  const initial = demand(state);
  close(initial.value, 20.3712160683755);
  close(initial.fatigue, 2.444940787421155);
  assert.equal(initial.max, 21);
  assert.equal(initial.unit, 'index_0_21');
  assert.equal(initial.status, 'partial');
  assert.equal(initial.daily_au, 900);
  assert.equal(initial.weekly_au, 1800);
  assert.equal(initial.calculated_at, new Date(now).toISOString());
  close(demand(state, now + 168 * H).value, 2.7094542821702765);
  const beforeMidnight = Date.parse('2026-12-19T05:59:00Z');
  const afterMidnight = beforeMidnight + 2 * 60_000;
  assert.ok(demand(state, afterMidnight).value < demand(state, beforeMidnight).value);
  close(demand(state, afterMidnight).fatigue, demand(state, beforeMidnight).fatigue * 2 ** (-2 / (60 * 36)));
});

test('Demand rejects future and >336h, includes boundary, leaves legacy morning cutoff strict', () => {
  const state = { workouts: [
    workout('boundary', now - 336 * H), workout('outside', now - 336 * H - 1),
    workout('future', now + 1), workout('current', now),
  ] };
  close(demand(state).fatigue, 1.5 + 1.5 * 2 ** (-336 / 36));
  assert.equal(residualFatigue([{ completedAtMs: now, load: 900 }], now, 600), 0);
  assert.equal(trainingFrom(state, zone).evaluate(day(now), now, reference).loads.some(x => x.id === 'current'), false);
});

test('Unknown data never equals rest; confirmed rest and reported RPE zero are distinct', () => {
  assert.equal(demand({}).value, null);
  assert.equal(demand({ workouts: [workout('missing', now, 40, null)] }).value, null);
  const rest = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [shiftDate(day(now), -i), { tag: 'rest' }]));
  assert.equal(demand({ dayNotes: rest }).value, 0);
  assert.equal(demand({ dayNotes: rest }).status, 'ready');
  assert.equal(demand({ workouts: [workout('zero', now, 30, 0)] }).value, 0);
  assert.equal(demand({ workouts: [workout('zero', now, 30, 0)] }).status, 'partial');
  const estimate = demand({ workouts: [{ ...workout('estimate', now, 30, null), prescribedSessionRpe: 8 }] });
  assert.equal(estimate.status, 'partial');
  assert.equal(estimate.estimated, true);
  close(estimate.value, index(0.4));
});

test('Demand deduplicates imported overlap and corrections, never adds plans or deleted activity', () => {
  const local = workout('local', now, 60, 6);
  const start = local.start - 60_000;
  const importedStart = now - 4 * H;
  const state = {
    workouts: [local, { ...local, _ts: 2, sessionRpe: 8 }],
    activities: {
      overlap: { d: day(start), at: start, sport: 'run', min: 61, sessionRpe: 8, src: 'ah' },
      external: { d: day(importedStart), at: importedStart, sport: 'run', min: 30, sessionRpe: 4, src: 'import' },
      duplicate: { d: day(importedStart), at: importedStart + 30_000, sport: 'run', min: 30, sessionRpe: 4, src: 'hc' },
      removed: { _ts: now },
    },
    routines: [{ id: 'planned' }], dayPlan: { [day(now)]: 'planned' },
  };
  const original = demand(state);
  close(original.fatigue, 480 / 600 + 120 / 600 * 2 ** (-3.5 / 36));
  assert.equal(original.daily_au, 600);
  state.workouts = [];
  delete state.activities.overlap;
  assert.ok(demand(state).value < original.value);
});

test('Demand decay uses elapsed hours across DST', () => {
  const start = Date.parse('2026-03-07T17:00:00Z');
  const end = Date.parse('2026-03-08T16:00:00Z');
  const ny = 'America/New_York';
  const state = { workouts: [workout('dst', start, 60, 10)] };
  close(demand(state, end, ny).fatigue, 2 ** (-23/36));
});

test('new demand contract is flagged, freezes current Monday reference before 06 and preserves legacy fields', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-demand-v2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = Date.parse('2026-12-21T08:00:00Z'); // Monday 02 local
  const state = { workouts: Array.from({ length: 10 }, (_, i) => workout('prior' + i, at - (i + 1) * 24 * H, 60, 6)) };
  const open = (enabled, input, ts = at) => readinessStore({ dir, write: atomicWrite, adaptiveEnabled: () => enabled }).open('synthetic', input, zone, ts).today();
  const legacy = open(false, state);
  assert.equal(legacy.demand_v2, undefined);
  const first = open(true, state);
  assert.deepEqual(first.demand, legacy.demand);
  assert.equal(first.demand_v2.reference_load, 360);
  assert.equal(first.demand_v2.reference_week, '2026-12-21');
  const changed = { workouts: state.workouts.map(w => ({ ...w, sessionRpe: 10 })) };
  const later = open(true, changed, at + H);
  assert.equal(later.demand_v2.reference_load, 360);
  assert.equal(open(false, changed, at + H).demand_v2, undefined);
});

test('Demand uses the current snapshot zone when preferred timezone changes across a date boundary', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-demand-travel-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = readinessStore({ dir, write: atomicWrite, adaptiveEnabled: () => true });
  const saved = Date.parse('2026-12-18T09:00:00Z');
  const later = Date.parse('2026-12-18T23:30:00Z');
  store.open('travel', { reminder: { tz: 'Asia/Tokyo' } }, 'Asia/Tokyo', saved).today();
  // Tokyo is already next day; London is not. A user who changes their preferred zone
  // still gets a live Demand in its declared timezone rather than mixing day buckets.
  const newState = { reminder: { tz: 'UTC' }, workouts: [workout('late', later - H)] };
  const result = store.open('travel', newState, 'UTC', later).today().demand_v2;
  assert.equal(result.local_date, clockAt(later, result.timezone).date);
  assert.equal(result.timezone, 'Asia/Tokyo');
  assert.equal(result.local_date, '2026-12-19');
  assert.equal(result.daily_au, 900);
});

test('duplicate observations retain reported effort regardless of insertion order and separate overlapping sessions count',()=>{
  const start=now-2*H;
  const base={d:day(start),at:start,min:60,sport:'run',src:'ah'};
  const withRpe={...base,src:'hc',sessionRpe:8};
  assert.equal(demand({activities:{a:base,b:withRpe}}).daily_au,480);
  assert.equal(demand({activities:{b:withRpe,a:base}}).daily_au,480);
  const gym=workout('gym',start+110*60_000,60,6);
  assert.equal(demand({activities:{run:withRpe},workouts:[gym]}).daily_au,840);
});
