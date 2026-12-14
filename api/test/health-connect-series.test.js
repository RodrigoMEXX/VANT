import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ANDROID_CHUNKS_PER_OWNER } from '../sources/health-connect-series.js';
import { ANDROID_ROWS_PER_OWNER, createHealthSync } from '../sources/healthsync.js';

const DAY = 86400e3;
const iso = ms => new Date(ms).toISOString();
const root = '/api/health-connect';

test('complete series publishes atomically, preserves nanoseconds, archives and revokes independently', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-hc-series-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const users = { athlete: { id: 'athlete' }, other: { id: 'other' } };
  const app = createHealthSync({ dataDir: dir, origin: 'https://vant.test', key: 'c'.repeat(64),
    requested: true, androidRequested: true, readSession: req => users[req.uid], findUser: id => users[id],
    sessionVersion: () => 0, limitAddress: () => 'test', readBody: async req => req.body,
    json: (_res, status, body) => ({ status, body }) });
  const res = { setHeader() {} };
  const device = randomUUID();
  const account = await app.routes['POST ' + root + '/connect']({
    uid: 'athlete', body: { deviceId: device, consent: true, scopes: ['advanced', 'workouts'] },
  }, res);
  const headers = { authorization: 'Bearer ' + account.body.token, 'x-device-id': device };
  const now = Date.now() - 5000;
  const start = now - 3600e3;
  const record = { id: 'healthconnect:' + randomUUID(), data_origin: 'com.example.test', modified_at: iso(start + 20000),
    start_at: iso(start), end_at: iso(start + 20000), type: 'speed', unit: 'm/s' };
  const points = Array.from({ length: 600 }, (_, i) => {
    const stamp = iso(start + i * 10);
    return { at: stamp.replace('Z', '123456Z'), value: 3 + i / 1000 };
  });
  const chunks = [0, 1, 2].map(index => ({
    ...record, part: { index, count: 3 }, samples: points.slice(index * 256, (index + 1) * 256),
  }));
  const payload = (metrics = [], deletions = [], workouts = []) => ({
    source: 'android-health-connect', schema_version: 1, device_id: device, export_id: randomUUID(),
    generated_at: iso(now), date_range: { start: iso(now - 2 * DAY), end: iso(now) },
    timezone: 'UTC', metrics, deletions, workouts,
  });
  const upload = body => app.routes['POST ' + root + '/sync']({ headers, body }, res);
  const get = (route, query, uid = 'athlete') => app.routes['GET ' + route]({ uid, url: route + query }, res);
  const rows = async () => (await get(root, '?kind=metric')).body.records;

  const second = payload([chunks[1]]);
  assert.equal((await upload(second)).body.partsAccepted, 1);
  assert.equal((await upload(second)).body.partsAccepted, 1);
  assert.deepEqual(await rows(), []);
  assert.equal((await upload(payload([chunks[0]]))).body.received, 0);
  assert.equal((await upload(payload([chunks[2]]))).body.received, 1);
  const [complete] = await rows();
  assert.equal(complete.statistics.count, 600);
  assert.equal(complete.statistics.max, 3.599);
  assert.equal(complete.resolution, 'paged');
  const seriesQuery = '?' + new URLSearchParams({ id: complete.id, revision: complete.revision });
  const readPart = (index, uid) => get(root + '/series', seriesQuery + '&part=' + index, uid);
  const unpacked = [];
  for (let part = 0; part < 3; part++) {
    const page = await readPart(part);
    assert.equal(page.status, 200);
    assert.equal(page.body.nextPart, part < 2 ? part + 1 : null);
    unpacked.push(...page.body.samples);
  }
  assert.deepEqual(unpacked, points.map(point => ({
    at: Date.parse(point.at), subMillisecondNanos: 123456, value: point.value,
  })));
  assert.equal((await readPart(0, 'other')).status, 404);

  const revision = chunks.map(chunk => ({ ...chunk, modified_at: iso(start + 21000) }));
  assert.equal((await upload(payload([revision[0]]))).body.received, 0);
  assert.equal((await rows())[0].revision, complete.revision);
  assert.equal((await upload(payload([revision[1], revision[2]]))).body.received, 1);
  assert.equal((await readPart(0)).status, 409);
  const deletion = { kind: 'metric', type: 'speed', id: record.id };
  assert.equal((await upload(payload([], [deletion]))).body.deleted, 1);
  assert.deepEqual(await rows(), []);
  assert.equal((await upload(payload([chunks[0]]))).body.reconciliation.metrics.reasons.record_deleted, 1);

  const archived = { ...record, id: 'healthconnect:' + randomUUID() };
  const old = now - 365 * DAY;
  const oldPayload = { ...payload(), date_range: { start: iso(old - DAY), end: iso(old + DAY) },
    metrics: [{ ...archived, start_at: iso(old), end_at: iso(old + 20000), modified_at: iso(old + 20000),
      part: { index: 0, count: 1 }, samples: [{ at: iso(old + 10), value: 3 }, { at: iso(old + 20), value: 4 }] }] };
  assert.equal((await upload(oldPayload)).body.received, 1);
  const [history] = await rows();
  assert.equal(history.statistics.sum, 7);
  assert.equal(history.resolution, 'summary');
  assert.equal(history.samples, undefined);
  assert.equal((await get(root, '?kind=metric&from=' + iso(old).slice(0, 10))).body.records.length, 1);
  app.pruneExpired(now + 100 * DAY);
  const db = new DatabaseSync(path.join(dir, 'healthsync.sqlite'), { readOnly: true });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM health_connect_series').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM health_connect_batches').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM health_connect_records WHERE payload IS NOT NULL').get().n, 1);
  const hashed = createHash('sha256').update(history.id).digest('hex');
  assert.ok(db.prepare('SELECT payload FROM health_connect_records WHERE id=?').get(hashed).payload.startsWith('v1.'));
  db.close();
  await app.routes['DELETE ' + root]({ uid: 'athlete' }, res);
  assert.deepEqual(await rows(), []);
});

