import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createOrgStore } from '../trainers/org-store.js';
import { createPermissions } from '../permissions.js';
import { trainerRoutes } from '../trainers/routes.js';
import { coachTeam } from '../trainers/coach-status.js';
import { dashboardRoutes } from '../trainers/dashboard-routes.js';
import { readinessStore } from '../readiness/store.js';
import { compileTrainerProgram } from '../trainers/program-compile.js';
import { reconcileOccurrenceSchedule } from '../trainers/occurrence-schedule.js';
import { verifyOccurrenceExecutions } from '../trainers/occurrence-log.js';
import { applyOps } from '../trainers/ops.js';
import { atomicWrite } from '../durable.js';

const coach = 'qa-coach', otherCoach = 'other-coach';
const ana = 'qa-ana', sol = 'qa-sol', outside = 'outside';
const people = new Map([coach, otherCoach, ana, sol, outside].map(id => [id, { id, name: id }]));
const qa = { RAILWAY_ENVIRONMENT_NAME: 'vant-002-staging', RAILWAY_ENVIRONMENT_ID: 'd8b088b9-7f97-4280-b982-05ee9061384d',
  RAILWAY_PROJECT_ID: '851393d6-749f-4a22-af6e-8ea2ee8d057f', RAILWAY_SERVICE_ID: '4ebf53b0-f439-48ca-88d7-70c65c3148b2', VANT_COACH_STATUS_QA: '1', VANT_COACH_STATUS_QA_COACH: coach,
  VANT_COACH_STATUS_QA_ATHLETES: [ana, sol, 'qa-3', 'qa-4', 'qa-5'].join(',') };
const endpoint = '/api/sharing/coach-status';
const now = Date.parse('2026-12-26T15:00:00Z');
const scopes = { plans: 'view', workouts: 'view', metrics: 'view' };

function fixture(t, env = qa, states = {}, source = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-status-qa-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'org.json');
  const org = createOrgStore({ file, now: () => now });
  const userById = id => people.get(id);
  org.setFreeTrainer(coach, true);
  org.setFreeTrainer(otherCoach, true);
  const enroll = (memberId, ownerId = coach) => {
    const { grant } = org.connect({ memberId, code: { ownerId, uses: 0 }, scopes });
    org.answer(ownerId, grant.id, true);
    return grant;
  };
  const grants = { [ana]: enroll(ana), [sol]: enroll(sol), [outside]: enroll(outside), alternate: enroll(ana, otherCoach) };
  const perms = createPermissions({ org, userById, isAdmin: () => false, flags: () => ({ trainers: true }) });
  const reads = [], accesses = [];
  const readiness = readinessStore({ dir, write: atomicWrite, adaptiveEnabled: id => id === ana || id === sol, ...source });
  const statesFor = id => states[id] || { reminder: { tz: 'UTC' }, workouts: [] };
  const input = (id, day, minutes) => readiness.open(id, statesFor(id), 'UTC', Date.parse(day + 'T15:00:00Z'))
    .saveMorning({ date: day, revision: 0, sleep_minutes: minutes, recovery: 'well' });
  const log = { inbox: () => [], undos: () => [], noteAccess: (_id, _actor, scope) => accesses.push(scope), append() {} };
  const json = (res, status, body, headers) => Object.assign(res, { status, body, headers });
  const shared = { org, userById, perms, json, readBody: async req => req.body, log };
  const { helpers } = trainerRoutes({ ...shared, on: () => true, readSession: req => userById(req.actor), budgets: { take() {} } });
  const routes = dashboardRoutes({ ...shared, helpers, historySecret: 'local-test-only', clock: () => now,
    state: { read: statesFor }, coachStatus: { env, secure: req => !req.insecure, session: req => req.expired ? null : userById(req.actor), read: (id, S, options) => {
      reads.push(id);
      return readiness.coachStatus(id, S, options);
    } } });
  async function call(actor, method, url, body, request = {}) {
    const response = {};
    const handler = routes[method + ' ' + url.split('?')[0]];
    if (!handler) return { status: 404 };
    await handler({ actor, url, body, ...request }, response);
    return response;
  }
  const detail = (id = ana, actor = coach) => call(actor, 'GET', '/api/trainer/member?id=' + id);
  const roster = () => call(coach, 'GET', '/api/trainer/members?agendaFrom=2026-12-26');
  const consent = (id = ana) => call(id, 'GET', endpoint + '?grantId=' + grants[id].id);
  async function toggle(id, status, physiology = false, extra = {}) {
    const context = await consent(id);
    return call(id, 'PUT', endpoint, { grantId: grants[id].id, coachId: coach, status, physiology,
      consent: context.body?.consent, revision: context.body?.revision, ...extra });
  }
  return { call, detail, roster, consent, toggle, org, grants, enroll, reads, file, dir, input, accesses };
}

