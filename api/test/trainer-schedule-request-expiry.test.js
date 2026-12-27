import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scheduleRequestRoutes } from '../trainers/schedule-requests.js';
import { assignedDay } from '../trainers/supervised.js';

const coach = { id: 'coach', name: 'Coach' }, athlete = { id: 'athlete', name: 'Athlete' }, stranger = { id: 'other', name: 'Other' };
const sourceDate = '2026-12-21', targetDate = '2026-12-23';
const src = { kind: 'trainer-program', trainerId: coach.id, programId: 'plan', version: 1 };
const fixture = ({ via = () => 'grant', oldGrant = false, target = targetDate, sameWeek = true, live = false, apply = true } = {}) => {
  let now = Date.parse('2026-12-25T12:00:00Z'), writes = 0, active = live, mayApply = apply, revokeAtWrite = false, writing = false;
  let S = {
    reminder: { tz: 'America/Mexico_City' },
    programme: { id: 'plan', startsOn: sourceDate, startedOn: sourceDate, startMode: 'calendar', occurrenceRun: 'run1' },
    programmes: { plan: { id: 'plan', src: { ...src }, weeks: [{ id: 'week', days: { 1: ['r'], 5: ['other'] } }] } },
    routines: ['r', 'other'].map(id => ({ id, name: id, origin: { ...src, weekId: 'week' }, ex: [{ id: '0025' }] })),
    workouts: [{ id: 'unrelated', routineId: 'other', d: '2026-12-25' }],
    scheduleRequests: [{ id: 'request', grantId: oldGrant ? 'previous' : 'grant', trainerId: coach.id, programmeId: 'plan', version: 1,
      sourceDate, targetDate: target, routineId: 'r', sameWeek, status: 'pending', createdAt: Date.parse('2026-12-21T13:00Z') }],
  };
  const grant = { id: 'grant', status: 'active', kind: 'trainer', memberId: athlete.id, granteeId: coach.id };
  const routes = scheduleRequestRoutes({ json: (res, status, body) => Object.assign(res, { status, body }), readBody: async req => req.body,
    userById: id => [coach, athlete, stranger].find(u => u.id === id), org: { get: () => ({ grants: [grant] }), isFreeTrainer: () => true },
    perms: { can: (_user, action) => ({ ok: action !== 'apply' || mayApply, via: via(action, writing) }) }, supervised: id => id === athlete.id,
    liveWorkout: () => active, state: { read: () => S, write: (_id, fn, opts = {}) => {
      writing = true;
      if (revokeAtWrite) grant.status = 'ended';
      const next = structuredClone(S), result = fn(next, now); if (!opts.skipIf?.(result)) { S = next; writes++; } return result;
    } }, guard: (_, fn) => fn });
  async function call(route, user, body) {
    const res = {}, orig = Date.now; Date.now = () => now;
    try { await routes[route]({ body }, res, user); } catch (e) { return { status: e.status, code: e.code }; } finally { Date.now = orig; }
    return res;
  }
  return { call, state: () => S, writes: () => writes, setNow: iso => { now = Date.parse(iso); }, setLive: v => { active = v; }, setApply: v => { mayApply = v; }, revokeAtWrite: () => { revokeAtWrite = true; } };
};
const coachList = h => h.call('GET /api/trainer/schedule-requests', coach);
const athleteList = h => h.call('GET /api/sharing/schedule-requests', athlete);
const answer = (h, accept, by = coach, id = 'request') => h.call('POST /api/trainer/schedule-requests/answer', by, { id, accept });
const submit = (h, target = '2026-12-26') => h.call('POST /api/sharing/schedule-request', athlete, { sourceDate, targetDate: target, routineId: 'r' });
const unchangedPlan = S => { const { scheduleRequests: _, ...p } = S; return p; };

