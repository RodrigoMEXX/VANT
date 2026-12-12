import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agendaContext, agendaDates, agendaRecord, agendaSummary, projectAgenda } from '../trainers/agenda.js';
import { compileTrainerProgram } from '../trainers/program-compile.js';
import { dashboardRoutes } from '../trainers/dashboard-routes.js';

const monday = '2026-11-23';
const tuesday = '2026-11-24';
const thursday = '2026-11-26';
const stamp = Date.parse('2026-11-21T20:00:00Z');
const trainer = { id: 'coach', name: 'Coach' };
const member = { id: 'ana', name: 'Ana demo' };
const program = { id: 'p1', version: 1, name: 'Hybrid demo', weeks: [{ id: 'w1', sessions: [
  { id: 'am', weekday: 1, slot: 'AM', name: 'Lift', exercises: [{ id: 'squat', exerciseId: '0025', sets: 3, reps: 8, note: 'Technique' }] },
  { id: 'pm', weekday: 1, slot: 'custom', slotLabel: '18:30', name: 'Run', exercises: [{ id: 'run', name: 'Intervals', kind: 'running', sets: 4, distance: 200, distanceUnit: 'm' }] },
] }] };

function fixture(startDate = monday, startMode = 'calendar') {
  const bundle = compileTrainerProgram(program, { trainer, startDate, startMode });
  const S = { programme: bundle.run, programmes: { [bundle.programme.id]: { ...bundle.programme, _ts: stamp } },
    routines: bundle.routines.map(row => ({ ...row, _ts: stamp })), customEx: bundle.customExercises, unit: 'kg' };
  const context = { trainerId: trainer.id, memberId: member.id, programmes: { p1: { published: program } },
    levels: { plans: 'apply', workouts: 'view' }, grantId: 'grant', now: Date.parse(monday) };
  return { S, bundle, context };
}

test('uses installed prescriptions and dates, with distinct double sessions and custom slots', () => {
  const { S, context } = fixture();
  const [am, pm] = S.routines;
  am.name = 'Individual prescription';
  const rows = projectAgenda(S, agendaDates(monday, tuesday), agendaContext(S, context));
  assert.deepEqual(rows.map(({ name, slotLabel, routineId, total }) => [name, slotLabel, routineId, total]), [
    ['Individual prescription', 'AM', am.id, 2], ['Run', '18:30', pm.id, 2],
  ]);
  assert.notEqual(rows[0].revision, rows[1].revision);
  assert.notEqual(rows[0].id, projectAgenda(S, [monday], agendaContext(S, { ...context, memberId: 'sol' }))[0].id);
  const exact = fixture(thursday, 'exact');
  assert.deepEqual(projectAgenda(exact.S, agendaDates(monday, thursday), agendaContext(exact.S, exact.context)).map(row => row.date), [thursday, thursday]);
  assert.deepEqual(agendaDates('2026-11-31', '2026-12-02'), []);
  assert.deepEqual(agendaDates(monday, '2026-12-02'), []);
});

test('separates open suggestions, and only reports a date move supported by the installed schedule and accepted request', () => {
  const { S, bundle, context } = fixture();
  const [am, pm] = S.routines;
  S.supervisedSchedule = { [monday]: [am.id], [tuesday]: [pm.id] };
  S.scheduleRequests = [{ trainerId: trainer.id, grantId: 'grant', programmeId: bundle.programme.id, version: 1,
    sourceDate: monday, targetDate: tuesday, routineId: pm.id, status: 'accepted', answeredAt: stamp }];
  const contextWithRequests = agendaContext(S, context);
  const rows = projectAgenda(S, [monday, tuesday], contextWithRequests, [{ id: 'open', ops: [{ op: 'program.install', bundle }] }]);
  assert.deepEqual(rows.filter(row => !row.pending).map(row => [row.date, row.status, row.sourceDate]), [
    [monday, 'scheduled', undefined], [tuesday, 'rescheduled', monday],
  ]);
  assert.equal(rows.filter(row => row.pending).length, 2);
  assert.ok(rows.filter(row => row.pending).every(row => !row.routineId && row.suggestionId === 'open'));
  delete S.supervisedSchedule[tuesday];
  assert.equal(projectAgenda(S, [tuesday], contextWithRequests).length, 0);
  S.supervisedSchedule[monday] = [am.id, am.id];
  assert.equal(projectAgenda(S, [monday], contextWithRequests)[0].routineId, undefined, 'ambiguous slot falls back to the plan');
});

