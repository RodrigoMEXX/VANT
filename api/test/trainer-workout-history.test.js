import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPermissions } from '../permissions.js';
import { dashboardRoutes } from '../trainers/dashboard-routes.js';
import { readWorkoutRange } from '../trainers/workout-history.js';

const date = '2026-11-26';
const before = '2026-11-25';
const start = Date.parse(date + 'T10:00:00Z');
const trainer = { id: 'coach', name: 'Coach' };
const lead = { id: 'lead', name: 'Lead' };
const other = { id: 'other', name: 'Other coach' };
const members = ['ana', 'sol', 'paused', 'unknown'].map(id => ({ id, name: id }));
const people = Object.fromEntries([trainer, lead, other, ...members].map(person => [person.id, person]));
const workout = (id, extra = {}) => ({
  id, d: date, start, end: start + 60000, entries: [{ id: 'fixture-ex', sets: [{ w: 0, r: 0, done: true }, { done: true }] }],
  note: 'Private note', ...extra,
});

function fixture({ managed = false } = {}) {
  const grants = ['ana', 'sol', 'paused'].map(memberId => ({
    id: 'g-' + memberId, kind: 'trainer', memberId, granteeId: trainer.id, status: 'active',
    gymId: memberId === 'paused' ? 'ended' : null,
    scopes: { workouts: 'view', metrics: 'view', plans: 'view', notes: 'off' },
  }));
  grants.push({ ...grants[0], id: 'g-other', granteeId: other.id });
  grants.push({ ...grants[0], id: 'g-lead', granteeId: 'gym', gymId: 'gym', kind: 'lead' });
  const store = {
    grants, trainers: [{ userId: trainer.id }, { userId: other.id }], gyms: [{ id: 'ended' }, { id: 'gym' }],
    staff: [{ gymId: 'gym', userId: lead.id, role: 'lead' }], memberships: [{ gymId: 'gym', userId: 'ana' }],
  };
  const org = {
    get: () => store, grant: id => grants.find(row => row.id === id),
    gym: id => store.gyms.find(row => row.id === id), staffOf: (gymId, userId, role) => store.staff.find(row =>
      row.gymId === gymId && row.userId === userId && row.role === role && !row.until),
  };
  const users = id => people[id];
  const access = managed ? { grant: row => row.id === 'g-ana', visibleGrant: row => row.id === 'g-ana' } : null;
  const perms = createPermissions({ org, userById: users, isAdmin: () => false, flags: () => ({ trainers: true }), managed: access });
  const profiles = {
    ana: { unit: 'kg', workouts: [
      ...Array.from({ length: 108 }, (_, index) => workout('w' + String(index).padStart(3, '0'))),
      workout('missing-start-A', { start: undefined, end: undefined }),
      workout('missing-start-B', { start: null, end: null }),
      workout(undefined, { start: undefined }),
      workout(undefined, { start: undefined, partial: true, entries: [] }),
      workout('older', { d: before, start: start - 86400000, end: start - 86400000 + 60000 }),
      workout('undated', { d: '2026-02-31' }),
    ], customEx: [{ id: 'fixture-ex', name: 'Synthetic exercise' }], routines: [] },
    sol: { workouts: [workout('sol')] },
  };
  const reads = [];
  const routes = dashboardRoutes({
    historySecret: 'synthetic-test-secret', org, perms, userById: users,
    state: { read: id => { reads.push(id); return profiles[id]; } },
    helpers: { guard: (_budget, fn) => fn, idOf: id => id, person: users, pausedWhy: () => null, managed: access },
    log: { inbox: () => [{ id: 'c', kind: 'comment', from: { id: trainer.id }, workoutId: 'w107', text: 'Coach comment' }], undos: () => [], noteAccess() {} },
    json: (res, status, body) => Object.assign(res, { status, body }),
  });
  const call = async (query = {}, actor = trainer) => {
    const result = {};
    await routes['GET /api/trainer/member']({ url: '/api/trainer/member?' + new URLSearchParams({ id: 'ana', ...query }) }, result, actor);
    return result;
  };
  return { call, profiles, reads, store };
}

test('streams >100 same-day records through a stable cursor with deterministic ties and legacy records', async () => {
  const { call, profiles } = fixture();
  const query = { history: 'stable', from: date, to: date, limit: '17', timeZone: 'America/Mexico_City' };
  let cursor;
  const records = [];
  do {
    const response = await call({ ...query, ...(cursor ? { cursor } : {}) });
    assert.equal(response.status, 200);
    const { history, workouts, notes, metrics, plans, comments } = response.body;
    assert.equal(history.athleteId, 'ana');
    assert.deepEqual(history.coverage, { status: 'partial', records: 112, partialRecords: 1, missingStart: 4, undatedRecords: 1 });
    assert.equal(history.timeZone, query.timeZone);
    assert.equal(history.dateBasis, 'stored-date');
    assert.deepEqual(history.permissions, { workouts: 'view', notes: 'off' });
    assert.equal(workouts.list[0].note, undefined);
    assert.equal(notes ?? metrics ?? plans, undefined);
    assert.equal(comments.length, cursor ? 0 : 1);
    records.push(...workouts.list);
    cursor = history.nextCursor;
  } while (cursor);
  assert.equal(new Set(records.map(row => row.historyKey)).size, 112);
  assert.equal(records[0].id, 'w107');
  assert.equal(records[1].id, 'w106');
  assert.ok(records.slice(-4).every(row => row.start === null));
  assert.equal(records[0].entries[0].sets[0].w, 0);
  assert.equal(Object.hasOwn(records[0].entries[0].sets[1], 'w'), false);
  assert.deepEqual(records, readWorkoutRange(profiles.ana, query).list);
});