test('expired request projects terminal reason without GET writes; closing it is idempotent and preserves the plan', async () => {
  const h = fixture(), before = structuredClone(h.state());
  let row = (await coachList(h)).body.requests[0];
  assert.equal(row.status, 'expired'); assert.equal(row.reason, 'target-past'); assert.equal(row.canApply, false); assert.equal(row.needsClosure, true);
  assert.equal((await athleteList(h)).body.requests[0].status, 'expired'); assert.equal(h.writes(), 0); assert.deepEqual(h.state(), before);
  assert.deepEqual(await answer(h, true), { status: 409, code: 'target-past' });
  assert.equal((await answer(h, false)).body.request.status, 'expired'); assert.equal(h.writes(), 1);
  assert.equal(h.state().scheduleRequests[0].closeReason, 'target-past');
  assert.equal((await answer(h, false)).body.request.status, 'expired'); assert.equal(h.writes(), 1);
  assert.equal((await coachList(h)).body.requests[0].needsClosure, false);
  assert.deepEqual(unchangedPlan(h.state()), unchangedPlan(before));
});

test('expired pending does not block new request; stale grant is not exposed to new or stranger coach', async () => {
  const h = fixture(), before = structuredClone(h.state());
  const made = await submit(h); assert.equal(made.status, 200);
  assert.equal(made.body.request.status, 'pending'); assert.equal(h.state().scheduleRequests[0].status, 'expired');
  assert.equal(h.state().scheduleRequests.filter(r => r.status === 'pending').length, 1);
  assert.equal((await submit(h)).body.request.id, made.body.request.id);
  assert.deepEqual(unchangedPlan(h.state()), unchangedPlan(before));
  const orphan = fixture({ oldGrant: true, target: '2026-12-26' });
  const row = (await athleteList(orphan)).body.requests[0]; assert.equal(row.status, 'superseded'); assert.equal(row.reason, 'connection-changed');
  assert.deepEqual((await coachList(orphan)).body.requests, []);
  for (const actor of [coach, stranger]) for (const accept of [false,true]) assert.deepEqual(await answer(orphan,accept,actor), { status:404, code:'no-request' });
  assert.equal((await submit(orphan)).status, 200); assert.equal(orphan.state().scheduleRequests[0].status, 'superseded');
});

test('valid request still respects scope, live workout, and atomic decision; no midnight UTC false expiry', async () => {
  const h = fixture({ target:'2026-12-25', live:true });
  h.setNow('2026-12-26T02:00:00Z'); // still Dec 25 in America/Mexico_City
  let row = (await coachList(h)).body.requests[0]; assert.equal(row.status,'pending'); assert.equal(row.reason,'active-session'); assert.equal(row.canApply,false);
  assert.deepEqual(await answer(h,true), { status:409, code:'active-session' });
  h.setLive(false); h.setApply(false);
  assert.deepEqual(await answer(h,true), { status:403, code:'level' });
  assert.equal((await coachList(h)).body.requests[0].canApply,false);
  assert.deepEqual(await answer(h,false,stranger),{status:404,code:'no-request'});
  h.setApply(true); assert.equal((await answer(h,true)).body.request.status,'accepted');
  assert.deepEqual(assignedDay(h.state(),sourceDate).ids,[]);
  assert.deepEqual(assignedDay(h.state(),'2026-12-25').ids,['other','r']);
  assert.equal((await answer(h,true)).body.request.status,'accepted'); assert.equal(h.writes(),1);
  assert.deepEqual(await answer(h,false),{status:409,code:'request-closed'});
});

test('cross-week manual request stays pending, can reject; changed assignment cannot accept but can close safely', async () => {
  const h = fixture({ target:'2026-12-29',sameWeek:false });
  const row = (await coachList(h)).body.requests[0]; assert.equal(row.status,'pending'); assert.equal(row.reason,'outside-week');
  assert.deepEqual(await answer(h,true),{status:409,code:'outside-week'}); assert.equal((await answer(h,false)).body.request.status,'rejected');
  const changed = fixture({ target:'2026-12-26' }); changed.state().programmes.plan.src.version=2; const before=structuredClone(changed.state());
  assert.equal((await coachList(changed)).body.requests[0].status,'superseded');
  assert.deepEqual(await answer(changed,true),{status:409,code:'schedule-changed'}); assert.equal((await answer(changed,false)).body.request.status,'superseded');
  assert.deepEqual(unchangedPlan(changed.state()),unchangedPlan(before));
});


