import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { healthTransport } from '../sources/health-transport.js';

test('HealthSync transport accepts native TLS and requires independent proof on the proxy hop', () => {
  const token = 'a'.repeat(64);
  const trusted = healthTransport(token);
  const headers = { 'x-forwarded-proto': 'https', 'x-vant-https-proxy': token };
  assert.equal(trusted({ socket: { encrypted: true }, headers: {} }), true);
  assert.equal(trusted({ socket: {}, headers }), true);
  assert.equal(healthTransport()({ socket: {}, headers }), false);
  assert.equal(trusted({ socket: {}, headers: { ...headers, 'x-forwarded-proto': 'http' } }), false);
});

test('HealthySync v1.0.6 can connect, retry, correct, delete and fetch privately', async t => {
  const globalContextual = process.env.TEST_CONTEXTUAL_SYNC_ALL === '1';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-healthsync-test-'));
  const origin = 'https://vant.example.test';
  const secret = 'd'.repeat(64);
  fs.writeFileSync(path.join(dir, 'secret'), secret);
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [{ id: 'u_one', name: 'u_one' }, { id: 'u_two', name: 'u_two', admin: true }, { id: 'u_migration', name: 'u_migration' }] }));
  fs.writeFileSync(path.join(dir, 'state-u_one.json'), JSON.stringify({ routines: [{ id: 'planned-run', name: 'Run', ex: [] }], workouts: [{ id: 'completed-lift', entries: [] }] }));
  const oldDatabase = new DatabaseSync(path.join(dir, 'healthsync.sqlite'));
  oldDatabase.exec(`CREATE TABLE connections (
    owner TEXT PRIMARY KEY, hash TEXT, version INTEGER NOT NULL, consent TEXT NOT NULL, last_sync INTEGER, last_data INTEGER
  );
  CREATE TABLE batches (
    owner TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL,
    accepted INTEGER NOT NULL, duplicates INTEGER NOT NULL, PRIMARY KEY(owner,device,id)
  );`);
  const legacyExportId = randomUUID();
  const oldReceipt = oldDatabase.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?)');
  oldReceipt.run('u_two', randomUUID(), legacyExportId, Date.now(), 1, 0);
  oldReceipt.run('u_two', randomUUID(), randomUUID(), Date.now() - 46 * 86400e3, 1, 0);
  oldDatabase.prepare('INSERT INTO connections VALUES (?,?,?,?,?,?)').run(
    'u_two', '0'.repeat(64), 0, JSON.stringify({ at: 1, scopes: ['workouts'] }), 2, 1);
  oldDatabase.close();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, PORT: '0', DATA_DIR: dir, ORIGIN: origin, RP_ID: 'vant.example.test',
      VANT_HEALTHSYNC: '1', VANT_HEALTHSYNC_KEY: 'a'.repeat(64), VANT_HTTPS_PROXY_TOKEN: 'c'.repeat(64), VANT_SMART_SYNC: '1', VANT_SMART_SYNC_OWNERS: ' u_one, u_migration ', VANT_CONTEXTUAL_SYNC: globalContextual ? 'all' : '1', VANT_CONTEXTUAL_SYNC_OWNER: 'u_one', ADMIN_DATA_VIEW: 'on' },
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
  async function call(method, pathname, { uid, token, body, proxy = { 'x-forwarded-proto': 'https', 'x-vant-https-proxy': 'c'.repeat(64) } } = {}) {
    const response = await fetch('http://127.0.0.1:' + port + pathname, { method,
      headers: { 'Content-Type': 'application/json', ...proxy, ...(uid && { cookie: signed(uid), origin }),
        ...(token && { authorization: 'Bearer ' + token, 'x-device-id': body?.device_id || device, 'x-app-version': '1.0.6' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return [response.status, await response.json()];
  }
  for (const proxy of [{}, { 'x-forwarded-proto': 'https' },
    { 'x-forwarded-proto': 'https, http', 'x-vant-https-proxy': 'c'.repeat(64) },
    { 'x-forwarded-proto': 'https', 'x-vant-https-proxy': 'd'.repeat(64) }]) {
    const [status, body] = await call('GET', '/api/healthsync/workouts', { uid: 'u_one', proxy });
    assert.equal(status, 403);
    assert.equal(body.code, 'healthsync-https-required');
  }
  const config = await call('GET', '/api/config', { uid: 'u_one' });
  assert.equal(config[1].healthsync, true);
  assert.equal(config[1].smartSync, true, 'the allowlisted non-admin gets Smart Sync');
  assert.equal((await call('GET', '/api/config', { uid: 'u_two' }))[1].smartSync, undefined,
    'admin role alone does not grant Smart Sync');
  assert.equal((await call('GET', '/api/config'))[1].smartSync, undefined,
    'no rollout flag is exposed without a session');
  assert.equal(config[1].contextualSmartSync, globalContextual ? undefined : true);
  assert.equal(config[1].asyncContextualSmartSync, undefined, 'unconnected account');
  assert.equal((await call('GET', '/api/config', { uid: 'u_two' }))[1].asyncContextualSmartSync,
    globalContextual ? true : undefined, 'connected account outside the legacy allowlist');
  assert.equal((await call('GET', '/api/config'))[1].asyncContextualSmartSync, undefined);
  assert.equal((await call('GET', '/api/config', { uid: 'u_migration' }))[1].smartSync, true);
  assert.equal((await call('GET', '/api/config', { uid: 'u_migration' }))[1].contextualSmartSync, undefined);
  assert.equal((await call('GET', '/api/config'))[1].contextualSmartSync, undefined);
  const root = '/api/healthsync';
  assert.deepEqual(await call('GET', root + '?setup=1', { uid: 'u_one' }), [200, { connected: false }]);
  assert.equal((await call('POST', root + '/connect', { uid: 'u_one', body: {} }))[0], 400);
  const connect = uid => call('POST', root + '/connect', { uid, body: { consent: true, scopes: ['recovery', 'workouts'] } });
  const [created, connection] = await connect('u_one');
  assert.equal(created, 201);
  assert.equal((await call('GET', '/api/config', { uid: 'u_one' }))[1].asyncContextualSmartSync,
    globalContextual ? true : undefined);
  assert.equal(connection.url, origin);
  const token = connection.token;
  assert.deepEqual(await call('GET', root + '?setup=1', { uid: 'u_one' }), [200, { connected: true }]);
  const [, migrated] = await call('GET', root + '?status=1', { uid: 'u_two' });
  assert.equal(migrated.connected, true);
  assert.equal(migrated.verifiedAt, 2);
  assert.equal(migrated.lastData, 1);
  assert.equal(migrated.daily, undefined);
  const receipts = root + '/batches';
  const listReceipts = (uid, query = '') => call('GET', receipts + query, { uid });
  const [legacyStatus, legacy] = await listReceipts('u_two');
  assert.equal(legacyStatus, 200);
  assert.deepEqual(legacy.batches.map(row => [row.exportId, row.received, row.duplicates, row.reconciliation]),
    [[legacyExportId, 1, 0, null]]);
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
  const [receiptStatus, receiptList] = await listReceipts('u_one');
  assert.equal(receiptStatus, 200);
  assert.equal(receiptList.more, false);
  assert.equal(receiptList.batches.length, 1);
  const receipt = receiptList.batches[0];
  assert.equal(receipt.exportId, batch.export_id);
  assert.ok(Number.isSafeInteger(receipt.receivedAt));
  assert.deepEqual(receipt.reconciliation, {
    workouts: { submitted: 1, accepted: 1, duplicates: 0, discarded: 0, reasons: {} },
    metrics: { submitted: 5, accepted: 3, duplicates: 0, discarded: 2, reasons: { invalid_unit: 1, unsupported_metric: 1 } },
    deletions: { submitted: 0, accepted: 0, duplicates: 0, discarded: 0, reasons: {} },
  });
  assert.ok(!JSON.stringify(receiptList).includes('Synthetic device'));
  assert.equal((await call('GET', receipts, { token }))[0], 401);
  assert.equal((await listReceipts('u_two', '?exportId=' + batch.export_id))[1].batches.length, 0);
  assert.equal((await listReceipts('u_one', '?from=bad'))[0], 400);
  assert.equal((await listReceipts('u_one', '?through=' + (receipt.receivedAt - 1)))[1].batches.length, 0);
  const partial = { ...base, export_id: randomUUID(), workouts: [workout, { ...workout, duration_seconds: null }],
    metrics: [sample('step_count', 100, 'count')], deletions: [{ id: 'bad', kind: 'metric' }] };
  assert.deepEqual(await upload(partial), [200, { ok: true, received: 0, duplicates: 1, deleted: 0 }]);
  const [, partialReceipt] = await listReceipts('u_one', '?exportId=' + partial.export_id);
  assert.deepEqual(partialReceipt.batches[0].reconciliation, {
    workouts: { submitted: 2, accepted: 0, duplicates: 1, discarded: 1, reasons: { invalid_workout: 1 } },
    metrics: { submitted: 1, accepted: 0, duplicates: 0, discarded: 1, reasons: { scope_disabled: 1 } },
    deletions: { submitted: 1, accepted: 0, duplicates: 0, discarded: 1, reasons: { invalid_deletion: 1 } },
  });

  assert.equal((await upload({ ...batch, export_id: randomUUID(), device_id: otherDevice, metrics: [hrv], workouts: [] }))[1].duplicates, 1);
  const query = root + '?days=90&through=2026-11-25';
  const [, mine] = await call('GET', query, { uid: 'u_one' });
  assert.equal(mine.workouts.length, 1);
  assert.ok(mine.verifiedAt > 0);
  assert.equal(mine.workouts[0].integrationProvider, 'healthysync');
  assert.equal(mine.workouts[0].platform, 'apple_health');
  assert.equal(mine.workouts[0].sourceName, 'Synthetic device');
  assert.ok(mine.workouts[0].receivedAt > 0);
  assert.equal(mine.workouts[0].avgHr, 146);
  assert.equal(mine.workouts[0].kcal, undefined);
  assert.equal(mine.daily.find(row => row.hrv != null).hrv, 55);
  assert.equal(mine.daily.find(row => row.restingHr != null).restingHr, 50);
  assert.equal(mine.daily.find(row => row.sleep != null).sleep, 14400);
  assert.equal((await call('GET', query, { uid: 'u_two' }))[1].workouts.length, 0);
  assert.equal((await call('GET', query, { uid: 'u_two' }))[1].daily.length, 0);
  const recoveryReport = root + '/recovery?from=2026-11-25&through=2026-11-25';
  assert.equal((await call('GET', recoveryReport, { token }))[0], 401);
  assert.deepEqual(await call('GET', recoveryReport, { uid: 'u_two' }), [200, { daily: [], truncated: false }]);
  assert.equal((await call('GET', root + '/recovery?from=2026-02-31&through=2026-11-25', { uid: 'u_one' }))[0], 400);
  const [, report] = await call('GET', recoveryReport, { uid: 'u_one' });
  assert.equal(report.daily.length, 1);
  assert.equal(report.daily[0].sleep, 14400);
  assert.equal(report.daily[0].hrv, undefined);
  assert.equal(report.daily[0].restingHr, undefined);
  assert.equal(report.truncated, false);
  const [adminStatus, adminProfile] = await call('GET', '/api/admin/user?id=u_one', { uid: 'u_two' });
  assert.equal(adminStatus, 200);
  assert.ok(!JSON.stringify(adminProfile).includes(workout.id));
  const [tokenStatus, scoped] = await call('POST', '/api/tokens', {
    uid: 'u_one', body: { name: 'Synthetic assistant', scopes: { workouts: 'view', body: 'view' } },
  });
  assert.equal(tokenStatus, 200);
  assert.equal((await call('GET', query, { token: scoped.token }))[0], 401);
  assert.equal((await call('GET', receipts, { token: scoped.token }))[0], 401);
  const [scopedStatus, scopedProfile] = await call('GET', '/api/token/data', { token: scoped.token });
  assert.equal(scopedStatus, 200);
  assert.ok(!JSON.stringify(scopedProfile).includes(workout.id));
  assert.ok(!JSON.stringify(scopedProfile).includes('Synthetic device'));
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
  const afterLater = { ...later, generated_at: '2026-11-27T12:00:00Z', export_id: randomUUID() };
  assert.equal((await upload({ ...afterLater, metrics: [hrv] }))[1].duplicates, 1);
  assert.deepEqual(await upload({ ...later, metrics: [{ ...hrv, value: 66 }] }),
    [200, { ok: true, received: 0, duplicates: 1, deleted: 0 }]);
  const [, staleReceipt] = await listReceipts('u_one', '?exportId=' + later.export_id);
  assert.deepEqual(staleReceipt.batches[0].reconciliation.metrics,
    { submitted: 1, accepted: 0, duplicates: 0, discarded: 1, reasons: { stale_record: 1 } });
  assert.equal((await call('GET', root + '/samples?type=hrv_sdnn', { uid: 'u_one' }))[1].samples[0].value, 55);
  later.generated_at = '2026-11-28T12:00:00Z';
  const deletion = { ...later, export_id: randomUUID(), deletions: [{ id: hrv.id, kind: 'metric' }] };
  assert.equal((await upload({ ...deletion, device_id: otherDevice }))[1].deleted, 0);
  assert.equal((await upload(deletion))[1].deleted, 1);
  const [, deletionReceipts] = await listReceipts('u_one', '?exportId=' + deletion.export_id);
  assert.equal(deletionReceipts.batches.length, 2);
  const outcomes = deletionReceipts.batches.map(row => row.reconciliation.deletions).sort((a, b) => b.accepted - a.accepted);
  assert.deepEqual(outcomes, [
    { submitted: 1, accepted: 1, duplicates: 0, discarded: 0, reasons: {} },
    { submitted: 1, accepted: 0, duplicates: 0, discarded: 1, reasons: { different_device: 1 } },
  ]);
  assert.equal((await upload({ ...base, export_id: randomUUID(), metrics: [hrv] }))[1].received, 0);
  const more = Array.from({ length: 248 }, () => ({ ...workout, id: 'healthkit:' + randomUUID() }));
  assert.equal((await upload({ ...later, export_id: randomUUID(), workouts: more }))[1].received, 248);
  const [, page] = await call('GET', endpoint, { uid: 'u_one' });
  assert.equal(page.workouts.length, 250);
  const [, lastPage] = await call('GET', endpoint + '&after=' + page.next, { uid: 'u_one' });
  assert.equal(lastPage.workouts.length, 1);
  assert.equal(lastPage.next, null);
  assert.equal(new Set([...page.workouts, ...lastPage.workouts].map(row => row.id)).size, 251);
  // Import nine real-shaped nights and timed SDNN readings for the Readiness source.
  const through = '2026-11-24';
  const readinessPath = '/api/readiness/history?timezone=UTC&days=1&end=' + through;
  const [, beforeReadiness] = await call('GET', readinessPath, { uid: 'u_one' });
  assert.equal(beforeReadiness.snapshots[0].final_readiness, null);
  const recovery = Array.from({ length: 9 }, (_, i) => {
    const day = 16 + i;
    return [
      { ...sample('sleep_analysis', 28800, 'seconds', { sleep_stage: 'asleep_core' }),
        start_at: `2026-11-${day - 1}T23:00:00Z`, end_at: `2026-11-${day}T07:00:00Z` },
      { ...sample('hrv_sdnn', 55, 'ms'), start_at: `2026-11-${day}T03:00:00Z`, end_at: `2026-11-${day}T03:01:00Z` },
    ];
  }).flat();
  assert.equal((await upload({ ...later, export_id: randomUUID(), timezone: 'UTC', metrics: recovery,
    date_range: { start: '2026-11-15T00:00:00Z', end: '2026-11-26T00:00:00Z' } }))[1].received, 18);
  const [, withReadiness] = await call('GET', readinessPath, { uid: 'u_one' });
  const readiness = withReadiness.snapshots[0];
  assert.equal(readiness.mode, 'physiological');
  assert.equal(readiness.components.hrv, 85);
  assert.equal(readiness.components.sleep, 100);
  assert.equal(readiness.final_readiness, 91);
  assert.equal(readiness.sources.hrv.protocol, 'overnight');
  assert.equal(readiness.sources.sleep.source, 'estimated');
  const [, otherReadiness] = await call('GET', readinessPath, { uid: 'u_two' });
  assert.equal(otherReadiness.snapshots[0].final_readiness, null);
  assert.equal((await call('POST', root + '/disconnect', { uid: 'u_one' }))[0], 200);
  const [, disconnectedReadiness] = await call('GET', readinessPath, { uid: 'u_one' });
  assert.equal(disconnectedReadiness.snapshots[0].final_readiness, null);

  assert.equal((await upload(batch))[0], 401);
  const [, reconnected] = await connect('u_one');
  const [, pending] = await call('GET', query, { uid: 'u_one' });
  assert.equal(pending.verifiedAt, null);
  assert.ok(pending.lastData > 0);
  assert.equal((await upload({ ...base, export_id: randomUUID() }, reconnected.token))[0], 200);
  assert.equal((await upload(batch, reconnected.token))[0], 200);
  assert.equal((await call('GET', query, { uid: 'u_one' }))[1].verifiedAt, null);
  assert.equal((await upload({ ...later, export_id: randomUUID(), workouts: [workout] }, reconnected.token))[1].duplicates, 1);
  assert.ok((await call('GET', query, { uid: 'u_one' }))[1].verifiedAt > 0);
  assert.equal((await call('DELETE', root, { uid: 'u_one' }))[0], 200);
  assert.equal((await upload(batch, reconnected.token))[0], 401);
  assert.equal((await call('GET', query, { uid: 'u_one' }))[1].workouts.length, 0);
  assert.deepEqual((await listReceipts('u_one'))[1].batches, []);
  assert.equal((await listReceipts('u_two'))[1].batches.length, 1);
  const db = new DatabaseSync(path.join(dir, 'healthsync.sqlite'));
  try {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM batch_reconciliation WHERE owner=?').get('u_one').n, 0);
    const seed = db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?)');
    const receivedAt = Date.now();
    for (let i = 0; i < 100; i++) seed.run('u_two', otherDevice, randomUUID(), receivedAt, 1, 0);
  } finally { db.close(); }
  const [, firstReceiptPage] = await listReceipts('u_two');
  const [, lastReceiptPage] = await listReceipts('u_two', '?page=2&through=' + firstReceiptPage.through);
  assert.equal(firstReceiptPage.batches.length, 100);
  assert.equal(firstReceiptPage.more, true);
  assert.equal(lastReceiptPage.more, false);
  assert.equal(lastReceiptPage.batches.length, 1);
  assert.equal(new Set([...firstReceiptPage.batches, ...lastReceiptPage.batches].map(row => row.exportId)).size, 101);
  assert.ok(!log.includes(token));
  assert.ok(!log.includes('PRIVATE_TEST_MARKER'));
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
    hrv, { ...hrv, id: 'healthkit:' + randomUUID(), source_name: 'Phone' },
    { ...hrv, id: 'healthkit:' + randomUUID(), value: 61 },
    { ...hrv, id: 'healthkit:' + randomUUID(), value: 0 },
    { ...hrv, id: 'healthkit:aggregate:hrv_sdnn:2026-11-25', value: 77 },
  ] }, ['recovery']).rows;
  const [day] = dailyRecovery(rows);
  assert.equal(day.d, '2026-11-25');
  assert.equal(day.sleep, 7 * 3600);
  assert.equal(day.phases.asleep_core, 7140);
  assert.equal(day.hrv, 51);
  assert.equal(dailyRecovery(rows).length, 1);
  const shifted = { ...rows.find(row => row.stage === 'asleep_unspecified'), d: '2026-11-24', timezone: 'Pacific/Honolulu' };
  assert.equal(dailyRecovery([...rows.filter(row => row.stage !== 'asleep_unspecified'), shifted]).length, 1);
  assert.deepEqual(recoveryBaseline([day], '2026-11-26').hrv, { days: 1, average: null });
});

