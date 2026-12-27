import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardRoutes } from '../trainers/dashboard-routes.js';
import { applyRestores, OpError } from '../trainers/ops.js';
import { assignedDay } from '../trainers/supervised.js';

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const publishedProgram = () => ({
  id: 'p1', name: 'Draft', version: 2, status: 'published',
  published: {
    version: 2, name: 'Fuerza', weeks: [
      { id: 'w1', sessions: [{ id: 's1', weekday: 1, slot: 'AM', name: 'Día 1', exercises: [{ id: 'e1', exerciseId: '0025', name: 'Press', sets: 3, reps: 8 }] }] },
      { id: 'w2', sessions: [{ id: 's2', weekday: 3, slot: 'PM', name: 'Día 3 PM', exercises: [{ id: 'e2', name: 'Remo personal', personal: true, video: 'https://media.example/row.mp4' }] }] },
    ],
  },
});
const memberState = () => ({ routines: [], customEx: [], programmes: {}, programme: null, week: {}, dayPlan: {}, workouts: [], edited: {} });

function harness({ rateLimited = false, liveWorkout = () => false } = {}) {
  const trainer = { id: 'trainer', name: 'Roy' };
  const users = new Map([
    ['trainer', trainer], ['apply', { id: 'apply', name: 'Ana' }], ['suggest', { id: 'suggest', name: 'Sol' }],
    ['off', { id: 'off', name: 'Olga' }], ['disabled', { id: 'disabled', name: 'Dina', disabled: true }],
    ['nosync', { id: 'nosync', name: 'Nora' }], ['bad', { id: 'bad', name: 'Beto' }], ['limited', { id: 'limited', name: 'Luz' }],
  ]);
  const levels = { apply: 'apply', suggest: 'suggest', off: 'off', disabled: 'apply', nosync: 'apply', bad: 'apply', limited: 'apply' };
  const states = new Map([
    ['trainer', { routines: [], customEx: [], trainerPrograms: { p1: publishedProgram() }, trainerProgramAssignments: {} }],
    ['apply', memberState()], ['suggest', memberState()], ['off', memberState()], ['bad', memberState()], ['limited', memberState()],
  ]);
  const undos = [], inbox = [], notifications = [];
  let serial = 0;
  const state = {
    read: id => states.has(id) ? states.get(id) : null,
    write: (id, fn, { create = false } = {}) => {
      if (id === 'bad') throw new OpError(409, 'bad-profile', 'profile cannot be updated');
      const current = states.get(id) || (create ? memberState() : null);
      if (!current) throw new OpError(409, 'not-synced', 'profile has not synced');
      const result = fn(current, Date.parse('2026-11-09T12:00:00Z') + serial++);
      states.set(id, current);
      return result;
    },
  };
  const visible = id => users.has(id) && !users.get(id).disabled && id !== 'ghost';
  const perms = { can: (_user, action, { memberId }, category) => {
    if (!visible(memberId)) return { ok: false, status: 404, reason: 'not-shared' };
    if (action === 'view') return { ok: category === 'plans' || category === 'metrics', status: 200, level: category === 'plans' ? levels[memberId] : 'view', via: `g-${memberId}` };
    if (category !== 'plans') return { ok: false, status: 403, reason: 'level' };
    if (action === 'apply' && levels[memberId] === 'apply') return { ok: true, status: 200, level: 'apply', via: `g-${memberId}` };
    if (action === 'suggest' && ['apply', 'suggest'].includes(levels[memberId])) return { ok: true, status: 200, level: levels[memberId], via: `g-${memberId}` };
    return { ok: false, status: 403, reason: 'level' };
  } };
  const log = {
    addUndo: (memberId, value) => { const item = { id: `undo-${memberId}`, ...value }; undos.push(item); return item; },
    addInbox: (memberId, value) => { const item = { id: `suggest-${memberId}`, memberId, status: 'open', ...value }; inbox.push(item); return item; },
    append() {}, inbox: memberId => inbox.filter(item => item.memberId === memberId), undos: () => [], noteAccess() {},
  };
  const org = {
    get: () => ({ grants: [...users.keys()].filter(id => id !== 'trainer').map(id => ({ id: `g-${id}`, kind: 'trainer', granteeId: 'trainer', memberId: id, status: 'active' })) }),
    grant: id => org.get().grants.find(g => g.id === id), isFreeTrainer: uid => uid === trainer.id,
    rolesOf: () => ({ staff: [] }), staffOf: () => false, gym: () => null,
  };
  const helpers = {
    guard: (_budget, handler) => (req, res) => handler(req, res, trainer),
    nameOf: id => users.get(id)?.name || '', person: id => ({ id, name: users.get(id)?.name || '' }), gymCard: () => null,
    pausedWhy: () => null, consentBody: () => ({}), text: (value, max) => String(value || '').trim().slice(0, max), idOf: value => typeof value === 'string' ? value : '',
  };
  const budgets = { take: () => rateLimited ? 60 : 0 };
  const routes = dashboardRoutes({
    json: (res, status, body) => Object.assign(res, { status, body }), readBody: async req => req.body,
    userById: id => users.get(id) || null, audit() {}, org, perms, log, budgets,
    notify: { push: (...args) => notifications.push(args) }, nutrition: null, state, origin: 'https://gym.example', helpers, media: null, liveWorkout,
  });
  const call = async body => {
    const res = {};
    await routes['POST /api/trainer/program/assign']({ body, url: '/api/trainer/program/assign' }, res);
    return res;
  };
  const assigned = async (id, body) => {
    const res = {};
    const method = body ? 'POST' : 'GET';
    await routes[`${method} /api/trainer/assigned-plan`]({
      url: '/api/trainer/assigned-plan?id=' + encodeURIComponent(id), body: body && { ...body, memberId: id },
    }, res);
    return res;
  };
  return { call, assigned, states, undos, inbox, notifications };
}

