import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { backup, DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { createHealthSync } from '../sources/healthsync.js';
import { normalizeHealthConnectBatch } from '../sources/health-connect-model.js';

const iso = ms => new Date(ms).toISOString();
const envelope = (device, now) => ({
  source: 'android-health-connect', schema_version: 1,
  device_id: device, export_id: randomUUID(), timezone: 'America/New_York',
  generated_at: iso(now), date_range: { start: iso(now - 86400e3), end: iso(now) },
});
const measurement = (now, extra = {}) => ({
  id: 'healthconnect:' + randomUUID(), start_at: iso(now - 60000), end_at: iso(now - 60000),
  modified_at: iso(now - 30000), data_origin: 'com.example.synthetic', ...extra,
});
const rmssd = now => measurement(now, { type: 'hrv_rmssd', unit: 'ms', value: 42 });
const strength = now => measurement(now, {
  exercise_type: 80, sport: 'strength', end_at: iso(now - 30000), title: 'Synthetic title',
});

test('Android contract validates identity, scope, dates and units while keeping accepted records', () => {
  const now = Date.parse('2026-11-01T12:00:00Z');
  const device = randomUUID();
  const body = envelope(device, now);
  const sleep = measurement(now, {
    type: 'sleep_analysis', unit: 's', value: 7200,
    start_at: '2026-11-01T01:00:00-04:00', end_at: '2026-11-01T02:00:00-05:00',
    start_offset_minutes: -240, end_offset_minutes: -300,
    stages: [{ start_at: '2026-11-01T01:00:00-04:00', end_at: '2026-11-01T01:00:00-05:00', stage: 'rem' }],
  });
  const batch = normalizeHealthConnectBatch({ ...body, metrics: [
    rmssd(now), sleep,
    measurement(now, { type: 'hrv_sdnn', unit: 'ms', value: 42 }),
    measurement(now, { type: 'body_mass', unit: 'kg', value: 70 }),
    measurement(now, { type: 'hrv_rmssd', unit: 'seconds', value: 1 }),
    measurement(now, { type: 'hrv_rmssd', unit: 'ms', value: 1, start_at: '2026-02-30T11:30:00Z' }),
    measurement(now, { type: 'step_count', unit: 'count', value: 0, end_at: iso(now) }),
    { ...rmssd(now), data_origin: 'ch.duartesantos.opengym.test' },
  ], workouts: [strength(now)] }, ['recovery', 'workouts', 'activity'], device, now);
  assert.equal(batch.rows.length, 4);
  assert.deepEqual(batch.reconciliation.metrics.reasons, {
    unsupported_metric: 1, scope_disabled: 1, invalid_unit: 1, invalid_record_identity_or_interval: 1, own_origin: 1,
  });
  assert.equal(batch.rows[0].method, 'RMSSD');
  assert.equal(batch.rows[1].stages[0].end - batch.rows[1].stages[0].start, 3600e3);
  assert.equal(batch.rows[1].startOffsetMinutes, -240);
  assert.equal(batch.rows[2].value, 0);
  assert.equal(batch.rows[3].elapsedSeconds, 30);
  assert.equal(batch.rows[3].meters, undefined);
  for (const invalid of [{ source: 'ios-healthkit' }, { schema_version: 2 }, { device_id: randomUUID() },
    { timezone: 'Fake/Zone' }, { metrics: Array(501).fill(null) }]) {
    assert.equal(normalizeHealthConnectBatch({ ...body, ...invalid }, ['recovery'], device, now), null);
  }
});

test('detailed workouts and series preserve units, bounds and their advanced consent', () => {
  const now = Date.parse('2026-11-01T12:00:00Z');
  const device = randomUUID();
  const base = envelope(device, now);
  const session = { ...strength(now), distance_meters: 100, active_seconds: 22, active_energy_kcal: 0,
    lap_info: 'unrecognized', route: [{ latitude: 1, longitude: 2 }] };
  session.laps = [{ start_at: session.start_at, end_at: session.end_at, distance_meters: 100 }];
  session.segments = [{ start_at: session.start_at, end_at: session.end_at, segment_type: 52, repetitions: 5 }];
  const speed = measurement(now, { type: 'speed', unit: 'm/s', end_at: session.end_at,
    samples: [{ at: session.start_at, value: 0 }, { at: session.end_at, value: 3.5 }] });
  const body = { ...base, workouts: [session], metrics: [speed] };
  const [series, workout] = normalizeHealthConnectBatch(body, ['advanced', 'workouts'], device, now).rows;
  assert.equal(series.samples[0].value, 0);
  assert.equal(series.samples[1].value, 3.5);
  assert.equal(workout.laps[0].meters, 100);
  assert.equal(workout.segments[0].reps, 5);
  assert.equal(workout.activeSeconds, 22);
  assert.equal(workout.elapsedPaceSecondsPerKm, 300);
  assert.equal(workout.kcal, 0);
  for (const key of ['totalKcal', 'route', 'lap_info']) assert.equal(workout[key], undefined);
  const limited = normalizeHealthConnectBatch(body, ['workouts'], device, now);
  assert.equal(limited.reconciliation.metrics.reasons.scope_disabled, 1);
  assert.equal(limited.rows[0].laps, undefined);
  const invalid = normalizeHealthConnectBatch({ ...body, metrics: [{ ...speed, samples: Array(257).fill(speed.samples[0]) }],
    workouts: [{ ...session, distance_meters: '100' }] }, ['advanced', 'workouts'], device, now);
  assert.equal(invalid.rows.length, 0);
  assert.equal(invalid.reconciliation.workouts.reasons.invalid_workout_summary, 1);
  assert.equal(invalid.reconciliation.metrics.reasons.invalid_series, 1);
});

test('Android HTTP ingestion binds the token and keeps Apple data, scopes and accounts separate', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-connect-android-'));
  const origin = 'https://vant.example.test';
  const secret = 'd'.repeat(64);
  fs.writeFileSync(path.join(dir, 'secret'), secret);
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [
    { id: 'athlete', name: 'Athlete' }, { id: 'coach', name: 'Coach', admin: true },
  ] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, PORT: '0', DATA_DIR: dir, ORIGIN: origin, RP_ID: 'vant.example.test',
      VANT_HEALTHSYNC: '1', VANT_HEALTH_CONNECT: '1', VANT_HEALTHSYNC_KEY: 'a'.repeat(64) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  for (const pipe of [child.stdout, child.stderr]) pipe.on('data', chunk => { log += chunk; });
  t.after(() => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => log);
  const root = '/api/health-connect';
  const device = randomUUID();
  async function request(url, { method = 'GET', body, uid, token, headerId = device } = {}) {
    const payload = uid + ':' + (Date.now() + 600000) + ':0:c';
    const signature = createHmac('sha256', secret).update(payload).digest('base64url');
    const response = await fetch('http://127.0.0.1:' + port + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(uid && { origin, cookie: '__Host-gymsid=' + payload + '.' + signature }),
        ...(token && { authorization: 'Bearer ' + token, 'x-device-id': headerId }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  const connect = (scopes, deviceId = device) => request(root + '/connect', {
    method: 'POST', uid: 'athlete', body: { consent: true, scopes, deviceId },
  });
  const initial = await connect(['workouts', 'recovery']);
  assert.equal(initial.status, 201);
  const token = initial.body.token;
  const upload = (body, credential = token, headerId = device) =>
    request(root + '/sync', { method: 'POST', body, token: credential, headerId });
  const list = (kind, uid = 'athlete') => request(root + '?kind=' + kind, { uid });
  const now = Date.now() - 5000;
  const workout = strength(now);
  const hrv = rmssd(now);
  const batch = { ...envelope(device, now), workouts: [workout], metrics: [hrv] };
  assert.equal((await list('workout')).body.verifiedAt, null);
  assert.equal((await upload(batch, token, randomUUID())).status, 401);
  assert.equal((await upload({ ...batch, device_id: randomUUID() })).status, 422);
  assert.equal((await upload(batch, token.replace('athlete.', 'coach.'))).status, 401);
  assert.equal((await request('/api/apple-health/sync', { method: 'POST', body: batch, token })).status, 401);
  assert.equal((await request(root, { token })).status, 401);
  const first = await upload(batch);
  assert.equal(first.status, 200);
  assert.equal(first.body.received, 2);
  const replay = await upload(batch);
  assert.equal(replay.body.received, 0);
  assert.deepEqual(replay.body.reconciliation, first.body.reconciliation);
  assert.equal((await upload({ ...batch, metrics: [{ ...hrv, value: 51 }] })).status, 409);
  assert.equal((await list('workout', 'coach')).body.records.length, 0);
  assert.equal((await request('/api/healthsync', { uid: 'athlete' })).body.workoutCount, 0);
  assert.equal((await request('/api/healthsync/batches', { uid: 'athlete' })).body.batches.length, 0);
  assert.ok((await list('workout')).body.verifiedAt);
  const appleConnection = await request('/api/healthsync/connect', {
    uid: 'athlete', method: 'POST', body: { consent: true, scopes: ['workouts'] },
  });
  assert.equal(appleConnection.status, 201);
  const appleBatch = { ...envelope(device, now), source: 'ios-healthkit', schema_version: 2, workouts: [{
    id: 'healthkit:' + randomUUID(), start_at: workout.start_at, end_at: workout.end_at,
    activity_type: 'walking', duration_seconds: 30,
  }] };
  const appleUpload = () => request('/api/apple-health/sync', {
    method: 'POST', token: appleConnection.body.token, body: appleBatch,
  });
  assert.equal((await appleUpload()).body.received, 1);
  assert.equal((await request('/api/healthsync/workouts', { uid: 'athlete' })).body.workouts.length, 1);
  assert.equal((await list('workout')).body.records.length, 1);

  const correction = { ...workout, title: 'Corrected', modified_at: iso(now + 500) };
  assert.equal((await upload({ ...envelope(device, now + 1000), workouts: [correction] })).body.received, 1);
  assert.equal((await upload({ ...envelope(device, now + 1001), workouts: [workout] })).body.received, 0);
  assert.equal((await list('workout')).body.records[0].title, 'Corrected');

  const db = new DatabaseSync(path.join(dir, 'healthsync.sqlite'), { readOnly: true });
  const saved = db.prepare("SELECT * FROM health_connect_records WHERE kind='hc_workout'").get();
  assert.ok(!saved.payload.includes('Corrected'));
  assert.ok(!saved.payload.includes(workout.id));
  assert.equal(db.prepare('SELECT hash FROM health_connect_connections').get().hash,
    createHash('sha256').update(token.split('.')[1]).digest('hex'));
  db.close();

  const narrowed = await connect(['workouts']);
  assert.equal((await upload(batch)).status, 401);
  const deletion = { ...envelope(device, now + 1500),
    deletions: [{ id: hrv.id, kind: 'metric' }, { id: workout.id, kind: 'workout' }] };
  const changed = await upload(deletion, narrowed.body.token);
  assert.equal(changed.body.deleted, 1);
  assert.equal(changed.body.reconciliation.deletions.reasons.scope_disabled, 1);
  assert.equal((await list('metric')).body.records.length, 1);
  assert.equal((await upload({ ...envelope(device, now + 1600), workouts: [correction] }, narrowed.body.token))
    .body.reconciliation.workouts.reasons.record_deleted, 1);
  assert.equal((await list('metric')).body.records.length, 1);
  await request(root + '/disconnect', { method: 'POST', uid: 'athlete' });
  assert.equal((await upload(batch, narrowed.body.token)).status, 401);
  await request(root, { method: 'DELETE', uid: 'athlete' });
  assert.equal((await list('metric')).body.records.length, 0);
  assert.equal((await request('/api/healthsync/workouts', { uid: 'athlete' })).body.workouts.length, 1);
  assert.equal((await appleUpload()).body.duplicates, 1);
  await request('/api/healthsync', { method: 'DELETE', uid: 'athlete' });
  assert.equal((await appleUpload()).status, 401);
  assert.ok(!log.includes(token));
  assert.ok(!log.includes('Synthetic title'));
});

test('synthetic ingestion for 30 and 100 athletes, flag rollback and SQLite restore', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-connect-capacity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const users = new Map();
  const factory = (dataDir, androidRequested) => createHealthSync({
    dataDir, androidRequested, key: 'c'.repeat(64), origin: 'https://vant.test', requested: true,
    json: (_res, status, body) => ({ status, body }), readBody: req => Promise.resolve(req.body),
    sessionVersion: () => 0, readSession: req => users.get(req.uid),
    findUser: id => users.get(id), limitAddress: req => req.uid,
  }).routes;
  const routes = factory(dir, true);
  const res = { setHeader() {} };
  const now = Date.now() - 2000;
  const requests = [];
  const elapsed = [];
  const table = path.join(dir, 'healthsync.sqlite');
  for (const size of [30, 100]) {
    for (let i = users.size; i < size; i++) {
      const uid = 'user' + i;
      users.set(uid, { id: uid });
      const deviceId = randomUUID();
      const { status, body } = await routes['POST /api/health-connect/connect']({
        uid, body: { consent: true, scopes: ['recovery'], deviceId },
      }, res);
      assert.equal(status, 201);
      requests.push({ uid, headers: { authorization: 'Bearer ' + body.token, 'x-device-id': deviceId },
        body: { ...envelope(deviceId, now), metrics: Array.from({ length: 50 }, () => rmssd(now)) } });
    }
    const start = performance.now();
    const uploads = await Promise.all(requests.map(req => routes['POST /api/health-connect/sync'](
      { ...req, body: { ...req.body, export_id: randomUUID() } }, res)));
    assert.ok(uploads.every(result => result.status === 200 && result.body.received + result.body.duplicates === 50));
    const source = new DatabaseSync(table, { readOnly: true });
    assert.equal(source.prepare('SELECT COUNT(*) AS n FROM health_connect_records').get().n, size * 50);
    source.close();
    elapsed.push({ athletes: size, milliseconds: Math.round(performance.now() - start), bytes: fs.statSync(table).size });
  }
  t.diagnostic(JSON.stringify(elapsed));
  const off = factory(dir, false);
  assert.equal((await off['POST /api/health-connect/sync'](requests[0], res)).status, 404);
  assert.equal((await off['POST /api/health-connect/connect']({ uid: 'user0' }, res)).status, 404);
  const copy = fs.mkdtempSync(path.join(dir, 'restore-'));
  const source = new DatabaseSync(table, { readOnly: true });
  await backup(source, path.join(copy, 'healthsync.sqlite'));
  source.close();
  const restored = new DatabaseSync(path.join(copy, 'healthsync.sqlite'), { readOnly: true });
  assert.equal(restored.prepare('PRAGMA quick_check').get().quick_check, 'ok');
  restored.close();
  const restoredRoutes = factory(copy, false);
  const { body } = await restoredRoutes['GET /api/health-connect']({
    uid: 'user0', url: '/api/health-connect?kind=metric',
  }, res);
  assert.equal(body.records.length, 50);
  assert.ok(body.records.every(row => row.method === 'RMSSD' && row.value === 42));
});