test('optional samples keep their contracted units and references use only previous measured days', async () => {
  const { normalizeBatch, recoveryBaseline } = await import('../sources/healthsync-model.js');
  const at = '2026-11-25T12:00:00Z';
  const measurements = [
    ['step_count', 'count', 5000], ['body_mass', 'kg', 78], ['respiratory_rate', 'count/min', 15],
    ['apple_sleeping_wrist_temperature', 'degC', 36], ['oxygen_saturation', 'percent', 98],
    ['cycling_cadence', 'count/min', 90], ['running_power', 'W', 220], ['cycling_power', 'W', 220],
    ['running_speed', 'm/s', 3], ['heart_rate', 'count/min', 140],
  ];
  const body = { device_id: randomUUID(), export_id: randomUUID(), generated_at: at,
    timezone: 'America/Mexico_City', source: 'ios-healthkit', schema_version: 2,
    date_range: { start: at, end: at },
    metrics: measurements.map(([type, unit, value]) => ({
      id: 'healthkit:' + randomUUID(), start_at: at, end_at: at, type, unit, value, source_bundle_id: 'test.watch',
    })).concat({ id: 'healthkit:' + randomUUID(), start_at: at, end_at: at, type: 'hrv_rmssd', value: 60, unit: 'ms' }),
  };
  const rows = normalizeBatch(body, ['recovery', 'activity', 'body', 'advanced']).rows;
  assert.deepEqual(rows.map(row => [row.type, row.unit, row.value]), measurements);
  assert.ok(rows.every(row => row.timezone === body.timezone && row.sourceBundle === 'test.watch'));
  const days = Array.from({ length: 7 }, (_, index) => ({ d: '2026-11-0' + (index + 2), hrv: 60, sleep: 7 * 3600 }));
  const baseline = recoveryBaseline([...days, { d: '2026-11-01', hrv: 120 }, { d: '2026-11-30', hrv: 120 }], '2026-11-30');
  assert.deepEqual(baseline, {
    hrv: { days: 7, average: 60 }, restingHr: { days: 0, average: null }, sleep: { days: 7, average: 25200 },
  });
});