test('preview leaves an assigned plan private until save and a live workout prevents publication', async () => {
  let active = true;
  const h = harness({ liveWorkout: () => active });
  await h.call({ memberIds: ['apply'], programId: 'p1', version: 2, startDate: '2026-11-09' });
  const stored = h.states.get('apply');
  const { body, status } = await h.assigned('apply');
  assert.equal(status, 200);
  const routine = body.plan.routines[0];
  const changes = [{ id: routine.id, date: '2026-11-09', name: 'Fuerza actualizada' }];
  const draft = { token: body.token, changes };
  const preview = await h.assigned('apply', { ...draft, preview: true });
  assert.equal(preview.body.plan.routines[0].name, 'Fuerza actualizada');
  assert.equal(stored.routines[0].name, 'Día 1');
  assert.equal((await h.assigned('apply', { ...draft, preview: false })).body.code, 'active-session');
  assert.equal(h.inbox.length, 0);
  active = false;
  const saved = await h.assigned('apply', { ...draft, preview: false });
  assert.equal(saved.status, 200);
  assert.equal((await h.assigned('apply')).body.plan.routines[0].name, 'Fuerza actualizada');
  assert.equal(h.states.get('trainer').trainerPrograms.p1.published.weeks[0].sessions[0].name, 'Día 1');
  assert.equal(h.inbox[0].memberId, 'apply');
  assert.equal((await h.assigned('suggest', { ...draft, preview: false })).status, 403);
  assert.equal((await h.assigned('ghost')).status, 404);
});