test('validates the signed cursor, query parameters, athlete and caller before reading state', async () => {
  const { call, reads } = fixture();
  const query = { history: 'stable', limit: '2', timeZone: 'UTC' };
  const first = (await call(query)).body;
  const cursor = first.history.nextCursor;
  const tampered = (cursor[0] === 'a' ? 'b' : 'a') + cursor.slice(1);
  reads.length = 0;
  for (const override of [{ cursor: 'invalid' }, { cursor: tampered }, { cursor, id: 'sol' },
    { cursor, timeZone: 'America/Mexico_City' }, { cursor, from: date }, { cursor, limit: '3' }]) {
    const response = await call({ ...query, ...override });
    assert.equal(response.status, 400);
    assert.equal(response.body.code, 'invalid-history-cursor');
  }
  assert.equal((await call({ ...query, cursor }, other)).status, 400);
  for (const params of [{ limit: '101' }, { timeZone: 'Invalid/Zone' }, { from: '2026-02-31' },
    { from: date, to: before }, { before }]) {
    assert.equal((await call({ ...query, ...params })).body.code, 'invalid-history-query');
  }
  assert.deepEqual(reads, []);
});

test('restarts on an in-range sync or edit, allows out-of-range additions and includes backfilled sessions after restart', async () => {
  const { call, profiles } = fixture();
  const query = { history: 'stable', from: date, to: date, limit: '2' };
  const first = (await call(query)).body;
  const next = () => call({ ...query, cursor: first.history.nextCursor });
  profiles.ana.workouts.push(workout('outside', { d: '2026-11-20' }));
  assert.equal((await next()).status, 200);
  const old = profiles.ana.workouts.find(row => row.id === 'w090');
  old.name = 'edited';
  assert.equal((await next()).body.code, 'stale-history-cursor');
  delete old.name;
  assert.equal((await next()).status, 200);
  profiles.ana.workouts.push(workout('added', { start: start + 30000 }));
  const stale = await next();
  assert.equal(stale.status, 409);
  assert.equal(stale.body.workouts, undefined);
  const restart = (await call(query)).body;
  assert.equal(restart.workouts.list[0].id, 'added');
  assert.equal(restart.history.coverage.records, 113);
});

test('reauthorizes withdrawals and handles limited, empty, unavailable and paused histories', async () => {
  const { call, reads, store, profiles } = fixture();
  const query = { history: 'stable', limit: '10' };
  const [grant] = store.grants;
  grant.scopes.notes = 'view';
  const withNotes = await call(query);
  assert.equal(withNotes.body.workouts.list[0].note, 'Private note');
  grant.scopes.notes = 'off';
  const cursor = withNotes.body.history.nextCursor;
  assert.equal((await call({ ...query, cursor })).status, 409);
  const current = (await call(query)).body.history.nextCursor;
  grant.scopes.workouts = 'off';
  reads.length = 0;
  assert.equal((await call({ ...query, cursor: current })).status, 403);
  const hidden = (await call(query)).body;
  assert.deepEqual(hidden.history.coverage, { status: 'not-shared', records: null });
  assert.equal(hidden.workouts, undefined);
  assert.equal((await call({ ...query, id: 'paused' })).status, 403);
  assert.equal((await call({ ...query, id: 'unknown' })).status, 404);
  assert.deepEqual(reads, []);
  profiles.sol.workouts = [];
  assert.equal((await call({ ...query, id: 'sol' })).body.history.coverage.status, 'empty');
  delete profiles.sol;
  assert.equal((await call({ ...query, id: 'sol' })).body.history.coverage.status, 'unavailable');
});

test('retains gym-lead restrictions, managed access and the legacy before-date contract', async () => {
  const { call, store } = fixture();
  const query = { history: 'stable', limit: '1' };
  const leadPage = await call(query, lead);
  assert.equal(leadPage.body.history.permissions.workouts, 'view');
  store.memberships[0].until = Date.now();
  assert.equal((await call({ ...query, cursor: leadPage.body.history.nextCursor }, lead)).status, 403);
  const legacy = (await call({ limit: '1' })).body;
  assert.equal(legacy.history, undefined);
  assert.equal(legacy.workouts.next, date);
  assert.equal((await call({ before: legacy.workouts.next })).body.workouts.list[0].id, 'older');
  const profile = (await call({ ...query, history: 'profile' })).body;
  assert.equal(profile.member.id, 'ana');
  assert.equal(profile.workouts.next, null);
  assert.ok(profile.history.nextCursor);
  const managed = fixture({ managed: true });
  assert.equal((await managed.call(query)).status, 200);
  assert.equal((await managed.call({ ...query, id: 'sol' })).status, 403);
});