test('sleep sums independent episodes across sources and counts overlap once', async () => {
  const { dailyRecovery } = await import('../sources/healthsync-model.js');
  const d = '2026-11-25';
  const sleep = (id, sourceName, start, end, stage) => ({
    id, sourceName, start: start * 3600000, end: end * 3600000, d, stage, type: 'sleep_analysis',
  });
  const [day] = dailyRecovery([
    sleep('night', 'Watch', 0, 6, 'asleep_core'),
    sleep('overlap', 'Phone', 5, 7, 'asleep_unspecified'),
    sleep('nap', 'Phone', 14, 15, 'asleep_deep'),
  ]);
  assert.equal(day.sleep, 28800);
  assert.deepEqual(day.phases, { asleep_core: 21600, asleep_unspecified: 3600, asleep_deep: 3600 });
  assert.equal(day.sleepStart, 0);
  assert.equal(day.sleepEnd, 15 * 3600000);
});

test('scheduled maintenance purges expired data for inactive athletes and keeps their workout history', async () => {
  const { createHealthSync } = await import('../sources/healthsync.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-healthsync-retention-'));
  const file = path.join(dir, 'healthsync.sqlite');
  const now = Date.now();
  const day = 86400e3;
  const adapter = createHealthSync({
    dataDir: dir, requested: true, origin: 'https://vant.example.test', key: 'a'.repeat(64),
    json: (_, status, body) => ({ status, body }), readSession: () => ({ id: 'inactive' }), sessionVersion: () => 0,
  });
  try {
    assert.equal((await adapter.routes['GET /api/healthsync'](
      { url: '/api/healthsync?setup=1' }, { setHeader() {} })).status, 200);
    const db = new DatabaseSync(file);
    try {
      const add = db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?)');
      const old = now - 100 * day;
      add.run('inactive', 'metric', 'old-pulse', 'device', 'heart_rate', '2026-01-01', old, old, old, 'dummy');
      add.run('inactive', 'workout', 'workout', 'device', 'running', '2026-01-01', old - day, old, old, 'dummy');
      add.run('inactive', 'metric', 'tombstone', 'device', '', '', 0, old, now - 181 * day, null);
      db.prepare('INSERT INTO connections(owner,version,consent,last_data) VALUES (?,?,?,?)').run('inactive', 0, '{"scopes":[]}', old);
      db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?)').run('inactive', 'device', 'expired', now - 46 * day, 0, 0);
      db.prepare('INSERT INTO batch_reconciliation VALUES (?,?,?,?)').run('inactive', 'device', 'expired', '{}');
      adapter.pruneExpired(now);
      adapter.pruneExpired(now);
      assert.deepEqual(db.prepare('SELECT id FROM records').all().map(row => row.id), ['workout']);
      assert.equal(db.prepare('SELECT last_data FROM connections').get().last_data, old - day);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM batches').get().n, 0);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM batch_reconciliation').get().n, 0);
    } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('daily recovery reports respiratory rate only on days with an observed measurement', async () => {
  const { dailyRecovery } = await import('../sources/healthsync-model.js');
  assert.deepEqual(dailyRecovery([
    { type: 'respiratory_rate', d: '2026-11-25', start: 1, end: 2, value: 15 },
    { type: 'respiratory_rate', d: '2026-11-25', start: 1, end: 2, value: 15 },
    { type: 'respiratory_rate', d: '2026-11-25', start: 2, end: 3, value: 17 },
    { type: 'respiratory_rate', d: '2026-11-25', aggregation: 'day', value: 20 },
    { type: 'resting_heart_rate', d: '2026-11-26', value: 50 },
  ]).map(row => row.respiratoryRate), [16, undefined]);
});