test('the athlete alone opts into Status, with exact cohort and grant checks on every read', async t => {
  const h = fixture(t);
  const grantId = h.grants[ana].id;
  assert.equal(h.input(ana, '2026-12-26', 480).status, 200);
  assert.equal((await h.detail()).body.coachStatus, undefined);
  assert.deepEqual(h.reads, []);
  assert.equal((await h.call(undefined, 'GET', endpoint)).status, 401);
  assert.equal((await h.call(coach, 'PUT', endpoint, { grantId, coachId: coach, status: true, physiology: true })).status, 404);
  assert.equal((await h.consent(outside)).status, 404);
  const context = await h.consent();
  assert.equal(context.status, 200);
  assert.deepEqual(context.body.scopes, { status: false, physiology: false });
  assert.equal((await h.toggle(ana, true, false, { memberId: sol })).status, 400);
  assert.equal((await h.toggle(ana, true, false, { coachId: otherCoach })).status, 404);
  assert.equal((await h.toggle(ana, false, true)).status, 400);
  assert.equal((await h.toggle(ana, true, false, { consent: {} })).status, 409);
  assert.equal((await h.toggle(ana, true)).status, 200);
  const projection = (await h.detail()).body.coachStatus;
  assert.equal(projection.metrics.sleep.value, 100);
  assert.equal(projection.days.at(-1).sleepMinutes, 480);
  assert.equal(projection.days.length, 7);
  assert.equal(projection.days[0].date, '2026-12-20');
  assert.equal(projection.days[0].sleepMinutes, null);
  assert.equal(Object.hasOwn(projection, 'physiology'), false);
  assert.equal((await h.detail(ana, otherCoach)).body.coachStatus, undefined);
  assert.equal((await h.detail(sol)).body.coachStatus, undefined);
  assert.equal((await h.detail(outside)).body.coachStatus, undefined);
  const team = (await h.roster()).body.coachTeam;
  assert.equal(team.readiness.denominator, 1);
  assert.equal(team.readiness.assessed, 1);
  assert.equal(team.adherence.percent, null);
  assert.ok(!h.accesses.includes('coach-status') && !h.accesses.includes('coach-physiology'));
  assert.equal(projection.metrics.readiness.status, 'partial');
  assert.equal(team.readiness.distribution.uncertain, 1);
  assert.equal((await h.toggle(ana, false)).status, 200);
  assert.equal((await h.detail()).body.coachStatus, undefined);
  assert.equal((await h.roster()).body.coachTeam, undefined);
  assert.equal((await h.toggle(ana, true)).status, 200);
  h.org.endGrant(grantId, 'member');
  h.enroll(ana);
  assert.equal((await h.detail()).body.coachStatus, undefined);
});

test('off, malformed and wildcard QA settings cannot open the consent surface', async t => {
  for (const env of [{}, { ...qa, RAILWAY_ENVIRONMENT_NAME: undefined },
    { ...qa, RAILWAY_ENVIRONMENT_NAME: 'production' }, { ...qa, RAILWAY_ENVIRONMENT_ID: undefined },
    { ...qa, RAILWAY_ENVIRONMENT_ID: '2075f410-06b3-475a-9a75-68f27daa28b7' }, { ...qa, RAILWAY_SERVICE_ID: 'wrong-service' }, { ...qa, RAILWAY_PROJECT_ID: undefined },
    { ...qa, VANT_COACH_STATUS_QA_ATHLETES: ana },
    { ...qa, VANT_COACH_STATUS_QA_ATHLETES: [ana, sol, 'qa-3', 'qa-4', ana].join(',') },
    { ...qa, VANT_COACH_STATUS_QA_ATHLETES: [ana, sol, 'qa-3', 'qa-4', coach].join(',') },
    { ...qa, VANT_COACH_STATUS_QA_ATHLETES: qa.VANT_COACH_STATUS_QA_ATHLETES + ',qa-6' }, { ...qa, VANT_COACH_STATUS_QA: '0' },
    { ...qa, VANT_COACH_STATUS_QA_COACH: 'all' }, { ...qa, VANT_COACH_STATUS_QA_ATHLETES: 'all' },
    { ...qa, VANT_COACH_STATUS_QA_ATHLETES: ana + ',*' }]) {
    const h = fixture(t, env);
    assert.equal((await h.consent()).status, 404);
    assert.equal((await h.detail()).body.coachStatus, undefined);
    assert.equal((await h.roster()).body.coachTeam, undefined);
    assert.deepEqual(h.reads, []);
  }
});