test('publishes a session on the selected empty day only after confirmation', async () => {
  const h = harness();
  const monday = new Date(Date.now() + 7 * 86400000);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const dateOf = offset => new Date(monday.getTime() + offset * 86400000).toISOString().slice(0, 10);
  await h.call({ memberIds: ['apply'], programId: 'p1', version: 2, startDate: dateOf(0) });
  const date = dateOf(2);
  const stored = h.states.get('apply');
  const before = clone(stored);
  const initialNotifications = h.notifications.length;
  const { body } = await h.assigned('apply');
  const draft = { token: body.token, changes: [{
    id: 'empty-day-draft', date, add: true, name: 'Sesión de prueba',
    exercises: [{ id: 'row', exerciseId: '0027', sets: 2, reps: 8 }],
  }] };
  const preview = await h.assigned('apply', { ...draft, preview: true });
  assert.equal(preview.status, 200);
  assert.equal(assignedDay(preview.body.plan, date).ids.length, 1);
  assert.deepEqual(stored, before);
  assert.equal(h.notifications.length, initialNotifications);

  const saved = await h.assigned('apply', { ...draft, preview: false });
  assert.equal(saved.status, 200);
  const [id] = assignedDay(stored, date).ids;
  assert.equal(stored.routines.find(routine => routine.id === id).ex[0].id, '0027');
  assert.deepEqual(assignedDay(stored, dateOf(0)).ids, assignedDay(before, dateOf(0)).ids);
  assert.deepEqual(assignedDay(stored, dateOf(1)).ids, []);
  assert.deepEqual(stored.workouts, before.workouts);
  assert.equal(h.notifications.length, initialNotifications + 1);
});

