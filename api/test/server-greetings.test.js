/* /api/data carries a server revision: GET hands it out, PUT with `baseRev` is refused (409, with
   the current document) when another write landed in between, PUT without `baseRev` overwrites
   as clients from before revisions always did. Real server.js in a child. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');

function mintSession(uid, sv = 0) {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}
const headers = uid => ({ Cookie: `gymsid=${mintSession(uid)}`, 'Content-Type': 'application/json' });

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-rev-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: [
      { id: 'u_rev_1', name: 'One', created: new Date().toISOString() },
      { id: 'u_rev_2', name: 'Two', created: new Date().toISOString() },
    ], creds: [], subs: [], invites: []
  }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost' }
  });
  const h = { api: '', log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  // The boot line carries the port the listener bound, so it is both the address and the
  // readiness signal — see boundPort in helpers.mjs for why the test does not pick one.
  h.port = await boundPort(child, () => h.log);
  h.api = `http://127.0.0.1:${h.port}`;
  return h;
}

test('greetings require a session, isolate users and preserve the first assignment', async t => {
  const h = await startServer(t)
  const get = async uid => { const r = await fetch(`${h.api}/api/greetings`, { headers: uid ? headers(uid) : {} }); return { status: r.status, body: await r.json() } }
  const post = async (uid, id) => { const r = await fetch(`${h.api}/api/greetings`, { method: 'POST', headers: headers(uid), body: JSON.stringify({ day: '2026-12-03', id }) }); return { status: r.status, body: await r.json() } }
  assert.equal((await get()).status, 401)
  const [a, b] = await Promise.all([post('u_rev_1', 'GEN-001'), post('u_rev_1', 'GEN-004')])
  assert.equal(a.body.entry.id, b.body.entry.id)
  assert.equal((await get('u_rev_2')).body.history.length, 0)
  assert.deepEqual((await get('u_rev_1')).body.history, [a.body.entry])
})

test('version 2 stores its own daily choice without changing legacy clients', async t => {
  const h = await startServer(t)
  const post = (id, version) => fetch(`${h.api}/api/greetings`, {
    method:'POST', headers:headers('u_rev_1'),
    body:JSON.stringify({ day:'2026-12-03', id, version }),
  })
  assert.equal((await post('GEN-001')).status, 200)
  assert.equal((await post('GEN-001', 2)).status, 400)
  assert.equal((await post('WEL-101', 2)).status, 400)
  const first = await post('WEL-001', 2)
  assert.equal(first.status, 200)
  assert.equal((await (await post('WEL-002', 2)).json()).entry.id, 'WEL-001')
  const read = async suffix => (await (await fetch(`${h.api}/api/greetings${suffix}`, { headers:headers('u_rev_1') })).json()).history
  assert.equal((await read(''))[0].id, 'GEN-001')
  assert.equal((await read('?v=2'))[0].id, 'WEL-001')
})