test('team counts a verified closed occurrence using a seven-day mature window', async t => {
  const day = '2026-12-15';
  const performed = Date.parse(day + 'T06:00:00Z');
  const installed = Date.parse('2026-12-11T06:00:00Z');
  const trainer = { id: coach, name: coach, kind: 'trainer' };
  const initial = { unit: 'kg', reminder: { tz: 'UTC' }, workouts: [] };
  const scheduled = structuredClone(initial);
  const bundle = compileTrainerProgram({ id: 'p', version: 1, name: 'Synthetic',
    weeks: [{ id: 'w', sessions: [{ id: 's', name: 'Synthetic lift', weekday: 2, slot: 'AM',
      exercises: [{ id: 'lift', exerciseId: '0025', kind: 'strength', sets: 1, reps: 5, load: 30 }] }] }] },
  { trainer, startDate: day, startMode: 'calendar' });
  applyOps(scheduled, [{ op: 'program.install', bundle }], { by: trainer, t: installed });
  reconcileOccurrenceSchedule(initial, scheduled, installed);
  const item = Object.values(scheduled.trainingOccurrences.items).find(row => row.date === day);
  assert.ok(item);
  const start = performed + 60_000;
  const workout = { id: 'verified-synthetic', d: day, scheduledDate: day, start, end: start + 120_000,
    supervised: true, routineId: item.routineId, routineIds: [item.routineId],
    occurrence: { id: item.id, revision: item.revisions[0].id },
    entries: [{ id: '0025', sets: [{ w: 30, r: 5, done: true }] }] };
  const state = structuredClone({ ...scheduled, workouts: [workout] });
  verifyOccurrenceExecutions(scheduled, state, start + 180_000);
  assert.equal(state.trainingOccurrences.items[item.id].workoutId, workout.id);
  const h = fixture(t, qa, { [ana]: state });
  await h.toggle(ana, true);
  assert.deepEqual((await h.roster()).body.coachTeam.adherence, {
    from: '2026-12-11', to: '2026-12-17', denominator: 1, permitted: 1, covered: 1,
    completed: 1, eligible: 1, percent: 100,
  });
  await h.toggle(sol, true);
  const team = (await h.roster()).body.coachTeam;
  assert.equal(team.adherence.covered, 1);
  assert.equal(team.adherence.percent, null);
  assert.equal(team.readiness.denominator, 2);
  assert.equal(team.readiness.distribution.noData, 2);
});

test('team adherence weights eligible occurrences and preserves observed zero vs missing', () => {
  const row = (completed, eligible, status = 'available') => ({
    status: null, adherence: { coverage: { status }, summary: { adherence: { completed, eligible } } },
  });
  const today = '2026-12-26';
  const weighted = coachTeam([row(2, 2), row(1, 6)], today).adherence;
  assert.equal(weighted.percent, 37.5);
  assert.equal(weighted.completed, 3);
  assert.equal(weighted.eligible, 8);
  assert.equal(coachTeam([row(0, 2)], today).adherence.percent, 0);
  assert.equal(coachTeam([row(0, 0, 'empty')], today).adherence.percent, null);
  assert.equal(coachTeam([row(2, 2), row(0, 0, 'partial')], today).adherence.percent, null);
});

test('Status fails closed when any training category is private, the source grant ends, or the session expires', async t => {
  const h = fixture(t);
  const context = (await h.consent()).body;
  assert.equal((await h.toggle(ana, true)).status, 200);
  assert.equal((await h.toggle(ana, false, false, { revision: context.revision })).status, 409);
  assert.ok((await h.detail()).body.coachStatus);
  assert.match((await h.detail()).headers['Cache-Control'], /no-store/);
  assert.match((await h.roster()).headers['Cache-Control'], /no-store/);
  const consentUrl = endpoint + '?grantId=' + context.grantId;
  assert.equal((await h.call(ana, 'GET', consentUrl, undefined, { expired: true })).status, 401);
  assert.equal((await h.call(coach, 'GET', '/api/trainer/member?id=' + ana,
    undefined, { expired: true })).body.coachStatus, undefined);
  assert.equal((await h.call(ana, 'GET', consentUrl, undefined, { insecure: true })).status, 404);
  const grant = h.org.grant(context.grantId);
  grant.offerUntil = now - 1;
  assert.equal((await h.detail()).body.coachStatus, undefined);
  delete grant.offerUntil;
  for (const category of Object.keys(scopes)) {
    grant.scopes[category] = 'off';
    assert.equal((await h.detail()).body.coachStatus, undefined, category);
    assert.equal((await h.roster()).body.coachTeam, undefined, category);
    assert.equal((await h.consent()).body.canExpand, false, category);
    grant.scopes[category] = 'view';
  }
  h.org.get().consents.find(row => row.id === grant.consentId).revokedAt = now;
  assert.equal((await h.detail()).body.coachStatus, undefined);
});

