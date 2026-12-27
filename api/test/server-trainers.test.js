/* The trainer routes end to end against the real server.js in a child process: an admin makes a
   gym and a trainer, the trainer makes a code, a member reads it, says yes, the trainer confirms,
   the member changes and ends it, reads the log, exports it and deletes the account. Plus the
   switch being off, the budgets, code guessing, and ADMIN_DATA_VIEW off and on. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort, softPasskey } from './helpers.mjs';
import { askAdminSocket } from '../admin-socket.js';
import { hashPassword } from '../password.js';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const mint = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const USERS = [
  { id: 'u_admin', name: 'Adam', admin: true, owner: true },
  { id: 'u_marco', name: 'Marco' },
  { id: 'u_lena', name: 'Lena' },
  { id: 'u_lea', name: 'Lea' },
  { id: 'u_tim', name: 'Tim' },
];

async function start(t, env = {}, users = USERS, snapshots = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-trainers-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: users.map(u => ({ ...u, created: new Date().toISOString() })), creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(dataDir, 'state-u_lea.json'), JSON.stringify({
    unit: 'kg', _rev: 3, workouts: [{ id: 'w1', name: 'Push A', d: '2026-11-01', start: 1, end: 2, entries: [] }],
    bodyweight: [{ d: '2026-11-01', w: 68.4 }], routines: [{ id: 'r1', name: 'Push A', ex: [] }]
  }));
  for (const [name, bytes] of Object.entries(snapshots)) fs.writeFileSync(path.join(dataDir, name), bytes);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', TRAINERS: 'on', ...env }
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => h.log);
  h.call = async (who, method, p, body, headers = {}) => {
    const fixtureOrigin = env.ORIGIN || 'http://localhost:8080';
    const cookie = fixtureOrigin.startsWith('https:') ? '__Host-gymsid' : 'gymsid';
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers: { 'Content-Type': 'application/json',
        ...(env.VANT_HTTPS_PROXY_TOKEN && { 'X-Forwarded-Proto': 'https', 'X-VANT-HTTPS-Proxy': env.VANT_HTTPS_PROXY_TOKEN }), ...(who ? { Cookie: `${cookie}=${mint(who)}`,
        Origin: fixtureOrigin } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
  return h;
}

test('the whole road: gym, trainer, code, consent, confirm, change, disconnect, log, export, delete', async t => {
  const h = await start(t);
  const { call } = h;
  // Config tells a session the feature is on.
  assert.equal((await call('u_lea', 'GET', '/api/config')).body.trainers.on, true);
  assert.deepEqual((await call('u_lea', 'GET', '/api/config')).body.trainers.roles, { trainer: false, lead: false, athlete: false, supervised: false });
  assert.equal((await call(null, 'GET', '/api/config')).body.trainers, undefined);

  // The admin makes a gym and gives Marco the trainer role, Lena the lead role.
  assert.equal((await call('u_marco', 'POST', '/api/admin/gyms/new', { name: 'FitBox' })).status, 403);
  const gym = (await call('u_admin', 'POST', '/api/admin/gyms/new', { name: '  FitBox Bülach  ', contact: 'privacy@fitbox.test' })).body.gym;
  assert.equal(gym.name, 'FitBox Bülach');
  assert.equal((await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_marco', role: 'trainer' })).status, 200);
  assert.equal((await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_lena', role: 'lead' })).status, 200);
  assert.equal((await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_lena', role: 'boss' })).status, 400);
  const list = (await call('u_admin', 'GET', '/api/admin/gyms')).body;
  assert.equal(list.gyms[0].counts.trainers, 1);
  assert.deepEqual(list.gyms[0].staff.map(s => s.name).sort(), ['Lena', 'Marco']);

  // Tim is no trainer: no code for him.
  assert.equal((await call('u_tim', 'POST', '/api/trainer/codes', {})).status, 403);
  assert.deepEqual((await call('u_marco', 'GET', '/api/config')).body.trainers.roles, { trainer: true, lead: false, athlete: false, supervised: false });
  assert.deepEqual((await call('u_lena', 'GET', '/api/config')).body.trainers.roles, { trainer: false, lead: true, athlete: false, supervised: false });
  const made = (await call('u_marco', 'POST', '/api/trainer/codes', { gymId: gym.id, maxUses: 5 })).body;
  assert.match(made.code, /^TR-/);
  assert.match(made.link, /#\/settings\/trainer\?code=TR-/);

  // Lea reads the code: who, which gym, what the screen starts with, the consent text.
  const preview = (await call('u_lea', 'POST', '/api/sharing/code', { code: made.code.toLowerCase() })).body;
  assert.equal(preview.trainer.name, 'Marco');
  assert.equal(preview.gym.name, 'FitBox Bülach');
  assert.deepEqual(preview.gym.leads, ['Lena']);
  assert.equal(preview.gym.contact, 'privacy@fitbox.test');
  assert.equal(preview.defaults.plans, 'apply');
  assert.equal(preview.leadDefaults.plans, 'view');
  const consent = { v: preview.consent.v, hash: preview.consent.hash };

  // An outdated consent is refused with the current one.
  const stale = await call('u_lea', 'POST', '/api/sharing/connect', { code: made.code, scopes: preview.defaults, consent: { v: 0, hash: 'x' } });
  assert.equal(stale.status, 409); assert.equal(stale.body.code, 'consent-outdated'); assert.equal(stale.body.consent.hash, consent.hash);
  const conn = (await call('u_lea', 'POST', '/api/sharing/connect', { code: made.code, scopes: { ...preview.defaults, bodyweight: 'apply' }, leadScopes: { ...preview.leadDefaults, bodyweight: 'off' }, consent, lang: 'de' })).body;
  assert.equal(conn.status, 'pending');

  // Marco sees the request, not her data; he confirms.
  let tr = (await call('u_marco', 'GET', '/api/trainer')).body;
  assert.equal(tr.requests.length, 1); assert.equal(tr.requests[0].member.name, 'Lea');
  assert.equal(tr.members.length, 0);
  assert.equal(JSON.stringify(tr).includes('68.4'), false);
  assert.equal((await call('u_tim', 'POST', '/api/trainer/requests/answer', { id: conn.id, accept: true })).status, 404);
  assert.equal((await call('u_marco', 'POST', '/api/trainer/requests/answer', { id: conn.id, accept: true })).body.status, 'active');
  tr = (await call('u_marco', 'GET', '/api/trainer')).body;
  assert.equal(tr.members.length, 1);
  assert.equal(tr.members[0].levels.plans, 'apply');
  assert.equal(tr.members[0].levels.bodyweight, 'apply');
  assert.equal(tr.members[0].levels.photos, 'off');

  // Lea's page: one connection, the lead row narrowed as she picked.
  let mine = (await call('u_lea', 'GET', '/api/sharing')).body;
  assert.equal(mine.connections.length, 1);
  assert.equal(mine.connections[0].lead.scopes.bodyweight, 'off');
  assert.equal(mine.connections[0].lead.scopes.workouts, 'view');
  assert.equal(mine.gyms[0].name, 'FitBox Bülach');

  // She turns workouts off; the lead row follows.
  const upd = (await call('u_lea', 'POST', '/api/sharing/update', { id: conn.id, scopes: { metrics: 'view', workouts: 'off', plans: 'suggest' }, consent })).body;
  assert.equal(upd.scopes.workouts, 'off'); assert.equal(upd.pairScopes.workouts, 'off');
  // Tim cannot touch her grant.
  assert.equal((await call('u_tim', 'POST', '/api/sharing/update', { id: conn.id, scopes: {}, consent })).status, 404);
  assert.equal((await call('u_tim', 'POST', '/api/sharing/disconnect', { id: conn.id })).status, 404);

  // Marco removed from the gym: Lea's connection shows as paused, Marco's member list too.
  await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_marco', role: 'trainer', on: false });
  mine = (await call('u_lea', 'GET', '/api/sharing')).body;
  assert.equal(mine.connections[0].paused, 'left-gym');
  assert.equal((await call('u_marco', 'GET', '/api/trainer')).body.members[0].levels.metrics, 'off');
  await call('u_admin', 'POST', '/api/admin/gyms/staff', { gymId: gym.id, userId: 'u_marco', role: 'trainer', on: true });

  // She disconnects. Gone for Marco on the next request.
  assert.equal((await call('u_lea', 'POST', '/api/sharing/disconnect', { id: conn.id })).status, 200);
  assert.equal((await call('u_marco', 'GET', '/api/trainer')).body.members.length, 0);
  assert.equal((await call('u_lea', 'GET', '/api/sharing')).body.connections.length, 0);

  // Her log says what happened, in order; only she reads it.
  const lg = (await call('u_lea', 'GET', '/api/sharing/log')).body.log.map(e => e.ev);
  // Marco leaving the gym is in it too (her offer to keep him privately lapsed when he came back).
  assert.deepEqual(lg, ['grant.end', 'trainer.left-gym', 'grant.update', 'grant.accept', 'gym.lead', 'grant.create']);
  assert.equal((await call('u_marco', 'GET', '/api/sharing/log')).body.log.length, 0);

  // The export has the grants, the consents with version and hash, and the log.
  const ex = await call('u_lea', 'GET', '/api/sharing/export');
  assert.match(ex.headers.get('content-disposition'), /attachment/);
  assert.equal(ex.body.consents.every(c => c.hash && c.v), true);
  assert.equal(ex.body.consents[0].lang, 'de');
  assert.equal(ex.body.log.length, 6);
  // Her inbox travels with it: the "Marco is now your trainer" and "sharing changed" notices.
  assert.deepEqual(ex.body.inbox.filter(i => i.kind === 'notice').map(i => i.notice).sort(), ['connected', 'scopes']);
  assert.equal(ex.body.grants.length, 2);

  // She leaves the gym, then deletes her account: nothing of her is left in org.json or share/.
  assert.equal((await call('u_lea', 'POST', '/api/sharing/leave', { gymId: gym.id })).status, 200);
  assert.equal((await call('u_lea', 'POST', '/api/sharing/leave', { gymId: gym.id })).status, 404);
  const del = await call('u_admin', 'POST', '/api/admin/user/delete', { id: 'u_lea' });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  const orgFile = fs.readFileSync(path.join(h.dataDir, 'org.json'), 'utf8');
  assert.equal(orgFile.includes('u_lea'), false);
  assert.equal(fs.existsSync(path.join(h.dataDir, 'share', 'u_lea.json')), false);
});

test('a trainer deleting their account leaves the members their log, without the name', async t => {
  const { call, dataDir } = await start(t);
  await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_marco', free: true });
  const { code } = (await call('u_marco', 'POST', '/api/trainer/codes', {})).body;
  const p = (await call('u_tim', 'POST', '/api/sharing/code', { code })).body;
  assert.equal(p.gym, null); assert.equal(p.leadDefaults, null);
  const c = (await call('u_tim', 'POST', '/api/sharing/connect', { code, scopes: p.defaults, consent: { v: p.consent.v, hash: p.consent.hash } })).body;
  await call('u_marco', 'POST', '/api/trainer/requests/answer', { id: c.id, accept: true });
  // The admin removes Marco's account (he is not an admin).
  assert.equal((await call('u_admin', 'POST', '/api/admin/user/delete', { id: 'u_marco' })).status, 200);
  const log = JSON.parse(fs.readFileSync(path.join(dataDir, 'share', 'u_tim.json'), 'utf8')).log;
  assert.equal(JSON.stringify(log).includes('Marco'), false);
  assert.ok(log.some(e => e.ev === 'grant.accept'));
  assert.equal((await call('u_tim', 'GET', '/api/sharing')).body.connections.length, 0);
});

test('TRAINERS off: every new route is a 404 the app can read, config says nothing', async t => {
  const { call } = await start(t, { TRAINERS: '' });
  assert.equal((await call('u_lea', 'GET', '/api/config')).body.trainers, undefined);
  for (const [m, p] of [['GET', '/api/sharing'], ['POST', '/api/sharing/code'], ['GET', '/api/trainer'], ['POST', '/api/trainer/codes'], ['GET', '/api/admin/gyms'], ['POST', '/api/admin/gyms/new']]) {
    const r = await call(m === 'GET' ? 'u_lea' : 'u_admin', m, p, m === 'POST' ? {} : undefined);
    assert.equal(r.status, 404, p); assert.equal(r.body.code, 'trainers-off', p);
  }
  assert.equal((await call(null, 'GET', '/api/sharing')).status, 404);
});

test('budgets and code guessing: 20 codes a day, wrong codes pause the account', async t => {
  const { call } = await start(t);
  await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_marco', free: true });
  for (let i = 0; i < 20; i++) assert.equal((await call('u_marco', 'POST', '/api/trainer/codes', {})).status, 200);
  const over = await call('u_marco', 'POST', '/api/trainer/codes', {});
  assert.equal(over.status, 429); assert.equal(over.body.code, 'rate-limited'); assert.ok(+over.headers.get('retry-after') > 0);
  const good = (await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_lena', free: true }), await call('u_lena', 'POST', '/api/trainer/codes', {})).body.code;
  // A code whose trainer lost the role is as dead as an expired one, and comes back with the role.
  await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_lena', free: false });
  assert.equal((await call('u_lea', 'POST', '/api/sharing/code', { code: good })).body.code, 'code-invalid');
  await call('u_admin', 'POST', '/api/admin/user/trainer', { id: 'u_lena', free: true });
  assert.equal((await call('u_lea', 'POST', '/api/sharing/code', { code: good })).status, 200);
  // Ten wrong codes are free, then the caller waits, even for a right one.
  // The address already has one wrong code (the dead one above): ten more and it is paused.
  for (let i = 0; i < 10; i++) {
    const r = await call('u_tim', 'POST', '/api/sharing/code', { code: 'TR-AAAAA-AAAA' + 'BCDEFGHJKLM'[i] });
    assert.equal(r.status, 404); assert.equal(r.body.code, 'code-invalid');
  }
  const paused = await call('u_tim', 'POST', '/api/sharing/code', { code: good });
  assert.equal(paused.status, 429); assert.equal(paused.body.code, 'code-paused');
  // The address is paused too (both test accounts call from 127.0.0.1), so a second account is no way around it.
  assert.equal((await call('u_lea', 'POST', '/api/sharing/code', { code: good })).body.code, 'code-paused');
});

test('ADMIN_DATA_VIEW off: the drill-down and the list are numbers only', async t => {
  const { call } = await start(t);
  const d = (await call('u_admin', 'GET', '/api/admin/user?id=u_lea')).body;
  assert.equal(d.data_view, false);
  assert.deepEqual(d.counts, { workouts: 1, bodyweight: 1, measurements: 0, routines: 1 });
  assert.ok(d.bytes > 0);
  for (const k of ['workouts', 'bodyweight', 'routines']) assert.equal(d[k], undefined, k);
  assert.equal(JSON.stringify(d).includes('68.4'), false);
  assert.equal(JSON.stringify(d).includes('Push A'), false);
  const list = (await call('u_admin', 'GET', '/api/admin/users')).body;
  assert.equal(list.data_view, false);
  const lea = list.users.find(u => u.id === 'u_lea');
  assert.equal(lea.workouts, 1); assert.equal('lastWorkout' in lea, false);
});

test('ADMIN_DATA_VIEW on: the old drill-down, and every look is logged for the admin and the member', async t => {
  const { call, dataDir } = await start(t, { ADMIN_DATA_VIEW: 'on' });
  const d = (await call('u_admin', 'GET', '/api/admin/user?id=u_lea')).body;
  assert.equal(d.data_view, true);
  assert.equal(d.workouts[0].name, 'Push A');
  assert.equal(d.bodyweight[0].w, 68.4);
  assert.equal((await call('u_admin', 'GET', '/api/admin/users')).body.users.find(u => u.id === 'u_lea').lastWorkout, '2026-11-01');
  const audit = fs.readFileSync(path.join(dataDir, 'audit.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(audit.filter(e => e.ev === 'admin.data-view').length, 2);
  assert.equal(audit.find(e => e.ev === 'admin.data-view' && e.tgt).tgt, 'u_lea');
  const mine = (await call('u_lea', 'GET', '/api/sharing/log')).body.log;
  assert.equal(mine[0].ev, 'data.admin-view'); assert.equal(mine[0].actor.name, 'Adam');
  // Not an admin: still 403.
  assert.equal((await call('u_tim', 'GET', '/api/admin/user?id=u_lea')).status, 403);
});

test('managed access gates real routes and consumes a coach code once with consent', async t => {
  const { call, dataDir } = await start(t, { VANT_MANAGED_ACCESS: '1', PASSWORD_LOGIN: '1' });
  const bootstrap = id => askAdminSocket({ cmd: 'bootstrap-owner', id }, { env: { DATA_DIR: dataDir } });
  assert.match((await bootstrap('u_tim')).error, /already marked/);
  assert.deepEqual(await bootstrap('u_admin'), { id: 'u_admin', owner: true, coach: true });
  assert.deepEqual(await bootstrap('u_admin'), { id: 'u_admin', owner: true, coach: true });
  const get = (who, path) => call(who, 'GET', path);
  const post = (who, path, body) => call(who, 'POST', path, body);
  assert.equal((await get(null, '/api/config')).body.allow_guest, false);
  assert.equal((await get('u_lea', '/api/me')).body.user.managedAccess.state, 'needs_email');
  assert.equal((await get('u_lea', '/api/data')).body.code, 'onboarding-required');
  assert.equal((await call('u_lea', 'PUT', '/api/data', { baseRev: 3 })).status, 403);
  assert.equal((await get('u_lea', '/api/managed/export')).body.state.workouts.length, 1);
  assert.equal((await post(null, '/api/register/options', { name: 'Sin correo' })).status, 400);
  assert.equal((await post('u_admin', '/api/admin/gyms/new', { name: 'Alternate roles' })).status, 403);

  const register = async (name, email) => {
    const result = await post(null, '/api/register/password', { name, email, password: 'Test-Passphrase-2972' });
    assert.equal(result.status, 200);
    return result.body.user.id;
  };
  const member = await register('New member', 'athlete@example.test');
  const other = await register('Other member', 'other@example.test');
  assert.equal((await get(member, '/api/me')).body.user.managedAccess.state, 'needs_coach');
  assert.equal((await post('u_admin', '/api/admin/user/trainer', { id: other, free: true })).status, 403);
  assert.equal((await post(other, '/api/trainer/codes', {})).status, 403);
  const made = await post('u_admin', '/api/trainer/codes', {});
  assert.equal(made.status, 200);
  const { code } = made.body;
  const preview = await post(member, '/api/sharing/code', { code });
  assert.equal(preview.body.trainer.id, 'u_admin');
  assert.equal((await post(member, '/api/sharing/connect', { code })).status, 409);
  const body = { code, consent: preview.body.consent, scopes: { photos: 'view' } };
  const results = await Promise.all([post(member, '/api/sharing/connect', body), post(other, '/api/sharing/connect', body)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 404]);
  const winner = results[0].status === 200 ? member : other;
  const joined = results.find(r => r.status === 200).body;
  assert.equal(joined.status, 'active');
  assert.equal((await post(winner, '/api/sharing/connect', body)).body.id, joined.id);
  assert.equal((await get(winner, '/api/data')).status, 200);
  assert.equal((await get(winner, '/api/config')).body.trainers.roles.supervised, true);
  assert.equal((await get(winner, '/api/data/rev')).body.supervised, true);
  assert.equal((await get('u_admin', '/api/config')).body.trainers.roles.supervised, false);
  const roster = (await get('u_admin', '/api/trainer')).body;
  assert.equal(roster.requests.length, 0);
  assert.equal(roster.members[0].scopes.photos, 'off');
  assert.equal((await post(winner, '/api/sharing/disconnect', { id: joined.id })).status, 403);
  assert.equal((await post(winner, '/api/managed/withdraw', {})).status, 200);
  assert.equal((await get(winner, '/api/me')).body.user.managedAccess.state, 'consent_withdrawn');
  assert.equal((await get('u_admin', '/api/trainer')).body.members.length, 0);
  assert.equal((await get(winner, '/api/data')).status, 403);
});

test('only the reauthenticated owner can authorize coaches or move an athlete with their consent', async t => {
  const current = 'Synthetic-owner-passphrase-205';
  const h = await hashPassword(current);
  const users = USERS.map(u => ({ ...u, email: u.id + '@example.test', ...(u.owner ? { pw: { h } } : {}) }));
  users.push({ id: 'delegate', name: 'Delegated', email: 'delegate@example.test', admin: true });
  const { call, dataDir } = await start(t, {
    VANT_MANAGED_ACCESS: '1', PASSWORD_LOGIN: '1', ADMIN_UIDS: 'delegate', ADMIN_DATA_VIEW: '1'
  }, users);
  await askAdminSocket({ cmd: 'bootstrap-owner', id: 'u_admin' }, { env: { DATA_DIR: dataDir } });
  const get = (who, path) => call(who, 'GET', path);
  const post = (who, path, body) => call(who, 'POST', path, body);
  const grantRole = (actor, id, free, password = current) => post(actor, '/api/admin/user/trainer', { id, free, current: password });
  assert.equal((await grantRole('delegate', 'u_marco', true)).status, 403);
  assert.equal((await grantRole('u_admin', 'u_marco', true, 'wrong')).status, 403);
  assert.equal((await grantRole('u_admin', 'u_marco', true)).status, 200);
  assert.equal((await grantRole('u_admin', 'u_lena', true)).status, 200);
  const coach = (await get('u_marco', '/api/me')).body.user;
  assert.equal(coach.admin, false);
  assert.equal(coach.managedAccess.state, 'authorized_coach');
  assert.equal((await grantRole('u_marco', 'delegate', true)).status, 403);
  assert.equal((await grantRole('u_admin', 'u_admin', false)).status, 409);
  assert.equal((await post('u_admin', '/api/account/delete', { name: 'Adam', current })).status, 409);
  assert.equal((await get('u_admin', '/api/admin/user?id=u_lea')).body.data_view, false);

  const make = async who => (await post(who, '/api/trainer/codes', {})).body.code;
  const code = await make('u_marco');
  const unspent = await make('u_marco');
  const check = (who, code) => post(who, '/api/sharing/code', { code });
  const connect = (who, code, consent) => post(who, '/api/sharing/connect', { code, consent });
  const show = await check('u_lea', code);
  assert.equal((await connect('u_lea', code, { ...show.body.consent, coachId: 'u_lena' })).body.code, 'consent-coach');
  assert.equal((await connect('u_lea', code, show.body.consent)).status, 200);
  assert.equal((await get('u_marco', '/api/trainer/member?id=u_lea')).status, 200);
  assert.equal((await get('u_lena', '/api/trainer/member?id=u_lea')).status, 404);
  assert.equal((await get('u_admin', '/api/trainer/member?id=u_lea')).status, 404);
  assert.equal((await check('u_lea', await make('u_lena'))).body.code, 'assignment-locked');

  assert.equal((await grantRole('u_admin', 'u_marco', false)).status, 200);
  assert.equal((await get('u_marco', '/api/trainer/member?id=u_lea')).status, 403);
  assert.equal((await get('u_lea', '/api/me')).body.user.managedAccess.state, 'awaiting_reassignment');
  assert.equal((await check('u_tim', unspent)).status, 404);
  assert.equal((await grantRole('u_admin', 'u_marco', true)).status, 200);
  assert.equal((await get('u_lea', '/api/data')).status, 403);
  assert.equal((await get('u_marco', '/api/trainer')).body.members.length, 0);

  const issued = await post('u_admin', '/api/admin/managed/codes', { coachId: 'u_lena', memberId: 'u_lea', current });
  assert.equal(issued.status, 200);
  assert.equal((await check('u_tim', issued.body.code)).status, 404);
  assert.equal((await get('u_lena', '/api/trainer/member?id=u_lea')).status, 404);
  const second = await check('u_lea', issued.body.code);
  assert.equal((await connect('u_lea', issued.body.code, second.body.consent)).status, 200);
  assert.equal((await get('u_lea', '/api/data')).body.state.workouts.length, 1);
  assert.equal((await get('u_lena', '/api/trainer/member?id=u_lea')).status, 200);
  assert.equal((await get('u_marco', '/api/trainer')).body.members.length, 0);
  const persisted = JSON.parse(fs.readFileSync(path.join(dataDir, 'org.json'), 'utf8'));
  assert.equal(persisted.grants.filter(g => g.memberId === 'u_lea' && g.status === 'active').length, 1);
  assert.equal(JSON.stringify(persisted).includes(issued.body.code), false);
});

test('private signups require unique email and never promote the first account', async t => {
  const { call } = await start(t, { VANT_MANAGED_ACCESS: '1', PASSWORD_LOGIN: '1', FIRST_USER_ADMIN: '1' }, []);
  const register = (name, email) => call(null, 'POST', '/api/register/password', { name, email, password: 'Test-Passphrase-2972' });
  assert.equal((await register('Missing', '')).body.code, 'email-invalid');
  const results = await Promise.all([register('One', ' UNIQUE@example.test '), register('Two', 'unique@example.test')]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(results.find(r => r.status === 200).body.user.admin, false);
});

test('private passkey signup binds email to its one-use challenge and rechecks uniqueness', async t => {
  const { call, dataDir } = await start(t, { VANT_MANAGED_ACCESS: '1', PASSWORD_LOGIN: '0' }, []);
  const options = (name, email) => call(null, 'POST', '/api/register/options', { name, email });
  const verify = (o, email) => call(null, 'POST', '/api/register/verify', {
    cid: o.cid, credential: softPasskey().attestation(o.options.challenge), email
  });
  assert.equal((await options('No address')).status, 400);
  assert.equal((await options('Bad address', 'wrong-address')).status, 400);
  const a = (await options('Passkey One', ' First@example.test ')).body;
  const b = (await options('Passkey Two', 'first@example.test')).body;
  const result = await verify(a, 'changed@example.test');
  assert.equal(result.status, 200);
  assert.equal(result.body.user.managedAccess.state, 'needs_coach');
  assert.equal((await verify(b, 'unused@example.test')).body.code, 'email-taken');
  const db = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  assert.deepEqual(db.users.map(u => u.email), ['first@example.test']);
  assert.equal(db.creds.length, 1);
});

test('VANT-002 keeps independent access when new registrations are paused', async t => {
  const current = 'Independent-Owner-Secret-447';
  const password = { h: await hashPassword(current) };
  const { call } = await start(t, { VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1', PASSWORD_LOGIN: '1' }, [
    USERS[0],
    { ...USERS[3], email: 'legacy@example.test', pw: password },
    { ...USERS[4], email: 'independent@example.test', independentAt: new Date().toISOString(), pw: password,
      rights: [{ kind: 'premium', startsAt: 1, endsAt: 2 }] },
  ]);
  assert.equal((await call(null, 'GET', '/api/config')).body.registration_open, false);
  assert.equal((await call(null, 'POST', '/api/register/password', { name: 'New', email: 'new@example.test', password: current })).body.code, 'registration-closed');
  assert.equal((await call(null, 'POST', '/api/register/options', { name: 'New' })).body.code, 'registration-closed');
  assert.equal((await call(null, 'POST', '/api/login/password', { name: 'Tim', password: current })).status, 200);
  assert.equal((await call('u_tim', 'GET', '/api/data')).status, 200);
  assert.equal((await call('u_tim', 'GET', '/api/readiness')).body.code, 'premium-required');
  assert.equal((await call('u_lea', 'GET', '/api/data')).body.code, 'onboarding-required');
  assert.equal((await call('u_lea', 'POST', '/api/managed/independent', {})).status, 403);
  const transition = await call('u_lea', 'POST', '/api/managed/independent', { current });
  assert.equal(transition.body.user.id, 'u_lea');
  assert.equal(transition.body.user.managedAccess.state, 'independent');
  assert.equal((await call('u_lea', 'GET', '/api/data')).body.state.workouts[0].id, 'w1');
  assert.equal((await call('u_lea', 'GET', '/api/readiness')).body.code, 'premium-required');
});

test('VANT-002 preserves a new athlete through EDA, extra training and withdrawal', async t => {
  const current = 'Synthetic-Owner-Passphrase-832';
  const owner = { ...USERS[0], pw: { h: await hashPassword(current) } };
  const secondCoach = { ...USERS[1], email: 'coach2@example.test' };
  const { call, dataDir } = await start(t, {
    VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1', VANT_PUBLIC_SIGNUP: '1', PASSWORD_LOGIN: '1',
    ORIGIN: 'https://vant.example.test', VANT_HEALTHSYNC: '1', VANT_HEALTHSYNC_KEY: 'a'.repeat(64),
    VANT_HTTPS_PROXY_TOKEN: 'b'.repeat(64)
  }, [owner, secondCoach]);
  await askAdminSocket({ cmd: 'bootstrap-owner', id: owner.id }, { env: { DATA_DIR: dataDir } });
  const post = (uid, endpoint, body) => call(uid, 'POST', endpoint, body);
  const get = (uid, endpoint) => call(uid, 'GET', endpoint);
  const created = await post(null, '/api/register/password', { name: 'Independent athlete', email: 'athlete@example.test', password: current });
  assert.equal(created.status, 200);
  const uid = created.body.user.id;
  assert.equal(created.body.user.managedAccess.state, 'independent');
  assert.equal((await get(uid, '/api/readiness')).body.code, 'premium-required');
  assert.equal((await post(uid, '/api/watch/pair', {})).body.code, 'premium-required');
  assert.equal((await post(uid, '/api/healthsync/connect', { consent: true, scopes: ['workouts'] })).body.code, 'premium-required');
  const privateRoutine = { id: 'my-routine', name: 'Personal', ex: [] };
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const initial = { unit: 'kg', routines: [privateRoutine], workouts: [], activities: {} };
  assert.equal((await call(uid, 'PUT', '/api/data', { state: initial })).status, 200);
  const grant = { uid, action: 'grant', reason: 'eda-active', kind: 'eda', coachId: owner.id };
  assert.equal((await post(uid, '/api/admin/account-rights', { ...grant, current })).status, 403);
  assert.equal((await post(owner.id, '/api/admin/account-rights', grant)).status, 403);
  assert.equal((await post(owner.id, '/api/admin/user/trainer', { id: secondCoach.id, free: true, current })).status, 200);
  const coachCode = (await post(owner.id, '/api/trainer/codes', {})).body.code;
  assert.equal((await post(uid, '/api/sharing/code', { code: coachCode })).body.code, 'eda-accreditation-required');
  const right = await post(owner.id, '/api/admin/account-rights', { ...grant, current });
  assert.equal(right.status, 200);
  assert.equal((await get(uid, '/api/config')).body.account_benefits.premium, false);
  const preview = await post(uid, '/api/sharing/code', { code: coachCode });
  assert.equal(preview.body.consent.kind, 'edaTraining');
  assert.equal((await post(uid, '/api/sharing/connect', { code: coachCode })).status, 409);
  assert.equal((await post(uid, '/api/sharing/connect', { code: coachCode, consent: preview.body.consent })).status, 200);
  assert.equal((await get(uid, '/api/config')).body.account_benefits.premium, true);
  assert.equal((await get(uid, '/api/me')).body.user.id, uid);
  const rightsPath = '/api/admin/account-rights?uid=' + uid;
  assert.equal((await get(uid, rightsPath)).status, 403);
  assert.equal((await get(secondCoach.id, rightsPath)).status, 403);
  const rights = await get(owner.id, rightsPath);
  assert.equal(rights.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(rights.body.status, { eda: true, premium: true, legacyAccess: false, access: 'active_athlete' });
  assert.equal(rights.body.rights[0].coachId, owner.id);
  assert.equal(rights.body.rights[0].active, true);
  assert.equal(rights.body.state, undefined);
  assert.ok(rights.body.coaches.some(coach => coach.id === secondCoach.id));
  const futureStart = Date.now() + 3600000;
  const scheduled = await post(owner.id, '/api/admin/account-rights', {
    uid, action: 'grant', kind: 'premium', startsAt: futureStart, endsAt: futureStart + 3600000, reason: 'scheduled-qa', current
  });
  assert.equal(scheduled.status, 200);
  const future = (await get(owner.id, rightsPath)).body.rights.find(row => row.id === scheduled.body.id);
  assert.equal(future.active, false);
  assert.equal(future.startsAt, futureStart);
  assert.equal(future.endsAt, futureStart + 3600000);
  const revokeScheduled = { uid, action: 'revoke', id: future.id, reason: 'cancelled-qa' };
  assert.equal((await post(owner.id, '/api/admin/account-rights', revokeScheduled)).status, 403);
  assert.equal((await post(owner.id, '/api/admin/account-rights', { ...revokeScheduled, current })).status, 200);
  assert.ok((await get(owner.id, rightsPath)).body.rights.find(row => row.id === future.id).revokedAt);

  assert.equal((await call(owner.id, 'PUT', '/api/data', { state: { routines: [
    { id: 'coach-routine', name: 'Coach prescription', ex: [{ id: 'bench-press', sets: 3, reps: 8 }] }
  ] } })).status, 200);
  const assign = await post(owner.id, '/api/trainer/assign', { memberIds: [uid], routineId: 'coach-routine' });
  assert.equal(assign.body.results[0].outcome, 'applied');
  const stateBefore = await get(uid, '/api/data');
  const assigned = stateBefore.body.state.routines.find(routine => routine.origin?.kind === 'trainer');
  assert.ok(assigned);
  const watchCode = await post(uid, '/api/watch/pair', {});
  assert.equal(watchCode.status, 200);
  const watch = await post(null, '/api/watch/redeem', { code: watchCode.body.code });
  assert.equal(watch.status, 200);
  const pendingPair = await post(uid, '/api/watch/pair', {});
  assert.equal(pendingPair.status, 200);
  const other = await post(null, '/api/register/password', { name: 'Second athlete', email: 'second@example.test', password: current });
  assert.equal(other.status, 200);
  const secondId = other.body.user.id;
  const secondCode = (await post(secondCoach.id, '/api/trainer/codes', {})).body.code;
  assert.equal((await post(owner.id, '/api/admin/account-rights',
    { ...grant, uid: secondId, coachId: secondCoach.id, current })).status, 200);
  const secondConsent = (await post(secondId, '/api/sharing/code', { code: secondCode })).body.consent;
  assert.equal((await post(secondId, '/api/sharing/connect', { code: secondCode, consent: secondConsent })).status, 200);
  for (const [actor, target] of [[owner.id, secondId], [secondCoach.id, uid]]) {
    assert.equal((await get(actor, '/api/trainer/member/access?id=' + target)).status, 404);
    assert.equal((await post(actor, '/api/trainer/ops', { memberId: target, ops: [{ op: 'routine.remove', id: 'my-routine' }] })).status, 404);
  }
  const deniedEdit = await post(owner.id, '/api/trainer/ops', {
    memberId: uid, ops: [{ op: 'routine.remove', id: 'my-routine' }]
  });
  assert.equal(deniedEdit.status, 403);
  const extra = { id: 'extra', name: 'Extra workout', d: day, start: now - 300000, end: now,
    routineIds: ['my-routine'], routineId: 'my-routine', entries: [], executionKind: 'additional' };
  const invalid = { ...extra, routineIds: ['my-routine', assigned.id] };
  const rejected = await call(uid, 'PUT', '/api/data', { baseRev: stateBefore.body.rev,
    state: { ...stateBefore.body.state, workouts: [invalid] } });
  assert.equal(rejected.status, 422);
  assert.equal(rejected.body.code, 'workout-sync-rejected');
  assert.deepEqual(rejected.body.recoverableIds, ['extra']);
  assert.equal((await get(uid, '/api/data')).body.rev, stateBefore.body.rev);
  const files = ['db.json', 'org.json', 'state-' + uid + '.json'];
  const snapshot = () => Object.fromEntries(files.map(name => [name, fs.readFileSync(path.join(dataDir, name))]));
  const backup = snapshot();
  const newRoutine = { id: 'eda-personal', name: 'Extra routine I have not used', ex: [] };
  const state = { ...stateBefore.body.state, routines: [privateRoutine, newRoutine, { ...assigned, name: 'Stale edit' }], workouts: [extra, extra],
    activities: { imported: { d: day, min: 20, sport: 'run', src: 'import', sleep: 8, note: 'private' } } };
  assert.equal((await call(uid, 'PUT', '/api/data', { baseRev: stateBefore.body.rev, state })).status, 200);
  const body = { consent: true, scopes: ['workouts'] };
  assert.equal((await call(uid, 'POST', '/api/healthsync/connect', body, {
    'X-Forwarded-Proto': 'https', 'X-VANT-HTTPS-Proxy': ''
  })).body.code, 'healthsync-https-required');
  const health = await post(uid, '/api/healthsync/connect', body);
  assert.equal(health.status, 201);
  const device = crypto.randomUUID();
  const tokenHeaders = { Authorization: 'Bearer ' + health.body.token, 'X-Device-Id': device };
  const workout = (activity_type, start_at, end_at) => ({ id: 'healthkit:' + crypto.randomUUID(), activity_type,
    start_at, end_at, duration_seconds: 1200, source_name: 'private hardware' });
  const running = workout('running', day + 'T10:00:00Z', day + 'T10:20:00Z');
  const lifting = workout('traditionalStrengthTraining', day + 'T12:00:00Z', day + 'T12:20:00Z');
  const batch = { device_id: device, export_id: crypto.randomUUID(), generated_at: day + 'T20:00:00Z',
    timezone: 'UTC', source: 'ios-healthkit', schema_version: 2,
    date_range: { start: day + 'T00:00:00Z', end: day + 'T23:59:59Z' }, metrics: [], workouts: [running, lifting], deletions: [] };
  const uploaded = await call(null, 'POST', '/api/apple-health/sync', batch, tokenHeaders);
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.body.received, 2);
  assert.equal((await post(uid, '/api/healthsync/completed-workout-link', { id: lifting.id, workoutId: 'extra' })).status, 200);
  const memberPath = '/api/trainer/member?id=' + uid;
  const coached = await get(owner.id, memberPath);
  assert.equal(coached.status, 200);
  assert.equal(coached.body.plans.routines[0].id, 'my-routine');
  assert.ok(coached.body.plans.routines.some(routine => routine.id === newRoutine.id));
  assert.equal(coached.body.plans.routines.find(routine => routine.id === assigned.id).name, 'Coach prescription');
  assert.equal(coached.body.workouts.list.length, 1);
  assert.equal(coached.body.workouts.list[0].trainingOrigin, 'personal');
  assert.ok(coached.body.activities.some(row => row.id === 'imported'));
  assert.ok(coached.body.activities.some(row => row.id === 'healthsync:' + running.id));
  assert.ok(!coached.body.activities.some(row => row.id === 'healthsync:' + lifting.id));
  assert.ok(coached.body.activities.every(row => !row.source_name && !row.note && !row.sleep));
  assert.equal((await get(uid, '/api/sharing/preview')).status, 404);
  const insecureCoach = await call(owner.id, 'GET', memberPath, undefined, { 'X-Forwarded-Proto': 'http' });
  assert.equal(insecureCoach.body.activitiesUnavailable, true);
  assert.ok(!insecureCoach.body.activities.some(row => row.id.startsWith('healthsync:')));
  const performance = await get(owner.id, '/api/trainer/member/performance?id=' + uid + '&from=' + day + '&to=' + day);
  assert.equal(performance.body.trainingLoad.unmeasuredActivities, true);
  assert.equal(performance.body.trainingLoad.load, null);
  assert.equal(coached.body.metrics.readiness, undefined);
  assert.equal((await get(secondCoach.id, memberPath)).status, 404);

  const historicalSet = { id: 'historical-set', type: 'setDone', wid: 'extra', w: 25, r: 8, hr: { avg: 140 } };
  await call(null, 'POST', '/api/watch/box', { events: [historicalSet] }, { Authorization: 'Bearer ' + watch.body.token });
  const otherRight = await post(owner.id, '/api/admin/account-rights', {
    uid, action: 'grant', kind: 'premium', reason: 'synthetic-benefit', current, endsAt: now + 60_000
  });
  assert.equal(otherRight.status, 200);
  assert.equal((await post(uid, '/api/managed/withdraw', {})).status, 200);
  assert.equal((await get(uid, '/api/me')).body.user.managedAccess.state, 'independent');
  assert.equal((await get(owner.id, memberPath)).status, 403);
  assert.equal((await post(uid, '/api/sharing/connect', { code: coachCode, consent: preview.body.consent })).status, 404);
  assert.equal((await get(uid, '/api/data')).body.state.workouts[0].id, 'extra');
  assert.equal((await get(uid, '/api/config')).body.account_benefits.premium, true);
  assert.equal((await post(owner.id, '/api/admin/account-rights', {
    uid, action: 'revoke', id: otherRight.body.id, reason: 'synthetic-end', current
  })).status, 200);
  assert.equal((await get(uid, '/api/readiness')).body.code, 'premium-required');
  assert.equal((await get(owner.id, '/api/trainer/member/access?id=' + uid)).status, 403);
  assert.equal((await get(uid, '/api/healthsync/workouts')).body.workouts.length, 2);
  assert.equal((await get(uid, '/api/managed/export')).body.healthsync.records.length, 2);
  for (const endpoint of ['/api/healthsync/workouts', '/api/healthsync/samples', '/api/healthsync/batches', '/api/managed/export']) {
    const insecure = await call(uid, 'GET', endpoint, undefined, { 'X-Forwarded-Proto': 'http' });
    assert.equal(insecure.status, 403);
    assert.equal(insecure.body.code, 'healthsync-https-required');
    assert.equal(insecure.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await post(null, '/api/watch/redeem', { code: pendingPair.body.code })).body.code, 'premium-required');
  const mailbox = await call(null, 'POST', '/api/watch/box', {
    events: [{ id: 'finish', type: 'finish', restHr: { avg: 111 } }, { id: 'sensor', type: 'setHr' },
      { ...historicalSet, id: 'new-zepp-set', restHr: { avg: 90 }, sec: 30 }]
  }, { Authorization: 'Bearer ' + watch.body.token });
  assert.equal(mailbox.status, 200);
  assert.deepEqual(mailbox.body.rejectedSensorIds, ['sensor']);
  assert.deepEqual((await get(uid, '/api/watch/events')).body.events, [
    historicalSet, { id: 'finish', type: 'finish' },
    { id: 'new-zepp-set', type: 'setDone', wid: 'extra', w: 25, r: 8, sec: 30 }
  ]);
  assert.equal((await call(null, 'POST', '/api/apple-health/sync', { ...batch, export_id: crypto.randomUUID() }, tokenHeaders)).status, 401);

  // Recover onto this compatible build, retaining the files written after the backup point.
  const newest = snapshot();
  assert.notDeepEqual(newest['org.json'], backup['org.json']);
  const recovery = await start(t, { VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1' }, [], { ...backup, ...newest });
  assert.equal((await recovery.call(uid, 'GET', '/api/data')).body.state.workouts[0].id, 'extra');
  assert.equal((await recovery.call(owner.id, 'GET', memberPath)).status, 403);
  assert.equal((await recovery.call(null, 'GET', '/api/config')).body.registration_open, false);
});

test('VANT-002 acknowledges only the workout content persisted, including legacy identities', async t => {
  const owner = USERS[0];
  const member = { ...USERS[3], email: 'synthetic-member@example.test', independentAt: '2026-10-01' };
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const assigned = { id: 'prescribed', origin: { kind: 'trainer' }, name: 'Plan', ex: [{ id: '0025' }] };
  const org = JSON.stringify({ v: 1, gyms: [], staff: [], memberships: [], trainers: [{ userId: owner.id, managed: true }],
    consents: [], codes: [], grants: [{ id: 'eda', kind: 'trainer', managed: true, memberId: member.id,
      granteeId: owner.id, status: 'active', edaTraining: true, scopes: { workouts: 'view', plans: 'apply' } }] });
  const { call } = await start(t, { VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1' }, [owner, member], {
    'org.json': org, [`state-${member.id}.json`]: JSON.stringify({
      _rev: 3, workouts: [], routines: [assigned], week: { [new Date(day).getUTCDay()]: [assigned.id] }
    }),
  });
  const get = async () => {
    const result = await call(member.id, 'GET', '/api/data');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  const save = (prior, workouts, { stamped = false, patch = {}, baseWid = prior.state._wid } = {}) =>
    call(member.id, 'PUT', '/api/data', { baseRev: prior.rev, baseWid, stamped, state: { ...prior.state, ...patch, workouts } });
  const entry = (reps, extra) => ({ id: '0025', sets: [{ done: true, r: reps, w: 55 }, ...(extra ? [{ done: true, r: 4 }] : [])] });
  const legacy = { d: day, start: now - 9000, end: now, executionKind: 'additional', entries: [entry(6)] };
  const extra = { ...legacy, id: 'extra', start: now - 8000, name: 'Original' };
  const original = await get();
  assert.equal((await save(original, [extra, legacy])).status, 200);
  const first = await get();
  assert.equal(first.state.workouts.length, 2);
  const [storedExtra, storedLegacy] = first.state.workouts;
  assert.equal(storedLegacy.id, undefined);
  const editStamp = { _ts: now + 10, _f: { entries: now + 10, name: now + 10 } };
  const edit = { ...storedExtra, ...editStamp, name: 'Edited', entries: [entry(7, true)] };
  const legacyEdit = { ...storedLegacy, ...editStamp, entries: [entry(9)] };
  assert.equal((await save(first, [edit, legacyEdit], { stamped: true, patch: { routines: [{ ...assigned, name: 'Attempted overwrite' }] } })).status, 200);
  const second = await get();
  assert.deepEqual(second.state.workouts.map(row => row.entries), [edit.entries, legacyEdit.entries]);
  assert.equal(second.state.routines[0].name, 'Plan');
  assert.equal((await save(first, [edit, legacyEdit])).status, 409);
  assert.equal((await save(second, second.state.workouts, { baseWid: 'another-history' })).status, 409);
  assert.equal((await save(second, [...second.state.workouts, second.state.workouts[1]], { stamped: true })).status, 200);
  const retry = await get();
  assert.equal(retry.state.workouts.length, 2);
  const rejected = await save(retry, [retry.state.workouts[0], { ...legacy, routineIds: [assigned.id] }]);
  assert.equal(rejected.status, 422);
  assert.deepEqual(rejected.body.recoverableIds, [`${day}|${legacy.start}`]);
  const afterRejection = await get();
  assert.deepEqual(afterRejection, retry);
  const stale = await save(retry, [{ ...storedExtra, _f: {} }, { ...storedLegacy, _f: {} }]);
  assert.equal(stale.status, 422, 'a field restored by stamp conflict cannot be acknowledged as saved');
  assert.deepEqual(await get(), retry);
  const removal = await save(retry, [retry.state.workouts[1]], {
    stamped: true, patch: { deleted: { workouts: { extra: now + 60 } } }
  });
  assert.equal(removal.status, 422, 'a protected log restored by policy is not reported as deleted');
  const forbidden = await save(retry, [{ ...retry.state.workouts[0], supervised: true }, retry.state.workouts[1]]);
  assert.equal(forbidden.status, 422);
  assert.deepEqual(await get(), retry);
  const prescribed = { id: 'prescribed-execution', d: day, scheduledDate: day, start: now - 4000, end: now,
    supervised: true, routineId: assigned.id, routineIds: [assigned.id], entries: [entry(8)] };
  assert.equal((await save(retry, [...retry.state.workouts, prescribed], { stamped: true })).status, 200);
  const withPlan = await get();
  const attempt = await save(withPlan, withPlan.state.workouts.map(row => row.id === prescribed.id
    ? { ...row, entries: [entry(8, true)] } : row), { stamped: true });
  assert.equal(attempt.status, 422);
  assert.deepEqual(attempt.body.recoverableIds, []);
  assert.deepEqual(await get(), withPlan);
  const removedRoutine = { id: 'personal-to-remove', name: 'Personal', ex: [] };
  const beforeRoutine = structuredClone(withPlan.state.workouts);
  beforeRoutine[0].routineId = removedRoutine.id;
  beforeRoutine[0].routineIds = [removedRoutine.id];
  assert.equal((await save(withPlan, beforeRoutine, { stamped: true,
    patch: { routines: [...withPlan.state.routines, removedRoutine] } })).status, 200);
  const withRoutine = await get();
  assert.equal((await save(withRoutine, withRoutine.state.workouts, { stamped: true,
    patch: { routines: [assigned], deleted: { routines: { [removedRoutine.id]: Date.now() } } } })).status, 200);
  const afterDeletion = await get();
  assert.deepEqual(afterDeletion.state.routines.map(row => row.id), [assigned.id]);
  assert.equal(afterDeletion.state.workouts[0].routineId, removedRoutine.id);
  assert.deepEqual(afterDeletion.state.workouts, withRoutine.state.workouts);
});

test('VANT-002 historical transition is retryable if the profile store cannot commit', async t => {
  const current = 'Synthetic-Transition-432';
  const h = await hashPassword(current);
  const member = { ...USERS[3], email: 'legacy@example.test', pw: { h } };
  const coach = { ...USERS[1], email: 'coach@example.test' };
  const seedOrg = status => JSON.stringify({
    v: 1, gyms: [], staff: [], memberships: [], trainers: [], codes: [], consents: [],
    grants: [{ id: 'legacy', memberId: member.id, kind: 'trainer', granteeId: coach.id,
      managed: true, status, ...(status === 'ended' ? { endedBy: 'consent-withdrawn' } : {}) }]
  });
  const env = { VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1', PASSWORD_LOGIN: '1' };
  const active = await start(t, env, [USERS[0], member, coach], { 'org.json': seedOrg('active') });
  assert.equal((await active.call(member.id, 'GET', '/api/me')).body.user.managedAccess.state, 'awaiting_reassignment');
  const convert = h => h.call(member.id, 'POST', '/api/managed/independent', { current });
  const org = path.join(active.dataDir, 'org.json');
  fs.renameSync(org, org + '.saved');
  fs.mkdirSync(org);
  try {
    assert.equal((await convert(active)).status, 500);
    assert.equal((await active.call(member.id, 'GET', '/api/me')).body.user.managedAccess.state, 'awaiting_reassignment');
  } finally {
    fs.rmdirSync(org);
    fs.renameSync(org + '.saved', org);
  }
  const db = path.join(active.dataDir, 'db.json');
  fs.renameSync(db, db + '.saved');
  fs.mkdirSync(db);
  try {
    assert.equal((await convert(active)).status, 500);
    assert.equal(JSON.parse(fs.readFileSync(path.join(active.dataDir, 'org.json'))).grants[0].status, 'ended');
    assert.equal((await active.call(member.id, 'GET', '/api/data')).status, 403);
  } finally {
    fs.rmdirSync(db);
    fs.renameSync(db + '.saved', db);
  }
  assert.equal((await convert(active)).body.user.managedAccess.state, 'independent');
  assert.equal((await active.call(member.id, 'GET', '/api/data')).body.state.workouts[0].id, 'w1');
  const withdrawn = await start(t, env, [USERS[0], member, coach], { 'org.json': seedOrg('ended') });
  assert.equal((await withdrawn.call(member.id, 'GET', '/api/me')).body.user.managedAccess.state, 'consent_withdrawn');
  assert.equal((await convert(withdrawn)).body.user.managedAccess.state, 'independent');
});

test('VANT-005: managed accounts and exports stay within the authenticated subject', async t => {
  const current = 'Synthetic-Owner-VANT005-Passphrase';
  const hash = await hashPassword(current);
  const users = USERS.map(user => ({
    ...user, email: user.id + '@example.test',
    ...(user.owner ? { pw: { h: hash } } : {})
  }));
  const markers = { u_lea: 'athlete-a-workout', u_tim: 'athlete-b-workout' };
  const hashes = { u_lea: 'a'.repeat(64), u_tim: 'b'.repeat(64) };
  const snapshots = Object.fromEntries(Object.entries(markers).map(([uid, id]) => [
    'state-' + uid + '.json',
    JSON.stringify({ workouts: [{ id, name: id, entries: [], media: [{ hash: hashes[uid] }] }] })
  ]));
  const { call, dataDir } = await start(t, {
    VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1', PASSWORD_LOGIN: '1'
  }, users, snapshots);
  const get = (actor, route) => call(actor, 'GET', route);
  const post = (actor, route, body) => call(actor, 'POST', route, body);
  await askAdminSocket({ cmd: 'bootstrap-owner', id: 'u_admin' }, { env: { DATA_DIR: dataDir } });

  const pairs = [['u_marco', 'u_lea'], ['u_lena', 'u_tim']];
  for (const [coach, athlete] of pairs) {
    assert.equal((await post('u_admin', '/api/admin/user/trainer', { id: coach, free: true, current })).status, 200);
    assert.equal((await post('u_admin', '/api/admin/account-rights', {
      uid: athlete, coachId: coach, action: 'grant', kind: 'eda', reason: 'eda-active', current
    })).status, 200);
    const issued = await post(coach, '/api/trainer/codes', {});
    assert.equal(issued.status, 200);
    const { code } = issued.body;
    const preview = await post(athlete, '/api/sharing/code', { code });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    const { consent } = preview.body;
    assert.equal((await post(athlete, '/api/sharing/connect', { code, consent })).status, 200);
  }

  const mediaDir = path.join(dataDir, 'uploads', 'u_lea');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, hashes.u_lea + '.png'), Buffer.from('synthetic-media'));
  for (const [coach, athlete] of pairs) {
    const other = pairs.find(pair => pair[1] !== athlete)[1];
    assert.equal((await get(coach, '/api/trainer/member/access?id=' + athlete)).status, 200);
    assert.equal((await get(coach, '/api/trainer/member/access?id=' + other)).status, 404);
    assert.equal((await get(coach, '/api/trainer/member/access?id=' + athlete + '&category=photos')).status, 403);
    assert.equal((await get('u_admin', '/api/trainer/member/access?id=' + athlete)).status, 404);
    const exported = await get(athlete, '/api/managed/export');
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('cache-control'), 'no-store');
    assert.equal(exported.body.user.id, athlete);
    assert.deepEqual(exported.body.state.workouts.map(workout => workout.id), [markers[athlete]]);
    assert.deepEqual(exported.body.attachments, {
      contents: 'manifest-only', files: athlete === 'u_lea'
        ? [{ hash: hashes[athlete], availableOnServer: true, mime: 'image/png', size: 15 }]
        : [{ hash: hashes[athlete], availableOnServer: false }]
    });
    assert.ok(!JSON.stringify(exported.body).includes(markers[other]));
    assert.ok(exported.body.sharing.consents.every(row => row.memberId === athlete));
  }
  assert.equal((await get(null, '/api/managed/export')).status, 401);
  assert.equal((await get(null, '/api/trainer/member/access?id=u_lea')).status, 401);
  assert.equal((await get('u_lea', '/api/managed/export/media?hash=' + hashes.u_tim)).status, 404);
  assert.equal((await get(null, '/api/managed/export/media?hash=' + hashes.u_lea)).status, 401);
  assert.equal((await post('u_lea', '/api/managed/withdraw', {})).status, 200);
  const revoked = await get('u_marco', '/api/trainer/member/access?id=u_lea');
  assert.equal(revoked.status, 403);
  assert.equal(revoked.body.code, 'not-shared');
  assert.equal((await get('u_lena', '/api/trainer/member/access?id=u_tim')).status, 200);
  assert.equal((await get('u_lea', '/api/managed/export')).body.state.workouts[0].id, markers.u_lea);
  const own = await get('u_lea', '/api/managed/export/media?hash=' + hashes.u_lea);
  assert.equal(own.status, 200);
  assert.match(own.headers.get('cache-control'), /no-store/);
});

test('Adaptive Status 2.0 grants only Status to eligible managed athletes and keeps exports private', async t => {
  const zoneOffset = ((8 - new Date().getUTCHours() + 36) % 24) - 12;
  const zone = zoneOffset === 0 ? 'UTC' : `Etc/GMT${zoneOffset < 0 ? '+' : '-'}${Math.abs(zoneOffset)}`;
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const owner={...USERS[0],email:'owner@example.test'};
  const coach={...USERS[1],email:'coach@example.test'};
  const free={...USERS[3],email:'free@example.test',independentAt:'2026-01-01'};
  const premium={...USERS[4],email:'premium@example.test',independentAt:'2026-01-01',rights:[{kind:'premium',startsAt:1,endsAt:null}]};
  const eda={id:'u_eda',name:'EDA',email:'eda@example.test',independentAt:'2026-01-01',
    rights:[{kind:'eda',coachId:coach.id,startsAt:1,endsAt:null}]};
  const blocked={id:'u_blocked',name:'Blocked',email:'blocked@example.test'};
  const users=[owner,coach,free,premium,eda,blocked];
  const org={v:1,gyms:[],staff:[],memberships:[],trainers:[{userId:coach.id,managed:true}],
    consents:[],codes:[],grants:[{id:'eda',kind:'trainer',managed:true,memberId:eda.id,
      granteeId:coach.id,status:'active',edaTraining:true,scopes:{workouts:'view',plans:'apply'}}]};
  const env={VANT_MANAGED_ACCESS:'1',VANT_ACCOUNT_POLICY:'1',VANT_ADAPTIVE_STATUS_2:'all'};
  const {call}=await start(t,env,users,{'org.json':JSON.stringify(org)});
  const endpoint='/api/readiness?timezone='+encodeURIComponent(zone);
  const save='/api/readiness/morning?timezone='+encodeURIComponent(zone);
  const freeConfig=(await call(free.id,'GET','/api/config')).body;
  assert.equal(freeConfig.adaptive_status_v2,true);
  assert.equal(freeConfig.account_benefits.advanced,false);
  for(const [i,user] of [free,premium,eda].entries()){
    const config=(await call(user.id,'GET','/api/config')).body;
    assert.equal(config.adaptive_status_v2,true);
    assert.equal(config.account_benefits.advanced,i!==0);
    const status=await call(user.id,'GET',endpoint);
    assert.equal(status.status,200,JSON.stringify(status.body));
    assert.equal(status.body.morning_v2.sleep_minutes,null);
    const saved=await call(user.id,'PUT',save,{date:day,revision:0,sleep_minutes:i*60});
    assert.equal(saved.status,200,JSON.stringify(saved.body));
    const exported=await call(user.id,'GET','/api/managed/export');
    assert.equal(exported.status,200);
    assert.equal(exported.body.morning_checkins[0].sleep_minutes,i*60);
    assert.equal(exported.body.morning_checkins.length,1);
  }
  assert.equal((await call(free.id,'GET',endpoint)).body.morning_v2.sleep_minutes,0);
  const claimed=await call(free.id,'POST','/api/readiness/morning/claim?timezone='+encodeURIComponent(zone),{date:day});
  assert.equal(claimed.status,200);
  assert.equal(claimed.body.claimed,true);
  const history=await call(free.id,'GET','/api/readiness/history?timezone='+encodeURIComponent(zone)+'&days=1');
  assert.equal(history.status,200);
  assert.equal(history.body.adaptive_snapshots.length,1);
  const ownExport=await call(free.id,'GET','/api/managed/export?athlete_id='+premium.id);
  assert.equal(ownExport.body.user.id,free.id);
  assert.equal(ownExport.body.morning_checkins[0].sleep_minutes,0);
  assert.equal((await call(free.id,'PUT',save,{date:day,revision:1,sleep_minutes:30,athlete_id:premium.id})).status,403);
  assert.equal((await call(free.id,'POST','/api/healthsync/connect',{consent:true,scopes:['recovery']})).body.code,'premium-required');
  assert.equal((await call(free.id,'POST','/api/watch/pair',{})).body.code,'premium-required');
  assert.equal((await call(free.id,'POST','/api/readiness/claim?timezone='+zone,{date:day})).body.code,'premium-required');
  for(const user of [coach,owner,blocked]){
    assert.equal((await call(user.id,'GET','/api/config')).body.adaptive_status_v2,undefined);
    assert.equal((await call(user.id,'GET',endpoint)).status,403);
    assert.equal((await call(user.id,'PUT',save,{date:day,revision:0,sleep_minutes:0})).status,403);
  }
  assert.equal((await call(null,'GET',endpoint)).status,401);
});

test('Profile Setup 1: Free, Premium and EDA eligible; owner, coach and restricted not eligible; no grants changed',async t=>{
  const owner={...USERS[0],email:'owner@example.test'};
  const coach={...USERS[1],email:'coach@example.test'};
  const free={...USERS[3],email:'free@example.test',independentAt:'2026-01-01'};
  const premium={...USERS[4],email:'premium@example.test',independentAt:'2026-01-01',rights:[{kind:'premium',startsAt:1,endsAt:null}]};
  const eda={id:'u_eda',name:'EDA',email:'eda@example.test',independentAt:'2026-01-01',rights:[{kind:'eda',coachId:coach.id,startsAt:1,endsAt:null}]};
  const blocked={id:'u_blocked',name:'Blocked',email:'blocked@example.test'};
  const org={v:1,gyms:[],staff:[],memberships:[],trainers:[{userId:coach.id,managed:true}],consents:[],codes:[],grants:[{id:'eda',kind:'trainer',managed:true,memberId:eda.id,granteeId:coach.id,status:'active',edaTraining:true,scopes:{workouts:'view',plans:'apply'}}]};
  const {call,dataDir}=await start(t,{VANT_MANAGED_ACCESS:'1',VANT_ACCOUNT_POLICY:'1',VANT_PROFILE_SETUP:'1'},[owner,coach,free,premium,eda,blocked],{'org.json':JSON.stringify(org)});
  const before=fs.readFileSync(path.join(dataDir,'org.json'),'utf8');
  for(const u of [free,premium,eda]){
    const first=(await call(u.id,'GET','/api/me')).body.user;
    assert.equal(first.profileSetupRequired,true);
    const done=await call(u.id,'POST','/api/account/profile-setup',{name:'Athlete'},{'X-OpenGym-Account':u.id});
    assert.equal(done.status,200,JSON.stringify(done.body));
    assert.equal(done.body.user.profileSetupRequired,false);
    assert.deepEqual(done.body.user.managedAccess,first.managedAccess);
    assert.deepEqual(done.body.user.accountBenefits,first.accountBenefits);
  }
  for(const u of [owner,coach,blocked]){
    assert.equal((await call(u.id,'GET','/api/me')).body.user.profileSetupRequired,undefined);
    assert.equal((await call(u.id,'POST','/api/account/profile-setup',{name:'Athlete'},{'X-OpenGym-Account':u.id})).status,403);
  }
  assert.equal(fs.readFileSync(path.join(dataDir,'org.json'),'utf8'),before);
});

test('L2 HTTP reordered request, outdated preview, offline revision window and revocation', async t => {
  const current = 'Synthetic-L2-' + crypto.randomBytes(10).toString('hex');
  const owner = { ...USERS[0], pw: { h: await hashPassword(current) } };
  const program = { id: 'l2', version: 1, status: 'published', published: { name: 'Synthetic', version: 1,
    weeks: [{ id: 'w', sessions: [1, 3, 5].map(weekday => ({ weekday, id: 's' + weekday, name: 'S' + weekday, slot: 'AM',
      exercises: [{ id: 'lift' + weekday, exerciseId: '0025', kind: 'strength', sets: 1, reps: 5, load: 40 }],
    })) }] } };
  const { createOrgStore } = await import('../trainers/org-store.js');
  const org = createOrgStore();
  org.setManagedTrainer(owner.id, true);
  const { call, dataDir } = await start(t, {
    VANT_MANAGED_ACCESS: '1', VANT_ACCOUNT_POLICY: '1', VANT_PUBLIC_SIGNUP: '1', PASSWORD_LOGIN: '1',
    ORIGIN: 'https://vant.example.test', VANT_HTTPS_PROXY_TOKEN: 'b'.repeat(64)
  }, [owner], { 'org.json': JSON.stringify(org.get()), ['state-' + owner.id + '.json']: JSON.stringify({ _rev: 1, unit: 'kg', trainerPrograms: { l2: program } }) });
  const post = (id, url, body) => call(id, 'POST', url, body);
  const ok = async task => {
    const res = await task;
    assert.equal(res.status, 200, res.body?.code || res.body?.error);
    return res.body;
  };
  const uid = (await ok(post(null, '/api/register/password', { name: 'Synthetic', email: 'l2@example.test', password: current }))).user.id;
  const read = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'state-' + uid + '.json'), 'utf8'));
  await ok(call(uid, 'PUT', '/api/data', { state: { workouts: [], routines: [], unit: 'kg' } }));
  const code = (await ok(post(owner.id, '/api/trainer/codes', {}))).code;
  await ok(post(owner.id, '/api/admin/account-rights',
    { uid, action: 'grant', reason: 'qa', kind: 'eda', coachId: owner.id, current }));
  const { consent } = await ok(post(uid, '/api/sharing/code', { code }));
  await ok(post(uid, '/api/sharing/connect', { code, consent }));
  const now = new Date(), offset = (8 - now.getUTCDay()) % 7;
  const day = n => new Date(+now + (offset + n) * 86400000).toISOString().slice(0, 10);
  const startDate = day(0);
  const assigned = await ok(post(owner.id, '/api/trainer/program/assign', { programId: program.id, version: 1, startDate, memberIds: [uid] }));
  assert.equal(assigned.applied, 1, JSON.stringify(assigned.results));
  const initial = read();
  const items = Object.values(initial.trainingOccurrences.items).sort((a, b) => a.date.localeCompare(b.date));
  assert.deepEqual(items.map(i => i.date), [day(0), day(2), day(4)]);
  const first = items[0];
  const { request } = await ok(post(uid, '/api/sharing/schedule-request',
    { sourceDate: day(0), targetDate: day(1), routineId: first.routineId }));
  const list = () => ok(call(owner.id, 'GET', '/api/trainer/schedule-requests'));
  const decide = accept => post(owner.id, '/api/trainer/schedule-requests/answer', { id: request.id, accept });
  assert.equal((await list()).requests[0].canApply, true);
  const endpoint = '/api/trainer/assigned-plan';
  const getPlan = () => ok(call(owner.id, 'GET', endpoint + '?id=' + uid));
  const { token } = await getPlan();
  const originalKeys = items.map(i => JSON.stringify([i.date, i.routineId]));
  const reorder = { weekStart: startDate, originalKeys, orderedKeys: [originalKeys[2], originalKeys[0], originalKeys[1]] };
  const edit = preview => post(owner.id, endpoint, { memberId: uid, token, reorder, preview });
  const before = read();
  await ok(edit(true));
  assert.deepEqual(read(), before);
  const early = Date.now();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal((await ok(edit(false))).changed, true);
  const moved = read();
  assert.deepEqual(moved.workouts, before.workouts);
  assert.deepEqual(moved.scheduleRequests, before.scheduleRequests);
  assert.deepEqual(items.map(i => moved.trainingOccurrences.items[i.id].date), [day(2), day(4), day(0)]);
  assert.equal(Object.keys(moved.trainingOccurrences.items).length, 3);
  assert.equal((await edit(false)).body.code, 'stale-plan');
  const row = (await list()).requests[0];
  assert.equal(row.status, 'superseded');
  assert.equal(row.reason, 'schedule-changed');
  assert.equal(row.canApply, false);
  assert.equal((await ok(call(uid, 'GET', '/api/sharing/schedule-requests'))).requests[0].status, 'superseded');
  assert.equal((await decide(true)).body.code, 'schedule-changed');
  assert.deepEqual(read(), moved);
  const logAt = start => ({ id: 'offline', d: now.toISOString().slice(0, 10), start, end: start + 1, scheduledDate: day(0),
    routineId: first.routineId, routineIds: [first.routineId], supervised: true,
    occurrence: { id: first.id, revision: first.revisions[0].id }, entries: [{ id: '0025', sets: [{ done: true, w: 40, r: 5 }] }] });
  const upload = start => call(uid, 'PUT', '/api/data', { baseRev: moved._rev, stamped: true,
    state: { ...conflict.body.state, workouts: [logAt(start)] } });
  const changedAt = moved.trainingOccurrences.items[first.id].revisions[0].until;
  assert.ok(changedAt > early);
  const conflict = await call(uid, 'PUT', '/api/data', { baseRev: before._rev, stamped: true,
    state: { ...before, workouts: [logAt(changedAt + 1)] } });
  assert.equal(conflict.status, 409);
  assert.equal('scheduleRequests' in conflict.body.state, false);
  assert.equal('scheduleRequests' in (await ok(call(uid, 'GET', '/api/data'))).state, false);
  const rejected = await upload(changedAt + 1);
  assert.equal(rejected.status, 422);
  assert.equal(rejected.body.code, 'workout-sync-rejected');
  assert.deepEqual(rejected.body.recoverableIds, []);
  assert.deepEqual(read(), moved);
  await ok(upload(early));
  const saved = read();
  assert.equal(saved.workouts.length, 1);
  assert.deepEqual(saved.scheduleRequests, before.scheduleRequests);
  assert.equal(saved.trainingOccurrences.items[first.id].workoutId, 'offline');
  const second = { memberId: uid, token: (await getPlan()).token, reorder: {
    weekStart: startDate, originalKeys: [originalKeys[2], originalKeys[1]].map((key, i) =>
      JSON.stringify([day(i * 4), JSON.parse(key)[1]])) } };
  second.reorder.orderedKeys = [...second.reorder.originalKeys].reverse();
  await ok(post(owner.id, endpoint, { ...second, preview: true }));
  await ok(post(uid, '/api/managed/withdraw', {}));
  const revoked = read();
  const denied = await post(owner.id, endpoint, { ...second, preview: false });
  assert.ok([403, 404].includes(denied.status), JSON.stringify([denied.status, denied.body?.code, (await list()).requests.length]));
  assert.deepEqual((await list()).requests, []);
  assert.equal((await decide(false)).status, 404);
  assert.deepEqual(read(), revoked);
});