test('programme assignment applies or suggests per member, hides strangers, survives failures, and records a manifest', async () => {
  const h = harness();
  const response = await h.call({
    memberIds: ['apply', 'suggest', 'off', 'disabled', 'nosync', 'bad', 'ghost', 'apply'],
    programId: 'p1', version: 2, startDate: '2026-11-09', initialWeek: 2, message: 'Semana de entrada',
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.results.map(result => result.outcome), ['applied', 'suggested', 'skipped', 'skipped', 'applied', 'skipped', 'skipped']);
  assert.deepEqual([response.body.applied, response.body.suggested, response.body.skipped], [2, 1, 4]);
  assert.equal(response.body.results[0].assignmentId, 'undo-apply');
  assert.equal(response.body.results[1].assignmentId, 'suggest-suggest');
  assert.deepEqual(response.body.results.at(-1), { memberId: 'ghost', name: '', outcome: 'skipped', reason: 'not-shared' });
  assert.equal(response.body.results.find(result => result.memberId === 'nosync').outcome, 'applied');
  assert.equal(response.body.results.find(result => result.memberId === 'bad').reason, 'bad-profile');

  const applied = h.states.get('apply');
  assert.equal(applied.routines.length, 2);
  assert.equal(applied.programme.initialWeek, 2);
  assert.deepEqual(applied.week[3], [applied.routines[1].id]);
  assert.equal(h.states.get('suggest').routines.length, 0);
  assert.equal(h.inbox.find(item => item.memberId === 'suggest').kind, 'suggest');
  assert.equal(h.undos[0].id, 'undo-apply');
  assert.equal(h.states.get('nosync').routines.length, 2);

  const manifest = Object.values(h.states.get('trainer').trainerProgramAssignments);
  assert.equal(manifest.length, 3);
  assert.deepEqual(manifest.map(item => item.memberId).sort(), ['apply', 'nosync', 'suggest']);
  assert.equal(JSON.stringify(manifest).includes('Ana'), false);
  assert.equal(JSON.stringify(manifest).includes('Semana de entrada'), false);

  applyRestores(applied, h.undos[0].inverse, { t: Date.parse('2026-11-09T12:01:00Z') });
  assert.equal(applied.routines.length, 0);
  assert.equal(applied.programme, null);
  assert.deepEqual(applied.week, {});
  assert.equal(Object.keys(applied.programmes).length, 0);
});

test('programme assignment validates 1–50 unique members, published version, and rate limits without exposing profiles', async () => {
  const h = harness({ rateLimited: true });
  assert.equal((await h.call({ memberIds: [], programId: 'p1', version: 2, startDate: '2026-11-09', initialWeek: 1 })).status, 400);
  assert.equal((await h.call({ memberIds: Array.from({ length: 51 }, (_, index) => `m${index}`), programId: 'p1', version: 2, startDate: '2026-11-09', initialWeek: 1 })).status, 400);
  assert.equal((await h.call({ memberIds: ['apply'], programId: 'p1', version: 1, startDate: '2026-11-09', initialWeek: 1 })).status, 409);
  const limited = await h.call({ memberIds: ['apply'], programId: 'p1', version: 2, startDate: '2026-11-09', initialWeek: 1 });
  assert.equal(limited.status, 200);
  assert.deepEqual(limited.body.results, [{ memberId: 'apply', name: 'Ana', outcome: 'skipped', reason: 'rate-limited' }]);
  assert.equal(h.states.get('apply').routines.length, 0);
});

test('exact start persists the choice and puts the selected week’s first session on the selected date', async () => {
  const h = harness();
  const response = await h.call({ memberIds: ['apply'], programId: 'p1', version: 2, startDate: '2026-11-12', initialWeek: 2, startMode: 'exact' });
  assert.equal(response.body.applied, 1);
  const athlete = h.states.get('apply');
  assert.equal(athlete.programme.startMode, 'exact');
  assert.equal(athlete.programme.startDayOffset, 2);
  assert.equal(Object.values(h.states.get('trainer').trainerProgramAssignments)[0].startMode, 'exact');
  const { assignedDay } = await import('../trainers/supervised.js');
  assert.deepEqual(assignedDay(athlete, '2026-11-12').ids, [athlete.routines[1].id]);
  assert.equal(assignedDay(athlete, '2026-11-11'), null);
});

test('assigned reorder route requires live apply grants, preview is inert, saves once with one notification', async () => {
  let active = false;
  const h = harness({ liveWorkout: () => active });
  const first = h.states.get('trainer').trainerPrograms.p1.published.weeks[0];
  first.sessions.push({ ...clone(first.sessions[0]), id:'s3', name:'Miércoles', weekday:3 });
  const monday = new Date(Date.now() + 7*86400000);
  monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
  const dateOf = offset => new Date(monday.getTime()+offset*86400000).toISOString().slice(0,10);
  await h.call({memberIds:['apply'],programId:'p1',version:2,startDate:dateOf(0)});
  const S=h.states.get('apply'), initial=clone(S), [one,two]=[dateOf(0),dateOf(2)].map(date=>assignedDay(S,date).ids[0]);
  const keys=[[dateOf(0),one],[dateOf(2),two]].map(pair=>JSON.stringify(pair));
  const {body}=await h.assigned('apply');
  const draft={token:body.token,reorder:{weekStart:dateOf(0),originalKeys:keys,orderedKeys:[...keys].reverse()}};
  const initialNotifications=h.notifications.length;
  active=true;
  assert.equal((await h.assigned('apply',{...draft,preview:true})).body.code,'active-session');
  active=false;
  assert.equal((await h.assigned('suggest',{...draft,preview:true})).status,403);
  assert.equal((await h.assigned('ghost',{...draft,preview:false})).status,404);
  const preview=await h.assigned('apply',{...draft,preview:true});
  assert.equal(preview.status,200);
  assert.deepEqual(assignedDay(preview.body.plan,dateOf(0)).ids,[two]);
  assert.deepEqual(S,initial);
  assert.equal(h.notifications.length,initialNotifications);
  const saved=await h.assigned('apply',{...draft,preview:false});
  assert.equal(saved.status,200);
  assert.deepEqual(assignedDay(S,dateOf(0)).ids,[two]);
  assert.deepEqual(assignedDay(S,dateOf(2)).ids,[one]);
  assert.equal(h.notifications.length,initialNotifications+1);
  assert.equal((await h.assigned('apply',{...draft,preview:false})).body.code,'stale-plan');
  assert.equal(h.notifications.length,initialNotifications+1);
});