test('physiology is separately scoped and revoking the HealthSync source clears every derived wearable value', async t => {
  let sourceConsent = null;
  let availableRows = [];
  const days = Array.from({ length: 8 }, (_, i) => Date.UTC(2026, 11, 19 + i, 5));
  const rows = days.flatMap((endAt, i) => [
    { metric: 'hrv', id: 'raw-hrv-' + i, method: 'sdnn', unit: 'ms', value: 38 },
    { metric: 'rhr', id: 'raw-rhr-' + i, method: 'resting-heart-rate', unit: 'bpm', value: 52 },
  ].map(row => ({ ...row, athleteId: ana, valid: true, provider: 'Synthetic', series: 'private-device',
    protocol: 'waking', endAt, dailySummary: false })));
  rows.push({ metric: 'sleep', id: 'raw-sleep', athleteId: ana, valid: true, provider: 'Synthetic',
    endAt: days.at(-1), kind: 'vant-sleep-score', protocol: 'main-sleep', source: 'direct',
    coverage: 'high', durationMinutes: 465, value: 91 });
  const h = fixture(t, qa, {}, { readPhysiology: () => availableRows, readPhysiologyConsent: () => sourceConsent });
  assert.equal(h.input(ana, '2026-12-26', 480).status, 200);
  sourceConsent = 'active';
  availableRows = rows;
  assert.equal((await h.toggle(ana, true)).status, 200);
  const files = () => fs.readdirSync(h.dir).filter(name => name.startsWith('readiness-'))
    .map(name => fs.readFileSync(path.join(h.dir, name), 'utf8'));
  const before = files();
  let projection = (await h.detail()).body.coachStatus;
  assert.equal(projection.sleepMinutes, 465);
  assert.equal(projection.physiology, undefined);
  const withoutPhysiology = projection.metrics.readiness;
  assert.equal((await h.toggle(ana, true, true)).status, 200);
  projection = (await h.detail()).body.coachStatus;
  assert.deepEqual(projection.physiology, { hrvMs: 38, restingHeartRateBpm: 52 });
  assert.doesNotMatch(JSON.stringify(projection), /raw-|private-device|Synthetic/);
  assert.equal((await h.toggle(ana, true, false)).status, 200);
  projection = (await h.detail()).body.coachStatus;
  assert.equal(projection.physiology, undefined);
  assert.deepEqual(projection.metrics.readiness, withoutPhysiology);
  assert.equal((await h.toggle(ana, true, true)).status, 200);
  sourceConsent = null;
  projection = (await h.detail()).body.coachStatus;
  assert.deepEqual(projection.physiology, { hrvMs: null, restingHeartRateBpm: null });
  assert.equal(projection.sleepMinutes, 480);
  assert.equal(projection.days.at(-1).sleepMinutes, 480);
  assert.deepEqual(files(), before);
});

test('a paused or restricted direct grant can be inspected and reduced by the athlete, never enlarged', async t => {
  const h = fixture(t);
  assert.equal((await h.toggle(ana, true, true)).status, 200);
  h.org.setFreeTrainer(coach, false);
  const paused = await h.consent();
  assert.equal(paused.status, 200);
  assert.equal(paused.body.canExpand, false);
  assert.equal((await h.toggle(ana, true, false)).status, 200);
  assert.equal((await h.toggle(ana, true, true)).status, 404);
  assert.equal((await h.toggle(ana, false)).status, 200);
  assert.equal((await h.toggle(ana, true)).status, 404);
  h.org.setFreeTrainer(coach, true);
  assert.equal((await h.detail()).body.coachStatus, undefined);
  assert.equal((await h.consent()).body.canExpand, true);
});