test('new run identity is bound without exposing internals; superseded rows and cap do not block valid requests', async () => {
  const h = fixture();
  h.state().scheduleRequests = Array.from({length:100}, (_, i) => ({ ...h.state().scheduleRequests[0], id: 'old'+i }));
  const next = await submit(h); assert.equal(next.status, 200);
  assert.equal(h.state().scheduleRequests.filter(r => r.status === 'pending').length,1);
  assert.equal(h.state().scheduleRequests.filter(r => r.status === 'expired').length,100);
  assert.ok(h.state().scheduleRequests.at(-1).runRef);
  for(const key of ['runRef','occurrenceId','grantId','trainerId','programmeId','version']) assert.equal(next.body.request[key],undefined);
  h.state().programme.occurrenceRun='run2';
  assert.equal((await athleteList(h)).body.requests[0].status,'superseded');
  assert.equal((await answer(h,true,coach,next.body.request.id)).code,'schedule-changed');
});

test('grant revoked between lookup and write cannot close; active or read-only coach can decline an otherwise valid request', async () => {
  const race=fixture({target:'2026-12-26'}), before=structuredClone(race.state()); race.revokeAtWrite();
  assert.deepEqual(await answer(race,false),{status:404,code:'no-request'});
  assert.deepEqual(race.state(),before);assert.equal(race.writes(),0);
  const live=fixture({target:'2026-12-26',live:true,apply:false}), beforeLive=structuredClone(live.state());
  assert.equal((await answer(live,false)).body.request.status,'rejected');
  assert.deepEqual(unchangedPlan(live.state()),unchangedPlan(beforeLive));
});

test('request with a target already containing the same routine is rejected, not instantly trapped', async () => {
  const h=fixture();h.state().supervisedSchedule={'2026-12-26':['r']};const before=structuredClone(h.state());
  assert.deepEqual(await submit(h),{status:409,code:'schedule-changed'});assert.deepEqual(h.state(),before);
});

test('L2 refuses another permission via for listing, submission and apply', async () => {
  const h = fixture({ target: '2026-12-26', via: () => 'other' });
  assert.deepEqual((await coachList(h)).body.requests, []);
  assert.equal((await athleteList(h)).body.requests[0].reason, 'connection-changed');
  assert.equal((await submit(h)).status, 403);
  const split = fixture({ target: '2026-12-26', via: action => action === 'view' ? 'grant' : 'other' });
  assert.equal((await coachList(split)).body.requests[0].canApply, false);
  assert.equal((await answer(split, true)).status, 403);
  assert.equal(split.writes(), 0);
});

test('L2 refuses ambiguous source even for legacy requests and leaves history intact', async () => {
  const h = fixture({ target: '2026-12-26' });
  const item = { run: 'run1', trainerId: coach.id, programId: 'plan', date: sourceDate, routineId: 'r' };
  h.state().trainingOccurrences = { items: { a: { ...item, id: 'a' }, b: { ...item, id: 'b' } } };
  const before = structuredClone(h.state());
  assert.equal((await answer(h, true)).status, 409);
  assert.deepEqual(h.state(), before);
});

test('L2 denies a replaced via in the atomic answer even when the old grant row still exists', async () => {
  const h = fixture({ target: '2026-12-26', via: (_, writing) => writing ? 'replacement' : 'grant' });
  assert.equal((await coachList(h)).body.requests[0].canApply, true);
  assert.equal((await answer(h, true)).status, 404);
  assert.equal(h.writes(), 0);
});

test('L2 protects a stored active source during request approval without live presence', async () => {
  const h = fixture({ target: '2026-12-26' });
  h.state().active = { routineIds: ['r'], scheduledDate: sourceDate };
  assert.deepEqual(await answer(h, true), { status: 409, code: 'active-session' });
  assert.equal(h.writes(), 0);
});
