import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { atHour, clockAt, shiftDate } from '../readiness/calendar.js';
import { boundPort } from './helpers.mjs';

test('live API: concurrent devices, authenticated response, account isolation and snapshot restart', async t => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-readiness-server-'));
  const secret = crypto.randomBytes(32).toString('hex');
  const origin = 'http://localhost:8080';
  const athlete = 'u_readiness_a';
  const other = 'u_readiness_b';
  const now = Date.now();
  const offset = ((8 - new Date(now).getUTCHours() + 36) % 24) - 12;
  const zone = offset === 0 ? 'UTC' : `Etc/GMT${offset < 0 ? '+' : '-'}${Math.abs(offset)}`;
  const date = clockAt(now, zone).date;
  const yesterday = shiftDate(date, -1);
  const end = atHour(yesterday, 19, zone);
  const api = fileURLToPath(new URL('..', import.meta.url));
  fs.writeFileSync(path.join(data, 'secret'), secret, { mode: 0o600 });
  fs.writeFileSync(path.join(data, 'db.json'), JSON.stringify({ users: [{ id: athlete, name: 'Athlete' }, { id: other, name: 'Other' }], creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(data, 'state-' + athlete + '.json'), JSON.stringify({
    reminder: { tz: zone }, workouts: [{ id: 'yesterday', d: yesterday, start: end - 3600_000, end, sessionRpe: { value: 6, recordedAt: end, revision: end, source: 'athlete' } }],
  }));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  function mint(uid) {
    const payload = `${uid}:${now + 3600_000}:0`;
    return payload + '.' + crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  }
  const start = async (mode = '', owners = '') => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: api, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: '0', DATA_DIR: data, ORIGIN: origin, RP_ID: 'localhost', VANT_ADAPTIVE_STATUS_2: mode, VANT_ADAPTIVE_STATUS_2_OWNERS: owners },
    });
    let log = '';
    child.stdout.on('data', chunk => { log += chunk; });
    child.stderr.on('data', chunk => { log += chunk; });
    t.after(() => child.kill());
    const port = await boundPort(child, () => log);
    return {
      child,
      config: async uid => (await fetch(`http://127.0.0.1:${port}/api/config`, {
        headers: { Origin: origin, ...(uid ? { Cookie: 'gymsid=' + mint(uid) } : {}) },
      })).json(),
      call: async (method, suffix = '', payload, uid = athlete, requestOrigin = origin) => {
        const response = await fetch(`http://127.0.0.1:${port}/api/readiness${suffix}?timezone=${encodeURIComponent(zone)}`, {
          method, headers: {
            'Content-Type': 'application/json', Origin: requestOrigin, ...(uid ? { Cookie: 'gymsid=' + mint(uid) } : {}),
          },
          ...(payload ? { body: JSON.stringify(payload) } : {}),
        });
        return { status: response.status, body: await response.json() };
      },
    };
  };

  const { child, call } = await start();
  assert.equal((await call('GET', '', null, null)).status, 401);
  const first = (await call('GET')).body;
  assert.equal(first.can_claim, true);
  const claims = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/claim', { date })));
  assert.equal(claims.filter(r => r.body.claimed).length, 1);
  assert.equal((await call('PUT', '/feedback', { date, revision: 1, feedback: 'better', athlete_id: athlete }, other)).status, 403);
  assert.equal((await call('GET', '', null, other)).body.current.fused_readiness, null);
  const { snapshot } = (await call('PUT', '/feedback', { date, revision: 1, feedback: 'worse' })).body;
  assert.equal(snapshot.final_readiness, snapshot.fused_readiness - 10);
  child.kill();
  const restarted = await start();
  assert.deepEqual((await restarted.call('GET')).body.current, snapshot);
  assert.equal((await restarted.call('POST', '/claim', { date })).body.claimed, false);
  assert.equal((await restarted.call('GET')).body.demand_v2, undefined);
  assert.equal((await restarted.config(athlete)).adaptive_status_v2, undefined);
  restarted.child.kill();
  const scoped = await start('1', athlete);
  assert.equal((await scoped.config(athlete)).adaptive_status_v2, true);
  assert.equal((await scoped.config(other)).adaptive_status_v2, undefined);
  assert.equal((await scoped.config(null)).adaptive_status_v2, undefined);
  assert.equal((await scoped.call('GET')).body.demand_v2.unit, 'index_0_21');
  assert.equal((await scoped.call('GET', '', null, other)).body.demand_v2, undefined);
  assert.deepEqual((await scoped.call('GET')).body.current, snapshot);
  assert.equal((await scoped.call('GET')).body.morning_v2.sleep.value, null);
  assert.equal((await scoped.call('PUT', '/morning', {date, revision:0, sleep_minutes:0},other)).status,404);
  assert.equal((await scoped.call('PUT', '/morning', {date, revision:0, sleep_minutes:0},null)).status,401);
  assert.equal((await scoped.call('PUT', '/morning', {date, revision:0, sleep_minutes:0})).status,200);
  assert.equal((await scoped.call('GET')).body.morning_v2.sleep.value,0);
  assert.equal((await scoped.call('POST','/morning/claim',{date})).body.claimed,false);
  assert.equal((await scoped.call('PUT','/morning',{date,revision:1,recovery:'well'},athlete,'https://foreign.invalid')).status,403);
  assert.equal((await scoped.call('PUT','/morning',{date,revision:1,recovery:'well'})).status,200);
  scoped.child.kill();
  const all = await start('all');
  assert.equal((await all.config(other)).adaptive_status_v2, true);
  assert.equal((await all.call('GET', '', null, other)).body.demand_v2.value, null);
  assert.equal((await all.call('GET')).body.morning_v2.sleep.value,0);
  assert.equal((await all.call('GET')).body.morning_v2.recovery,'well');
  const claimsB=await Promise.all(Array.from({length:5},()=>all.call('POST','/morning/claim',{date},other)));
  assert.equal(claimsB.filter(r=>r.body.claimed).length,1);
  assert.equal((await all.call('GET', '', null, other)).body.morning_v2.sleep.value,null);
});