test('coach readiness reads only recovery samples imported under the current HealthSync consent', async t => {
  const { createHealthSync } = await import('../sources/healthsync.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-healthsync-coach-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const user = { id: 'synthetic' };
  const adapter = createHealthSync({
    dataDir: dir, requested: true, origin: 'https://vant.example.test', key: 'a'.repeat(64),
    json: (_, status, body) => ({ status, body }), readSession: () => user, sessionVersion: () => 0,
    findUser: () => user, limitAddress: () => 'fixture', readBody: async req => req.body,
  });
  const call = (route, req = {}) => adapter.routes[route](req, { setHeader() {} });
  const connect = scopes => call('POST /api/healthsync/connect', { body: { consent: true, scopes } });
  const { body: { token } } = await connect(['recovery']);
  const day = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  const device = randomUUID();
  const upload = await call('POST /api/apple-health/sync', {
    headers: { authorization: 'Bearer ' + token, 'x-device-id': device },
    body: { device_id: device, export_id: randomUUID(), generated_at: new Date().toISOString(),
      timezone: 'UTC', source: 'ios-healthkit', schema_version: 2,
      date_range: { start: day + 'T00:00:00Z', end: day + 'T10:00:00Z' },
      metrics: [{ type: 'sleep_analysis', value: 14400, unit: 'seconds', metadata: { sleep_stage: 'asleep_core' },
        id: 'healthkit:' + randomUUID(), start_at: day + 'T01:00:00Z', end_at: day + 'T05:00:00Z',
        source_name: 'Synthetic' }], workouts: [], deletions: [] },
  });
  assert.equal(upload.body.received, 1);
  const query = () => ({ zone: 'UTC', now: Date.now(), from: day, through: day, sleepOnly: true, currentConsentOnly: true });
  assert.ok(adapter.readinessSamples(user.id, query()).some(row => row.metric === 'sleep'));
  await call('POST /api/healthsync/disconnect');
  assert.deepEqual(adapter.readinessSamples(user.id, query()), []);
  await connect(['recovery']);
  assert.deepEqual(adapter.readinessSamples(user.id, query()), []);
  assert.ok(adapter.readinessSamples(user.id, { ...query(), currentConsentOnly: false }).length > 0);
  await connect(['workouts']);
  assert.deepEqual(adapter.readinessSamples(user.id, query()), []);
});

test('unusable current-consent receipt diagnostic is private and never verifies the connection', async t => {
  const { createHealthSync } = await import('../sources/healthsync.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-healthsync-diagnostic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const users = { qa_a: { id: 'qa_a' }, qa_b: { id: 'qa_b' } };
  const adapter = createHealthSync({
    dataDir: dir, requested: true, origin: 'https://vant.example.test', key: 'a'.repeat(64),
    json: (_, status, body) => ({ status, body }), readSession: req => users[req.uid],
    sessionVersion: () => 0, findUser: id => users[id], limitAddress: () => 'fixture', readBody: async req => req.body,
  });
  const call = (route, req = {}) => adapter.routes[route](req, { setHeader() {} });
  const connect = async uid => (await call('POST /api/healthsync/connect', { uid, body: { consent: true, scopes: ['recovery'] } })).body.token;
  const status = async uid => (await call('GET /api/healthsync', { uid, url: '/api/healthsync?status=1' })).body;
  const pause = () => new Promise(r => setTimeout(r, 4)); // strictly after consent timestamp
  const day = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  const device = randomUUID();
  const sample = (type, value, unit) => ({ type, value, unit, id: 'healthkit:' + randomUUID(),
    start_at: day + 'T01:00:00Z', end_at: day + 'T02:00:00Z', source_name: 'PRIVATE_FIXTURE' });
  const upload = (token, metrics = [], schema_version = 2) => call('POST /api/apple-health/sync', {
    headers: { authorization: 'Bearer ' + token, 'x-device-id': device },
    body: { device_id: device, export_id: randomUUID(), generated_at: new Date().toISOString(),
      timezone: 'UTC', source: 'ios-healthkit', schema_version, date_range: { start: day + 'T00:00:00Z', end: day + 'T10:00:00Z' },
      metrics, workouts: [], deletions: [] },
  });
  let token = await connect('qa_a');
  await connect('qa_b');
  assert.equal((await status('qa_a')).latestRejectedBatch, undefined);
  await pause();
  assert.equal((await upload(token, [], 1)).status, 200);
  assert.equal((await status('qa_a')).latestRejectedBatch, undefined);
  assert.equal((await upload(token, [sample('step_count', 10, 'count'), sample('blood_glucose', 10, 'mg/dL')])).status, 200);
  const own = await status('qa_a');
  assert.deepEqual(own.latestRejectedBatch, { submitted: 2, discarded: 2, reasons: { scope_disabled: 1, unsupported_metric: 1 } });
  assert.equal(own.verifiedAt, null);
  assert.equal(own.lastData, null);
  assert.equal(own.lastSync, null);
  assert.ok(!JSON.stringify(own.latestRejectedBatch).includes('PRIVATE_FIXTURE'));
  assert.equal((await status('qa_b')).latestRejectedBatch, undefined);
  assert.equal((await call('GET /api/healthsync', { url: '/api/healthsync?status=1' })).status, 401);
  await pause();
  await upload(token, [sample('step_count', 1, 'count')]);
  assert.deepEqual((await status('qa_a')).latestRejectedBatch, { submitted: 1, discarded: 1, reasons: { scope_disabled: 1 } });
  await upload(token, []);
  assert.equal((await status('qa_a')).latestRejectedBatch.submitted, 1);
  await pause();
  token = await connect('qa_a');
  assert.equal((await status('qa_a')).latestRejectedBatch, undefined);
  await pause();
  await upload(token, [sample('step_count', 10, 'count')]);
  assert.equal((await status('qa_a')).latestRejectedBatch.reasons.scope_disabled, 1);
  await call('POST /api/healthsync/disconnect', { uid: 'qa_a' });
  assert.equal((await status('qa_a')).latestRejectedBatch, undefined);
  assert.equal((await upload(token, [sample('step_count', 10, 'count')])).status, 401);
  token = await connect('qa_a');
  await pause();
  await upload(token, [sample('step_count', 10, 'count')]);
  await pause();
  await upload(token, [sample('hrv_sdnn', 47, 'ms')]);
  assert.ok(Number.isFinite((await status('qa_a')).verifiedAt));
  await pause();
  await upload(token, [sample('step_count', 10, 'count')]);
  assert.equal((await status('qa_a')).latestRejectedBatch, undefined);
});
