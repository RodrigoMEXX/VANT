import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHealthSync } from '../sources/healthsync.js';
import { transferHealthPages } from '../../frontend/src/lib/health-connect-transfer.js';

test('foreground adapter posts a native-shaped page, retrieves its original series and applies provider deletions', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vant-hc-foreground-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const user = { id: 'test_athlete' };
  const app = createHealthSync({ dataDir: dir, origin: 'https://vant.test', key: 'b'.repeat(64), requested: true,
    androidRequested: true, readSession: req => req.uid === user.id ? user : null, findUser: id => id === user.id ? user : null,
    sessionVersion: () => 0, limitAddress: () => 'fixture', readBody: async req => req.body,
    json: (_res, status, body) => ({ status, body }) });
  const res = { setHeader() {} };
  const deviceId = randomUUID(), root = '/api/health-connect';
  const connection = await app.routes['POST ' + root + '/connect']({ uid: user.id, body: {
    deviceId, scopes: ['advanced'], consent: true,
  } }, res);
  assert.equal(connection.status, 201);
  const upload = async body => {
    const response = await app.routes['POST ' + root + '/sync']({ body,
      headers: { authorization: 'Bearer ' + connection.body.token, 'x-device-id': deviceId } }, res);
    assert.equal(response.status, 200);
    return response.body;
  };
  const get = url => app.routes['GET ' + url.split('?')[0]]({ uid: user.id, url }, res);
  const now = Date.now();
  const cursor = { change: 'initial', from: null };
  const config = { deviceId, timezone: 'America/Mexico_City', scopes: ['advanced'], cursors: { heart_rate: cursor } };
  const rows = await get(root + '?kind=metric');
  assert.equal(rows.body.verifiedAt, null);
  const start = now - 90000;
  const iso = time => new Date(time).toISOString();
  const id = 'healthconnect:' + randomUUID();
  const samples = Array.from({ length: 600 }, (_, i) => ({ at: iso(start + i * 100), value: 100 + i % 30 }));
  const record = { id, type: 'heart_rate', unit: 'bpm', samples, modified_at: iso(now - 5000),
    data_origin: 'com.example.fixture', start_at: iso(start), end_at: iso(now - 6000) };
  const native = {
    exportStatus: async () => ({ types: [{ type: 'heart_rate', scope: 'advanced', granted: true, supported: true }] }),
    exportChanges: async ({ cursor }) => cursor === 'initial' ? { records: [record], next: 'published', more: false } :
      { deletions: [{ kind: 'metric', type: 'heart_rate', id }], next: 'deleted', more: false },
  };
  const input = { native, config, upload, store: async () => {}, shouldContinue: () => true, now: () => now };
  const result = await transferHealthPages(input);
  assert.equal(result.parts, 3);
  assert.equal(result.discarded, 0);
  assert.equal(cursor.change, 'published');
  const [server] = (await get(root + '?kind=metric')).body.records;
  assert.equal(server.statistics.count, 600);
  assert.equal(server.sourceBundle, record.data_origin);
  const seriesQuery = root + '/series?' + new URLSearchParams({ id: server.id, revision: server.revision });
  const received = [];
  for (let i = 0; i < 3; i++) received.push(...(await get(seriesQuery + '&part=' + i)).body.samples);
  assert.deepEqual(received, samples.map(sample => ({ at: Date.parse(sample.at), value: sample.value })));
  await transferHealthPages(input);
  assert.equal(cursor.change, 'deleted');
  assert.equal((await get(seriesQuery)).status, 404);
});
