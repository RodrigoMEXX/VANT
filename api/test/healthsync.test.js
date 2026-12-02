import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

test('HealthySync v1.0.6 can connect, retry, correct, delete and fetch privately', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-healthsync-test-'));
  const origin = 'https://vant.example.test';
  const secret = 'd'.repeat(64);
  fs.writeFileSync(path.join(dir, 'secret'), secret);
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: ['u_one', 'u_two'].map(id => ({ id, name: id })) }));
  fs.writeFileSync(path.join(dir, 'state-u_one.json'), JSON.stringify({ routines: [{ id: 'planned-run', name: 'Run', ex: [] }], workouts: [{ id: 'completed-lift', entries: [] }] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, PORT: '0', DATA_DIR: dir, ORIGIN: origin, RP_ID: 'vant.example.test',
      VANT_HEALTHSYNC: '1', VANT_HEALTHSYNC_KEY: 'a'.repeat(64) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  for (const pipe of [child.stdout, child.stderr]) pipe.on('data', chunk => { log += chunk; });
  t.after(() => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => log);
  const signed = uid => {
    const value = uid + ':' + (Date.now() + 600000) + ':0:c';
    return '__Host-gymsid=' + value + '.' + createHmac('sha256', secret).update(value).digest('base64url');
  };
  const device = randomUUID(), otherDevice = randomUUID();
  async function call(method, pathname, { uid, token, body } = {}) {
    const response = await fetch('http://127.0.0.1:' + port + pathname, { method,
      headers: { 'Content-Type': 'application/json', ...(uid && { cookie: signed(uid), origin }),
        ...(token && { authorization: 'Bearer ' + token, 'x-device-id': body?.device_id || device, 'x-app-version': '1.0.6' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return [response.status, await response.json()];
  }
  const config = await call('GET', '/api/config', { uid: 'u_one' });
  assert.equal(config[1].healthsync, true);
  const root = '/api/healthsync';
  assert.deepEqual(await call('GET', root + '?setup=1', { uid: 'u_one' }), [200, { connected: false }]);
  assert.equal((await call('POST', root + '/connect', { uid: 'u_one', body: {} }))[0], 400);
  const connect = uid => call('POST', root + '/connect', { uid, body: { consent: true, scopes: ['recovery', 'workouts'] } });
  const [created, connection] = await connect('u_one');
  assert.equal(created, 201);
  assert.equal(connection.url, origin);
  const token = connection.token;
  assert.deepEqual(await call('GET', root + '?setup=1', { uid: 'u_one' }), [200, { connected: true }]);
  assert.deepEqual(await call('GET', root + '?setup=1', { uid: 'u_two' }), [200, { connected: false }]);
  const upload = (body, credential = token) => call('POST', '/api/apple-health/sync', { token: credential, body });
  const base = { device_id: device, export_id: randomUUID(), generated_at: '2026-11-25T12:00:00Z',
    timezone: 'America/Mexico_City', source: 'ios-healthkit', schema_version: 2,
    date_range: { start: '2026-11-23T00:00:00Z', end: '2026-11-26T00:00:00Z' }, metrics: [], workouts: [], deletions: [] };
  assert.deepEqual(await upload({ ...base, schema_version: 1 }), [200, { ok: true, received: 0, duplicates: 0, deleted: 0 }]);
  const sample = (type, value, unit, metadata = {}) => ({ type, value, unit, metadata, id: 'healthkit:' + randomUUID(),
    start_at: '2026-11-25T05:00:00Z', end_at: '2026-11-25T09:00:00Z', source_name: 'Synthetic device' });
  const hrv = sample('hrv_sdnn', 55, 'ms');
  const workout = { id: 'healthkit:' + randomUUID(), activity_type: 'running', duration_seconds: 1200, distance_meters: 3200,
    start_at: '2026-11-25T11:00:00Z', end_at: '2026-11-25T11:20:00Z', source_name: 'Synthetic device',
    metadata: { average_heart_rate_bpm: '146', max_heart_rate_bpm: '174', gps: 'IGNORED', detail: 'PRIVATE_TEST_MARKER' } };
  const batch = { ...base, export_id: randomUUID(), workouts: [workout], metrics: [hrv,
    sample('resting_heart_rate', 50, 'count/min'), sample('sleep_analysis', 14400, 'seconds', { sleep_stage: 'asleep_core' }),
    sample('hrv_sdnn', 999, 'wrong'), sample('blood_glucose', 90, 'mg/dL')] };
  assert.equal((await upload(batch, 'wrong'))[0], 401);
  assert.equal((await upload({ ...batch, source: 'other' }))[0], 422);
  assert.equal((await upload({ ...batch, extra: 'x'.repeat(270000) }))[0], 413);
  assert.equal((await upload({ ...batch, metrics: Array(501).fill(hrv) }))[0], 422);
  assert.equal((await call('GET', root, { token }))[0], 401);
  assert.deepEqual(await upload(batch), [200, { ok: true, received: 4, duplicates: 0, deleted: 0 }]);
  assert.deepEqual(await upload(batch), [200, { ok: true, received: 0, duplicates: 4, deleted: 0 }]);
  assert.equal((await upload({ ...batch, export_id: randomUUID(), device_id: otherDevice, metrics: [hrv], workouts: [] }))[1].duplicates, 1);
  const query = root + '?days=90&through=2026-11-25';
  const [, mine] = await call('GET', query, { uid: 'u_one' });
  assert.equal(mine.workouts.length, 1);
  assert.equal(mine.workouts[0].avgHr, 146);
  assert.equal(mine.workouts[0].kcal, undefined);
  assert.equal(mine.daily.find(row => row.hrv != null).hrv, 55);
  assert.equal(mine.daily.find(row => row.restingHr != null).restingHr, 50);
  assert.equal(mine.daily.find(row => row.sleep != null).sleep, 14400);
  assert.equal((await call('GET', query, { uid: 'u_two' }))[1].workouts.length, 0);
  assert.equal((await call('GET', query, { uid: 'u_two' }))[1].daily.length, 0);
  const link = { id: workout.id, routineId: 'planned-run' };
  assert.equal((await call('POST', root + '/workout-link', { uid: 'u_two', body: link }))[0], 404);
  assert.equal((await call('POST', root + '/workout-link', { uid: 'u_one', body: link }))[0], 200);
  assert.equal((await call('GET', query, { uid: 'u_one' }))[1].workouts[0].routineId, 'planned-run');
  const lift = { ...workout, id: 'healthkit:' + randomUUID(), activity_type: 'traditionalStrengthTraining' };
  const competingLift = { ...lift, id: 'healthkit:' + randomUUID() };
  assert.equal((await upload({ ...batch, export_id: randomUUID(), workouts: [lift, competingLift], metrics: [] }))[1].received, 2);
  const endpoint = root + '/workouts?from=2026-11-25&through=2026-11-25';
  const choose = (uid, id) => call('POST', root + '/completed-workout-link', { uid, body: { id, workoutId: 'completed-lift' } });
  assert.equal((await choose('u_two', lift.id))[0], 404);
  assert.equal((await choose('u_one', workout.id))[0], 404);
  assert.equal((await choose('u_one', lift.id))[0], 200);
  assert.equal((await choose('u_one', competingLift.id))[0], 409);
  const [, historical] = await call('GET', endpoint, { uid: 'u_one' });
  assert.equal(historical.workouts.length, 3);
  assert.equal(historical.workouts.find(row => row.id === lift.id).completedWorkoutId, 'completed-lift');
  assert.equal((await call('GET', endpoint, { uid: 'u_two' }))[1].workouts.length, 0);
  assert.equal((await call('GET', root + '/workouts?from=2026-11-26', { uid: 'u_one' }))[1].workouts.length, 0);
  assert.equal((await call('GET', root + '/samples?type=hrv_sdnn', { uid: 'u_two' }))[1].samples.length, 0);
  const [samplesCode, samples] = await call('GET', root + '/samples?type=hrv_sdnn', { uid: 'u_one' });
  assert.equal(samplesCode, 200);
  assert.deepEqual(samples.samples.map(row => [row.value, row.unit, row.method]), [[55, 'ms', 'SDNN']]);
  const later = { ...base, generated_at: '2026-11-26T12:00:00Z', export_id: randomUUID() };
  assert.equal((await upload({ ...later, metrics: [{ ...hrv, value: 66 }] }))[1].received, 1);
  assert.equal((await upload({ ...later, export_id: randomUUID(), device_id: otherDevice, deletions: [{ id: hrv.id, kind: 'metric' }] }))[1].deleted, 0);
  assert.equal((await upload({ ...later, export_id: randomUUID(), deletions: [{ id: hrv.id, kind: 'metric' }] }))[1].deleted, 1);
  assert.equal((await upload({ ...base, export_id: randomUUID(), metrics: [hrv] }))[1].received, 0);
  const more = Array.from({ length: 248 }, () => ({ ...workout, id: 'healthkit:' + randomUUID() }));
  assert.equal((await upload({ ...later, export_id: randomUUID(), workouts: more }))[1].received, 248);
  const [, page] = await call('GET', endpoint, { uid: 'u_one' });
  assert.equal(page.workouts.length, 250);
  const [, lastPage] = await call('GET', endpoint + '&after=' + page.next, { uid: 'u_one' });
  assert.equal(lastPage.workouts.length, 1);
  assert.equal(lastPage.next, null);
  assert.equal(new Set([...page.workouts, ...lastPage.workouts].map(row => row.id)).size, 251);
  assert.equal((await call('POST', root + '/disconnect', { uid: 'u_one' }))[0], 200);
  assert.equal((await upload(batch))[0], 401);
  assert.equal((await call('DELETE', root, { uid: 'u_one' }))[0], 200);
  assert.equal((await call('GET', query, { uid: 'u_one' }))[1].workouts.length, 0);
  assert.ok(!log.includes(token));
  assert.ok(!fs.readFileSync(path.join(dir, 'healthsync.sqlite')).includes('Synthetic device'));
});

test('sleep across local midnight counts once and individual HRV takes priority over a daily aggregate', async () => {
  const { normalizeBatch, dailyRecovery, recoveryBaseline } = await import('../sources/healthsync-model.js');
  const base = { device_id: randomUUID(), export_id: randomUUID(), generated_at: '2026-11-25T12:00:00Z',
    timezone: 'America/Mexico_City', source: 'ios-healthkit', schema_version: 2,
    date_range: { start: '2026-11-23T00:00:00Z', end: '2026-11-26T00:00:00Z' } };
  const item = (type, start_at, end_at, value, unit, metadata, source_name = 'Watch') => ({
    id: 'healthkit:' + randomUUID(), type, start_at, end_at, value, unit, metadata, source_name,
  });
  const stage = (start, end, stage, source) => item('sleep_analysis', start, end, 9000, 'seconds', { sleep_stage: stage }, source);
  const hrv = item('hrv_sdnn', '2026-11-25T13:10:00Z', '2026-11-25T13:10:00Z', 41, 'ms');
  const rows = normalizeBatch({ ...base, metrics: [
    stage('2026-11-25T04:00:00Z', '2026-11-25T05:59:00Z', 'asleep_core'),
    stage('2026-11-25T05:59:00Z', '2026-11-25T11:00:00Z', 'asleep_deep'),
    stage('2026-11-25T04:00:00Z', '2026-11-25T11:00:00Z', 'asleep_unspecified', 'Phone'),
    hrv, { ...hrv, id: 'healthkit:aggregate:hrv_sdnn:2026-11-25', value: 77 },
  ] }, ['recovery']).rows;
  const [day] = dailyRecovery(rows);
  assert.equal(day.d, '2026-11-25');
  assert.equal(day.sleep, 7 * 3600);
  assert.equal(day.phases.asleep_core, 7140);
  assert.equal(day.hrv, 41);
  assert.equal(dailyRecovery(rows).length, 1);
  assert.deepEqual(recoveryBaseline([day], '2026-11-26').hrv, { days: 1, average: null });
});