test('annual capacity projection for 30 and 100 synthetic athletes at six training days per week', t => {
  const profiles = [30, 100].map(athletes => {
    const totals = { athletes, maxAnnualRows: 0, maxActiveChunks: 0, annualRecords: 0,
      annualSamples: 0, rawSamplesAtPeak: 0, accountsOverFormerLimit: 0 };
    for (let athlete = 0; athlete < athletes; athlete++) {
      let annual = 0, yearSamples = 0, activeChunks = 0, activePoints = 0, peakPoints = 0, peakChunks = 0;
      const recent = [];
      for (let day = 0; day < 365; day++) {
        const training = (day + athlete) % 7 !== 6;
        const minutes = training ? 45 + ((day * 7 + athlete * 13) % 61) : 0;
        // One point per second per series, plus minute-granularity steps, distance and energy when training.
        // Recovery and body metrics include nocturnal readings, steps outside training and periodic weight.
        const channels = training ? (athlete % 3 === 0 ? 5 : 3) : 0;
        const points = channels * minutes * 60;
        const chunks = channels * Math.ceil(minutes * 60 / 256);
        annual += 30 + (day % 7 === 0 ? 4 : 0) + (training ? 1 + channels + minutes * 3 : 0);
        recent.push({ points, chunks });
        activeChunks += chunks;
        activePoints += points;
        yearSamples += points;
        if (recent.length > 90) {
          const removed = recent.shift();
          activeChunks -= removed.chunks;
          activePoints -= removed.points;
        }
        peakPoints = Math.max(peakPoints, activePoints);
        peakChunks = Math.max(peakChunks, activeChunks);
      }
      totals.maxAnnualRows = Math.max(totals.maxAnnualRows, annual);
      totals.maxActiveChunks = Math.max(totals.maxActiveChunks, peakChunks);
      totals.annualRecords += annual;
      totals.annualSamples += yearSamples;
      totals.rawSamplesAtPeak += peakPoints;
      if (annual > 20000) totals.accountsOverFormerLimit++;
      assert.ok(annual * 760 / 365 < ANDROID_ROWS_PER_OWNER, '760-day extrapolation exceeds parent-row quota');
      assert.ok(peakChunks < ANDROID_CHUNKS_PER_OWNER, '90-day peak exceeds raw-chunk quota');
    }
    return totals;
  });
  assert.equal(profiles[0].accountsOverFormerLimit, 30);
  assert.equal(profiles[1].accountsOverFormerLimit, 100);
  t.diagnostic(JSON.stringify(profiles));
});