test('matches only one supervised, explicitly scheduled record for the routine and its revision', () => {
  const { S, context } = fixture();
  const [am, pm] = S.routines;
  const run = { id: 'verified', d: tuesday, scheduledDate: monday, start: stamp + 1, end: stamp + 2, supervised: true,
    routineId: pm.id, routineIds: [pm.id], partial: true, entries: [], note: 'Private note' };
  S.workouts = [
    { ...run, id: 'same-day', d: monday, scheduledDate: undefined, routineId: am.id, routineIds: [am.id] },
    { ...run, id: 'record-from-old-prescription', routineId: am.id, routineIds: [am.id], start: stamp - 1 },
    { ...run, id: 'freestyle', routineId: null, routineIds: [] }, run,
  ];
  const ctx = agendaContext(S, { ...context, now: Date.parse(tuesday) });
  const [lift, intervals] = projectAgenda(S, [monday], ctx);
  assert.equal(lift.status, 'unknown');
  assert.equal(intervals.status, 'partial');
  assert.equal(agendaSummary(intervals).workout, undefined);
  assert.equal(agendaRecord(intervals.workout, S, false).record.note, undefined);
  assert.equal(agendaRecord(intervals.workout, S, true).record.note, 'Private note');
  run.partial = false;
  assert.equal(projectAgenda(S, [monday], ctx)[1].status, 'completed');
  S.workouts.push({ ...run, id: 'duplicate' });
  assert.equal(projectAgenda(S, [monday], ctx)[1].status, 'unknown');
  assert.equal(projectAgenda(S, [monday], { ...ctx, levels: { workouts: 'off' } })[1].workout, undefined);
});

test('roster and directly opened detail enforce current plan and workout permissions', async () => {
  const { S } = fixture();
  const grant = { id: 'grant', memberId: member.id, granteeId: trainer.id, kind: 'trainer', status: 'active' };
  const people = { [member.id]: member, [trainer.id]: trainer };
  const rows = { [member.id]: S, [trainer.id]: { trainerPrograms: { p1: { published: program } } } };
  const levels = { plans: 'view', workouts: 'view' };
  let paused = null;
  const routes = dashboardRoutes({
    org: { get: () => ({ grants: [grant] }), grant: () => grant, isFreeTrainer: () => true, rolesOf: () => ({ staff: [] }) },
    perms: { can: (_actor, action, _target, category) => levels[category] && action === 'view'
      ? { ok: true, via: grant.id, level: levels[category] } : { ok: false } },
    log: { inbox: () => [], noteAccess() {} },
    state: { read: id => rows[id] },
    helpers: { guard: (_budget, run) => (req, res) => run(req, res, trainer), person: id => people[id],
      pausedWhy: () => paused, idOf: id => id },
    userById: id => people[id],
    json: (res, status, value) => Object.assign(res, { status, value }),
  });
  const call = async (path, search) => {
    const res = {};
    await routes['GET ' + path]({ url: path + '?' + new URLSearchParams(search) }, res);
    return res;
  };
  const roster = () => call('/api/trainer/members', { agendaFrom: monday });
  const [one] = (await roster()).value.agenda;
  const routine = S.routines[0];
  S.workouts = [{ id: 'r1', d: monday, scheduledDate: monday, routineId: routine.id, supervised: true,
    start: stamp + 1, end: stamp + 2, entries: [], note: 'shared only with notes' }];
  const detail = (revision = one.revision) => call('/api/trainer/assigned-plan', { id: member.id, date: monday, routine: one.routineId, revision });
  assert.equal((await detail()).value.result.record.id, 'r1');
  assert.equal((await detail()).value.result.record.note, undefined);
  assert.deepEqual((await detail()).value.prescription.routines.map(r => r.id), [one.routineId]);
  assert.equal((await detail('stale')).value.session, null);
  delete levels.workouts;
  assert.equal((await detail()).value.result, null);
  paused = 'role-ended';
  assert.equal((await detail()).status, 403);
  assert.deepEqual((await roster()).value.agenda, []);
  paused = null;
  delete levels.plans;
  assert.equal((await detail()).status, 403);
  assert.deepEqual((await roster()).value.agenda, []);
});
