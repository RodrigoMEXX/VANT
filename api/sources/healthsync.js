import { appleHealthCandidates } from '../readiness/apple-health.js';
import { shiftDate } from '../readiness/calendar.js';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { seal, open } from '../integrations/crypto.js';
import { createWindow } from '../rate-limit.js';
import { countDiscard, dailyRecovery, metricSpecs, normalizeBatch, recoveryBaseline, SCOPES, UUID } from './healthsync-model.js';

import { ANDROID_DEVICE_PREFIX, ANDROID_HISTORY_RETENTION, ANDROID_RAW_RETENTION, ANDROID_SCOPES, healthConnectMetrics, normalizeHealthConnectBatch } from './health-connect-model.js';

import { smartMergeSchema, smartMergeStore } from './smart-merge-store.js';
import { healthConnectSeries, seriesRevision, seriesSchema, summarizeInline } from './health-connect-series.js';

const require = createRequire(import.meta.url);
const DAY = 86400e3;
const RECOVERY = "'hrv_sdnn','resting_heart_rate','sleep_analysis'";
const SAMPLE_LIMIT = 6000;
const RECEIPT_RETENTION = 45 * DAY;
const SAMPLE_RETENTION = 90 * DAY;
const TOMBSTONE_RETENTION = 180 * DAY;
const RECEIPT_PAGE_SIZE = 100;
const FREQUENT = new Set(['heart_rate', 'running_power', 'running_speed', 'cycling_power', 'cycling_cadence']);
const EXPIRED_RECORD = `(kind IN ('metric','workout') AND ((payload IS NULL AND imported<?) OR
  (metric IN (${[...FREQUENT].map(() => '?').join(',')}) AND started<?)))`;
const expiryArgs = now => [now - TOMBSTONE_RETENTION, ...FREQUENT, now - SAMPLE_RETENTION];
const ANDROID_ROOT = '/api/health-connect';
const ANDROID_UPLOAD = 'POST ' + ANDROID_ROOT + '/sync';
export const ANDROID_ROWS_PER_OWNER = 200000;
const ANDROID_SERIES_TYPES = Object.keys(healthConnectMetrics).filter(type => healthConnectMetrics[type].shape === 'series');
const ANDROID_RECEIPTS_PER_OWNER = 10000;
const androidKinds = "'hc_metric','hc_workout'";
const UPLOAD = 'POST /api/apple-health/sync';
const ROOT = '/api/healthsync';
const hash = value => createHash('sha256').update(value).digest('hex');
const isoDay = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

export function createHealthSync({ dataDir, key, origin, requested, androidRequested, smartMergeRequested, smartMergeOwners, json, readBody, readSession, sessionVersion, findUser, limitAddress, readState }) {
  const authorized = requested && /^https:\/\//i.test(origin) && /^[a-f0-9]{64}$/i.test(key || '');
  if (requested && !authorized) console.warn('HealthSync disabled: requires HTTPS origin and a 32-byte storage key.');
  const storageKey = authorized ? Buffer.from(key, 'hex') : null;
  const androidEnabled = authorized && androidRequested === true;
  const smartEnabled = authorized && smartMergeRequested === true;
  const rolloutOwners = new Set((smartMergeOwners || '').split(',').map(id => id.trim()).filter(Boolean));
  const smartAllowed = owner => smartEnabled && (!rolloutOwners.size || rolloutOwners.has(owner));
  const file = path.join(dataDir, 'healthsync.sqlite');
  let db;
  const ipBudget = createWindow({ max: 1200, windowMs: 60000 });
  const ownerBudget = createWindow({ max: 300, windowMs: 60000 });

  function database() {
    if (db) return db;
    fs.closeSync(fs.openSync(file, 'a', 0o600));
    fs.chmodSync(file, 0o600);
    const { DatabaseSync } = require('node:sqlite');
    const candidate = new DatabaseSync(file);
    try {
      candidate.exec(`
        PRAGMA busy_timeout = 3000;
        PRAGMA secure_delete = ON;
        CREATE TABLE IF NOT EXISTS connections (
          owner TEXT PRIMARY KEY, hash TEXT, version INTEGER NOT NULL, consent TEXT NOT NULL,
          last_sync INTEGER, last_data INTEGER, verified_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS health_connect_connections (
          owner TEXT PRIMARY KEY, device TEXT NOT NULL, hash TEXT, version INTEGER NOT NULL, consent TEXT NOT NULL,
          last_sync INTEGER, verified_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS records (
          owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, device TEXT NOT NULL,
          metric TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL, updated INTEGER NOT NULL,
          imported INTEGER NOT NULL, payload TEXT,
          PRIMARY KEY(owner,kind,id)
        );
        CREATE INDEX IF NOT EXISTS healthsync_range ON records(owner,kind,date,started) WHERE payload IS NOT NULL;
        CREATE TABLE IF NOT EXISTS workout_links (
          owner TEXT NOT NULL, id TEXT NOT NULL, routine TEXT NOT NULL, PRIMARY KEY(owner,id)
        );
        CREATE TABLE IF NOT EXISTS completed_workout_links (
          owner TEXT NOT NULL, id TEXT NOT NULL, workout TEXT NOT NULL,
          PRIMARY KEY(owner,id), UNIQUE(owner,workout)
        );
        CREATE TABLE IF NOT EXISTS batches (
          owner TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL,
          accepted INTEGER NOT NULL, duplicates INTEGER NOT NULL,
          PRIMARY KEY(owner,device,id)
        );
        CREATE INDEX IF NOT EXISTS healthsync_metric_range ON records(owner,metric,date) WHERE payload IS NOT NULL;
        CREATE TABLE IF NOT EXISTS batch_reconciliation (
          owner TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, counts TEXT NOT NULL,
          PRIMARY KEY(owner,device,id)
        );
        CREATE INDEX IF NOT EXISTS healthsync_batches_received ON batches(owner,at DESC,id DESC,device DESC);
        CREATE TRIGGER IF NOT EXISTS healthsync_remove_batch_reconciliation AFTER DELETE ON batches
          BEGIN DELETE FROM batch_reconciliation WHERE owner=OLD.owner AND device=OLD.device AND id=OLD.id; END;
      `);
      candidate.exec('BEGIN IMMEDIATE');
      if (!candidate.prepare('PRAGMA table_info(connections)').all().some(column => column.name === 'verified_at')) {
        candidate.exec('ALTER TABLE connections ADD COLUMN verified_at INTEGER');
        candidate.exec("UPDATE connections SET verified_at=last_sync WHERE hash IS NOT NULL AND last_data IS NOT NULL AND last_sync>=json_extract(consent, '$.at')");
      }
      candidate.exec(seriesSchema);
      if (smartEnabled) candidate.exec(smartMergeSchema);
      // Move Android data from development builds that used the Apple tables.
      if (candidate.prepare('PRAGMA table_info(records)').all().some(column => column.name === 'hc_resolution')) {
        candidate.exec(`
          INSERT OR IGNORE INTO health_connect_records SELECT * FROM records WHERE kind IN ('hc_metric','hc_workout');
          INSERT OR IGNORE INTO health_connect_batches SELECT * FROM batches WHERE device LIKE 'hc:%';
          INSERT OR IGNORE INTO health_connect_receipts SELECT * FROM batch_reconciliation WHERE device LIKE 'hc:%';
          DELETE FROM records WHERE kind IN ('hc_metric','hc_workout');
          DELETE FROM batches WHERE device LIKE 'hc:%';
          ALTER TABLE records DROP COLUMN hc_resolution;
        `);
      }
      candidate.exec('COMMIT');
    } catch (error) { candidate.close(); throw error; }
    db = candidate;
    return db;
  }
  const get = (sql, ...args) => database().prepare(sql).get(...args);
  const all = (sql, ...args) => database().prepare(sql).all(...args);
  const run = (sql, ...args) => database().prepare(sql).run(...args);
  function transaction(task) {
    const store = database();
    store.exec('BEGIN IMMEDIATE');
    try {
      const result = task();
      store.exec('COMMIT');
      return result;
    } catch (error) { store.exec('ROLLBACK'); throw error; }
  }

  const connection = id => get('SELECT * FROM connections WHERE owner=?', id);
  const androidConnection = id => get('SELECT * FROM health_connect_connections WHERE owner=?', id);
  const aad = (owner, kind, id) => JSON.stringify(['vant-healthsync', owner, kind, id]);
  const encrypt = (owner, kind, id, payload) => seal(storageKey, JSON.stringify(payload), aad(owner, kind, id));
  const decrypt = (owner, kind, id, payload) => {
    const data = open(storageKey, payload, aad(owner, kind, id));
    if (data === null) throw new Error('HealthSync unavailable: storage key does not decrypt a record.');
    return JSON.parse(data);
  };
  const decode = (owner, record) => decrypt(owner, record.kind, record.id, record.payload);
  const series = healthConnectSeries({ get, all, run, encrypt, decrypt, hash });
  const present = (owner, record) => ({
    ...decode(owner, record), integrationProvider: 'healthysync', platform: 'apple_health', receivedAt: record.imported,
  });
  function workoutConsent(owner, android) {
    const user = findUser(owner);
    if (!user || user.disabled) return false;
    const link = android ? androidConnection(owner) : connection(owner);
    return !!link?.hash && link.version === sessionVersion(user) && JSON.parse(link.consent).scopes.includes('workouts');
  }

  function smartRecords(owner, from, to) {
    const rows = [];
    if (workoutConsent(owner, false)) rows.push(...all(`SELECT r.*, c.workout FROM records r
      LEFT JOIN completed_workout_links c ON c.owner=r.owner AND c.id=r.id
      WHERE r.owner=? AND kind='workout' AND payload IS NOT NULL AND started BETWEEN ? AND ?
      ORDER BY started DESC,id LIMIT 1001`, owner, from, to));
    if (androidEnabled && workoutConsent(owner, true)) rows.push(...all(`SELECT * FROM health_connect_records
      WHERE owner=? AND kind='hc_workout' AND payload IS NOT NULL AND started BETWEEN ? AND ?
      ORDER BY started DESC,id LIMIT 1001`, owner, from, to));
    if (rows.length > 1000) return null;
    return rows.map(row => smartRecord(owner, row));
  }

  const smartRecord = (owner, row) => ({
    ...(row.kind === 'workout' ? present(owner, row) : { ...decode(owner, row),
      provider: 'health-connect', integrationProvider: 'health_connect', platform: 'android', receivedAt: row.imported }),
    digest: row.id, completedWorkoutId: row.workout ?? undefined,
  });
  const smart = smartMergeStore({ all, get, run, transaction, records: smartRecords, enabled: smartEnabled });

  function reconcileSmart(owner, state = undefined, batch = null) {
    if (!smartAllowed(owner)) return;
    try {
      const now = Date.now();
      const current = state ?? readState(owner);
      if (!current?.trainingOccurrences) return;
      const days = batch ? [...new Set(batch.rows.filter(row => row.kind === 'workout')
        .map(row => Math.floor(row.start / DAY) * DAY))] : [];
      if (days.length) {
        for (const day of days.slice(0, 31)) smart.reconcile(owner, current, day - DAY, day + 2 * DAY);
      } else if (!batch) smart.reconcile(owner, current, now - 7 * DAY, now);
    } catch { console.error('Smart Merge reconciliation failed'); }
  }

  function cleanSmart(owner, digest = null) {
    if (!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='occurrence_activity_links'")) return;
    if (digest) run('DELETE FROM occurrence_activity_links WHERE owner=? AND activity=?', owner, digest);
    else run('DELETE FROM occurrence_activity_links WHERE owner=?', owner);
  }

  function cleanSmartProvider(owner, android) {
    if (!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='occurrence_activity_links'")) return;
    const source = android ? "SELECT id FROM health_connect_records WHERE owner=? AND kind='hc_workout'"
      : "SELECT id FROM records WHERE owner=? AND kind='workout'";
    run(`DELETE FROM occurrence_activity_links WHERE owner=? AND activity IN (${source})`, owner, owner);
  }

  function authenticate(header) {
    const match = /^Bearer ([\w-]{1,80})\.(vhs2_[\w-]{43})$/.exec(header || '');
    if (!match) return null;
    const user = findUser(match[1]);
    if (!user || user.disabled) return null;
    const link = connection(user.id);
    if (!link?.hash || link.version !== sessionVersion(user)) return null;
    if (!timingSafeEqual(Buffer.from(link.hash, 'hex'), Buffer.from(hash(match[2]), 'hex'))) return null;
    return { user, link };
  }

  function authenticateAndroid(req) {
    const match = /^Bearer ([\w-]{1,80})\.(vhc1_[\w-]{43})$/.exec(req.headers.authorization || '');
    if (!match) return null;
    const user = findUser(match[1]);
    if (!user || user.disabled) return null;
    const link = androidConnection(user.id);
    if (!link?.hash || link.version !== sessionVersion(user) ||
        req.headers['x-device-id']?.toLowerCase() !== link.device ||
        !timingSafeEqual(Buffer.from(link.hash, 'hex'), Buffer.from(hash(match[2]), 'hex'))) return null;
    return { user, link };
  }

  function ingest(owner, batch, scopes) {
    const android = scopes !== undefined;
    const records = android ? 'health_connect_records' : 'records';
    const batches = android ? 'health_connect_batches' : 'batches';
    const receipts = android ? 'health_connect_receipts' : 'batch_reconciliation';
    const storageKind = kind => android ? 'hc_' + kind : kind;
    const fingerprint = android ? hash(JSON.stringify(batch)) : null;
    if (batch.empty) return { ok: true, received: 0, duplicates: 0, deleted: 0 };
    return transaction(() => {
      const now = Date.now();
      const prior = get(`SELECT accepted,duplicates FROM ${batches} WHERE owner=? AND device=? AND id=?`, owner, batch.device, batch.exportId);
      if (prior) {
        const replay = { ok: true, received: 0, duplicates: prior.accepted + prior.duplicates, deleted: 0 };
        if (android) {
          const stored = get(`SELECT counts FROM ${receipts} WHERE owner=? AND device=? AND id=?`, owner, batch.device, batch.exportId);
          const receipt = stored && JSON.parse(stored.counts);
          if (receipt?.fingerprint !== fingerprint) return { conflict: true };
          replay.reconciliation = receipt.reconciliation;
          if (receipt.partsAccepted) replay.partsAccepted = receipt.partsAccepted;
        }
        return replay;
      }
      let available = Infinity;
      if (android) {
        run('DELETE FROM health_connect_batches WHERE owner=? AND device LIKE ? AND at<?', owner, ANDROID_DEVICE_PREFIX + '%', now - RECEIPT_RETENTION);
        if (get('SELECT COUNT(*) AS n FROM health_connect_batches WHERE owner=? AND device LIKE ?', owner, ANDROID_DEVICE_PREFIX + '%').n >= ANDROID_RECEIPTS_PER_OWNER) return null;
        run('DELETE FROM health_connect_records WHERE owner=? AND kind IN (' + androidKinds + ') AND started<?', owner, now - ANDROID_HISTORY_RETENTION);
        available = ANDROID_ROWS_PER_OWNER - get('SELECT COUNT(*) AS n FROM health_connect_records WHERE owner=? AND kind IN (' + androidKinds + ')', owner).n;
      }
      let received = 0, duplicates = 0, deleted = 0, partsAccepted = 0;
      const { reconciliation } = batch;
      const usable = new Set();
      const lookup = database().prepare(`SELECT * FROM ${records} WHERE owner=? AND kind=? AND id=?`);
      const store = database().prepare(`INSERT INTO ${records}(owner,kind,id,device,metric,date,started,updated,imported,payload${android ? ',hc_resolution' : ''})
        VALUES (?,?,?,?,?,?,?,?,?,?${android ? ',?' : ''})
        ON CONFLICT(owner,kind,id) DO UPDATE SET metric=excluded.metric,date=excluded.date,started=excluded.started,
        updated=excluded.updated,imported=excluded.imported,payload=excluded.payload${android ? ',hc_resolution=excluded.hc_resolution' : ''}`);
      for (let row of batch.rows) {
        const id = hash(row.id);
        const counts = row.kind === 'workout' ? reconciliation.workouts : reconciliation.metrics;
        if (!android && FREQUENT.has(row.type) && row.start < now - SAMPLE_RETENTION) {
          countDiscard(counts, 'outside_retention');
          continue;
        }
        const kind = storageKind(row.kind);
        const existing = lookup.get(owner, kind, id);
        if (!existing && available <= 0) {
          countDiscard(counts, 'quota_exceeded');
          continue;
        }
        if (existing && ((!android && existing.updated > batch.updated) || existing.payload === null)) {
          countDiscard(counts, existing.payload === null ? 'record_deleted' : 'stale_record');
          duplicates++;
          continue;
        }
        const previous = existing && decode(owner, existing);
        if (android && previous && (previous.sourceBundle !== row.sourceBundle ||
          previous.type !== row.type || previous.modified > row.modified ||
          (previous.modified === row.modified && (previous.modifiedNanos ?? 0) > (row.modifiedNanos ?? 0)))) {
          countDiscard(counts, 'record_identity_conflict_or_stale');
          continue;
        }
        if (android && row.part) {
          if (previous?.resolution === 'summary' && seriesRevision(previous) === seriesRevision(row)) {
            counts.duplicates++;
            duplicates++;
            continue;
          }
          const outcome = series.put(owner, id, row, now);
          if (outcome.reason) {
            countDiscard(counts, outcome.reason);
            continue;
          }
          if (outcome.duplicate) {
            counts.duplicates++;
            duplicates++;
            continue;
          }
          partsAccepted++;
          if (!outcome.record) {
            counts.accepted++;
            continue;
          }
          row = outcome.record;
        } else if (android && row.samples) {
          if (previous?.resolution && seriesRevision(previous) === seriesRevision(row)) {
            countDiscard(counts, 'series_revision_conflict');
            continue;
          }
          series.purgeFor(owner, id);
          if (row.end + ANDROID_RAW_RETENTION <= now) row = summarizeInline(row);
        }
        usable.add(kind + id);
        if (previous && JSON.stringify(previous) === JSON.stringify(row)) {
          if (batch.updated > existing.updated) {
            run(`UPDATE ${records} SET updated=? WHERE owner=? AND kind=? AND id=?`, batch.updated, owner, kind, id);
          }
          counts.duplicates++;
          duplicates++;
          continue;
        }
        store.run(owner, kind, id, existing?.device ?? batch.device, row.type ?? row.activity, row.d, row.start,
          batch.updated, now, encrypt(owner, kind, id, row), ...(android ? [row.resolution ?? null] : []));
        if (!existing) available--;
        counts.accepted++;
        received++;
      }
      for (const row of batch.deletions) {
        const id = hash(row.id);
        const kind = storageKind(row.kind);
        const current = lookup.get(owner, kind, id);
        const counts = reconciliation.deletions;
        if (android) {
          const required = row.kind === 'workout' ? 'workouts' : healthConnectMetrics[current?.metric || row.type]?.scope;
          if (!required || !scopes.includes(required)) {
            countDiscard(counts, 'scope_disabled');
            continue;
          }
          if (!current && available <= 0) {
            countDiscard(counts, 'quota_exceeded');
            continue;
          }
        }
        if (current && (current.device !== batch.device || current.updated > batch.updated)) {
          countDiscard(counts, current.device !== batch.device ? 'different_device' : 'stale_record');
          continue;
        }
        if (current?.payload === null) counts.duplicates++;
        else counts.accepted++;
        usable.delete(kind + id);
        if (current?.payload) deleted++;
        if (!android && row.kind === 'workout') {
          run('DELETE FROM workout_links WHERE owner=? AND id=?', owner, id);
          run('DELETE FROM completed_workout_links WHERE owner=? AND id=?', owner, id);
        }
        if (row.kind === 'workout') cleanSmart(owner, id);
        if (android && row.kind === 'metric') series.purgeFor(owner, id);
        store.run(owner, kind, id, batch.device, android ? current?.metric || row.type || '' : '', '',
          android ? now : 0, batch.updated, now, null, ...(android ? [null] : []));
        if (!current) available--;
      }
      run(`DELETE FROM ${batches} WHERE owner=? AND at<?`, owner, now - RECEIPT_RETENTION);
      if (!android) run(`DELETE FROM records WHERE owner=? AND ${EXPIRED_RECORD}`, owner, ...expiryArgs(now));
      run(`INSERT INTO ${batches} VALUES (?,?,?,?,?,?)`, owner, batch.device, batch.exportId, now, received, duplicates);
      run(`INSERT INTO ${receipts} VALUES (?,?,?,?)`, owner, batch.device, batch.exportId, JSON.stringify(android ? { fingerprint, reconciliation, partsAccepted } : reconciliation));
      if (android) {
        run('UPDATE health_connect_connections SET last_sync=?,verified_at=COALESCE(?,verified_at) WHERE owner=?',
          now, usable.size ? now : null, owner);
        return { ok: true, received, duplicates, deleted, reconciliation, ...(partsAccepted ? { partsAccepted } : {}) };
      }
      const lastData = get("SELECT MAX(started) AS at FROM records WHERE owner=? AND kind IN ('metric','workout') AND payload IS NOT NULL", owner).at;
      run('UPDATE connections SET last_sync=COALESCE(?,last_sync),last_data=?,verified_at=COALESCE(?,verified_at) WHERE owner=?',
        usable.size || deleted ? now : null, lastData, usable.size ? now : null, owner);
      return { ok: true, received, duplicates, deleted };
    });
  }

  function pruneExpired(now = Date.now()) {
    if (!authorized || (!db && !fs.existsSync(file))) return;
    transaction(() => {
      run('DELETE FROM batches WHERE at<?', now - RECEIPT_RETENTION);
      run('DELETE FROM health_connect_batches WHERE at<?', now - RECEIPT_RETENTION);
      const removed = run(`DELETE FROM records WHERE ${EXPIRED_RECORD}`, ...expiryArgs(now));
      // Compact Phase A inline series once. Newly fragmented series already have their statistics.
      const oldInline = all(`SELECT * FROM health_connect_records WHERE kind='hc_metric' AND hc_resolution IS NULL
        AND payload IS NOT NULL AND started<? AND metric IN (${ANDROID_SERIES_TYPES.map(() => '?').join(',')}) LIMIT 500`,
      now - ANDROID_RAW_RETENTION, ...ANDROID_SERIES_TYPES);
      for (const row of oldInline) {
        const value = decode(row.owner, row);
        if (value.end + ANDROID_RAW_RETENTION > now || !value.samples) continue;
        run("UPDATE health_connect_records SET payload=?,hc_resolution='summary' WHERE owner=? AND kind=? AND id=?",
          encrypt(row.owner, row.kind, row.id, summarizeInline(value)), row.owner, row.kind, row.id);
      }
      series.prune(now);
      if (get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='occurrence_activity_links'")) {
        run(`DELETE FROM occurrence_activity_links AS link WHERE NOT EXISTS (
          SELECT 1 FROM records WHERE owner=link.owner AND id=link.activity AND kind='workout' AND payload IS NOT NULL
        ) AND NOT EXISTS (
          SELECT 1 FROM health_connect_records WHERE owner=link.owner AND id=link.activity AND kind='hc_workout' AND payload IS NOT NULL
        )`);
      }
      run('DELETE FROM health_connect_records WHERE kind IN (' + androidKinds + ') AND started<?', now - ANDROID_HISTORY_RETENTION);
      if (removed.changes) {
        run(`UPDATE connections SET last_data=(
          SELECT MAX(started) FROM records WHERE owner=connections.owner AND kind IN ('metric','workout') AND payload IS NOT NULL
        ) WHERE last_data<?`, now - SAMPLE_RETENTION);
      }
    });
  }

  function removeUser(owner, appleOnly = false) {
    if (!db && !fs.existsSync(file)) return;
    transaction(() => {
      for (const table of ['connections', 'workout_links', 'completed_workout_links']) run('DELETE FROM ' + table + ' WHERE owner=?', owner);
      if (get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='occurrence_activity_links'")) {
        if (appleOnly) run("DELETE FROM occurrence_activity_links WHERE owner=? AND activity IN (SELECT id FROM records WHERE owner=? AND kind='workout')", owner, owner);
        else cleanSmart(owner);
      }
      if (!appleOnly) {
        series.removeOwner(owner);
        run('DELETE FROM health_connect_records WHERE owner=?', owner);
        run('DELETE FROM health_connect_batches WHERE owner=?', owner);
        run('DELETE FROM health_connect_connections WHERE owner=?', owner);
      }
      run("DELETE FROM records WHERE owner=? " + (appleOnly ? "AND kind IN ('metric','workout')" : ''), owner);
      run("DELETE FROM batches WHERE owner=? " + (appleOnly ? "AND device NOT LIKE 'hc:%'" : ''), owner);
    });
  }
  const session = handler => async (req, res) => {
    if (!authorized) return json(res, 404, { error: 'healthsync-disabled' });
    res.setHeader('Cache-Control', 'no-store');
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'unauthorized' });
    return handler(req, res, user);
  };

  function readinessSamples(owner, { zone, now, from, through }) {
    if (!authorized) return [];
    const user = findUser(owner);
    if (!user || user.disabled) return [];
    const link = connection(owner);
    if (!link?.hash || link.version !== sessionVersion(user) ||
      !JSON.parse(link.consent).scopes.includes('recovery')) return [];
    const rows = all(`SELECT * FROM records WHERE owner=? AND kind='metric' AND metric IN (${RECOVERY})
      AND date BETWEEN ? AND ? AND payload IS NOT NULL ORDER BY date DESC,started DESC,id LIMIT ?`,
    owner, shiftDate(from, -2), shiftDate(through, 2), SAMPLE_LIMIT + 1);
    if (rows.length > SAMPLE_LIMIT) return [];
    return appleHealthCandidates(rows.map(row => ({
      ...decode(owner, row), device: row.device, ingestedAt: row.imported,
    })), { athleteId: owner, zone, now });
  }

  return {
    enabled: authorized, smartMerge: smartAllowed, reconcileSmart, removeUser, pruneExpired, readinessSamples,
    routes: {
      ['POST ' + ANDROID_ROOT + '/connect']: session(async (req, res, user) => {
        if (!androidEnabled) return json(res, 404, { error: 'health-connect-disabled' });
        const body = await readBody(req, 4096);
        if (readSession(req) !== user) return json(res, 401, { error: 'unauthorized' });
        if (body?.consent !== true || typeof body.deviceId !== 'string' || !UUID.test(body.deviceId) ||
            !Array.isArray(body.scopes) || !body.scopes.length || body.scopes.length > ANDROID_SCOPES.length ||
            !body.scopes.every(scope => ANDROID_SCOPES.includes(scope))) return json(res, 400, { error: 'consent-required' });
        const token = 'vhc1_' + randomBytes(32).toString('base64url');
        const consent = JSON.stringify({ version: 1, at: Date.now(), scopes: [...new Set(body.scopes)] });
        transaction(() => {
          series.removePending(user.id);
          run(`INSERT INTO health_connect_connections(owner,device,hash,version,consent) VALUES (?,?,?,?,?)
            ON CONFLICT(owner) DO UPDATE SET device=excluded.device,hash=excluded.hash,version=excluded.version,
            consent=excluded.consent,verified_at=NULL,last_sync=NULL`,
            user.id, body.deviceId.toLowerCase(), hash(token), sessionVersion(user), consent);
          if (!body.scopes.includes('workouts')) cleanSmartProvider(user.id, true);
        });
        return json(res, 201, { token: user.id + '.' + token, url: origin });
      }),
      ['POST ' + ANDROID_ROOT + '/disconnect']: session((_req, res, user) => {
        transaction(() => {
          series.removePending(user.id);
          run('UPDATE health_connect_connections SET hash=NULL WHERE owner=?', user.id);
          cleanSmartProvider(user.id, true);
        });
        return json(res, 200, { ok: true });
      }),
      ['DELETE ' + ANDROID_ROOT]: session((_req, res, user) => {
        transaction(() => {
          series.removeOwner(user.id);
          cleanSmartProvider(user.id, true);
          run('DELETE FROM health_connect_connections WHERE owner=?', user.id);
          run('DELETE FROM health_connect_records WHERE owner=? AND kind IN (' + androidKinds + ')', user.id);
          run('DELETE FROM health_connect_batches WHERE owner=? AND device LIKE ?', user.id, ANDROID_DEVICE_PREFIX + '%');
        });
        return json(res, 200, { ok: true });
      }),
      ['GET ' + ANDROID_ROOT + '/series']: session((req, res, user) => {
        const params = new URL(req.url, origin).searchParams;
        const id = params.get('id');
        const revision = params.get('revision');
        const partString = params.get('part') ?? '0';
        if (!/^healthconnect:[0-9a-f-]{36}:[0-9a-f-]{36}$/.test(id ?? '') ||
            !/^\d{1,16}\.\d{6}$/.test(revision ?? '') || !/^\d{1,4}$/.test(partString)) {
          return json(res, 400, { error: 'invalid-series-page' });
        }
        const digest = hash(id);
        const stored = get("SELECT * FROM health_connect_records WHERE owner=? AND kind='hc_metric' AND id=? AND payload IS NOT NULL", user.id, digest);
        if (!stored) return json(res, 404, { error: 'series-missing' });
        const record = decode(user.id, stored);
        if (seriesRevision(record) !== revision) return json(res, 409, { error: 'series-revised' });
        const part = Number(partString);
        const now = Date.now();
        if (part >= (record.seriesParts ?? 0) || record.end + ANDROID_RAW_RETENTION <= now) {
          return json(res, 404, { error: 'series-page-unavailable' });
        }
        const samples = series.getPart(user.id, digest, revision, part, now);
        if (!samples) return json(res, 404, { error: 'series-page-unavailable' });
        return json(res, 200, { samples, nextPart: part + 1 < record.seriesParts ? part + 1 : null });
      }),
      ['GET ' + ANDROID_ROOT]: session((req, res, user) => {
        const link = androidConnection(user.id);
        const params = new URL(req.url, origin).searchParams;
        const kind = params.get('kind');
        if (kind !== null && !['metric', 'workout'].includes(kind)) return json(res, 400, { error: 'invalid-kind' });
        const type = params.get('type');
        if (type !== null && (kind !== 'metric' || !Object.hasOwn(healthConnectMetrics, type))) {
          return json(res, 400, { error: 'unknown-metric' });
        }
        const page = Math.min(999, Math.max(1, Math.trunc(Number(params.get('page'))) || 1));
        const items = kind ? all(`SELECT * FROM health_connect_records WHERE owner=? AND kind=? AND payload IS NOT NULL
          ${type ? 'AND metric=?' : ''} ORDER BY started DESC,id LIMIT 51 OFFSET ?`,
          user.id, 'hc_' + kind, ...(type ? [type] : []), (page - 1) * 50) : [];
        const metrics = all(`SELECT metric AS type,COUNT(*) AS count,MAX(started) AS latest FROM health_connect_records
          WHERE owner=? AND kind='hc_metric' AND payload IS NOT NULL GROUP BY metric ORDER BY metric`, user.id);
        return json(res, 200, {
          enabled: androidEnabled, connected: androidEnabled && !!link?.hash && link.version === sessionVersion(user),
          scopes: link ? JSON.parse(link.consent).scopes : [], lastSync: link?.last_sync ?? null,
          verifiedAt: link?.verified_at ?? null, metrics, more: items.length > 50,
          next: items.length > 50 ? items[49].started + '.' + items[49].id : null,
          records: items.slice(0, 50).map(row => {
            let record = decode(user.id, row);
            if (record.end + ANDROID_RAW_RETENTION <= Date.now()) {
              if (record.samples) record = summarizeInline(record);
              if (record.resolution === 'paged') record.resolution = 'summary';
            }
            return { ...record, revision: seriesRevision(record), integrationProvider: 'health_connect',
              platform: 'android', receivedAt: row.imported };
          }),
        });
      }),
      [ANDROID_UPLOAD]: async (req, res) => {
        if (!androidEnabled) return json(res, 404, { error: 'health-connect-disabled' });
        res.setHeader('Cache-Control', 'no-store');
        const addressWait = ipBudget.take(limitAddress(req));
        if (addressWait) return json(res, 429, { error: 'rate-limited' }, { 'Retry-After': String(addressWait) });
        const auth = authenticateAndroid(req);
        if (!auth) return json(res, 401, { error: 'unauthorized' });
        const wait = ownerBudget.take(auth.user.id);
        if (wait) return json(res, 429, { error: 'rate-limited' }, { 'Retry-After': String(wait) });
        const body = await readBody(req, 256 * 1024);
        const current = authenticateAndroid(req);
        if (!current || current.link.hash !== auth.link.hash) return json(res, 401, { error: 'unauthorized' });
        const { scopes } = JSON.parse(current.link.consent);
        const batch = normalizeHealthConnectBatch(body, scopes, current.link.device);
        if (!batch) return json(res, 422, { error: 'invalid-batch' });
        const result = ingest(current.user.id, batch, scopes);
        if (result?.ok) reconcileSmart(current.user.id, undefined, batch);
        if (!result) return json(res, 429, { error: 'receipt-quota-exceeded' });
        if (result.conflict) return json(res, 409, { error: 'export-id-conflict' });
        return json(res, 200, result);
      },
      ['GET ' + ROOT]: session((req, res, user) => {
        const p = new URL(req.url, origin).searchParams;
        const link = connection(user.id);
        const connected = !!link?.hash && link.version === sessionVersion(user);
        if (p.get('setup') === '1') return json(res, 200, { connected });
        const days = [7, 14, 30, 90].includes(Number(p.get('days'))) ? Number(p.get('days')) : 30;
        const date = p.get('through');
        const through = isoDay(date) ? date : new Date().toISOString().slice(0, 10);
        const since = new Date(Date.parse(through) - (days - 1) * DAY).toISOString().slice(0, 10);
        const page = Math.min(999, Math.max(1, Math.trunc(Number(p.get('page'))) || 1));
        const tally = all('SELECT kind, metric, COUNT(*) AS n FROM records WHERE owner=? AND kind IN (\'metric\',\'workout\') AND payload IS NOT NULL GROUP BY kind,metric', user.id);
        const status = {
          connected, disconnected: !!link && !connected,
          scopes: link ? JSON.parse(link.consent).scopes : [],
          lastSync: link?.last_sync ?? null, lastData: link?.last_data ?? null, verifiedAt: link?.verified_at ?? null,
          workoutCount: tally.filter(row => row.kind === 'workout').reduce((sum, row) => sum + row.n, 0),
          metrics: tally.filter(row => row.kind === 'metric').map(row => row.metric),
        };
        if (p.get('status') === '1') return json(res, 200, status);
        const workouts = all(`SELECT * FROM records WHERE owner=? AND kind='workout' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 51 OFFSET ?`, user.id, 50 * (page - 1));
        const boundary = new Date(Date.parse(through) - Math.max(days, 30) * DAY).toISOString().slice(0, 10);
        const recovery = all(`SELECT * FROM records WHERE owner=? AND kind='metric' AND metric IN (${RECOVERY})
          AND date BETWEEN ? AND ? AND payload IS NOT NULL ORDER BY date DESC LIMIT ?`, user.id, boundary, through, SAMPLE_LIMIT + 1);
        const observed = recovery.slice(0, SAMPLE_LIMIT).map(row => decode(user.id, row));
        const recent = workouts.slice(0, 50).map(row => ({ ...present(user.id, row),
          routineId: get('SELECT routine FROM workout_links WHERE owner=? AND id=?', user.id, row.id)?.routine }));
        const sources = [...new Set(observed.concat(recent).map(row => row.sourceName).filter(Boolean))].slice(0, 20);
        const daily = dailyRecovery(observed);
        return json(res, 200, {
          ...status,
          daily: daily.filter(row => row.d >= since),
          baseline: recoveryBaseline(recovery.length > SAMPLE_LIMIT ? [] : daily, through), sources,
          workoutMore: workouts.length > 50, truncated: recovery.length > SAMPLE_LIMIT,
          workouts: recent,
        });
      }),
      ['GET ' + ROOT + '/recovery']: session((req, res, user) => {
        const params = new URL(req.url, origin).searchParams;
        const from = params.get('from'), through = params.get('through');
        if (!isoDay(from) || !isoDay(through) || from > through) return json(res, 400, { error: 'invalid-range' });
        const offset = (day, n) => new Date(Math.min(Date.parse('9999-12-31'), Math.max(Date.parse('0001-01-01'),
          Date.parse(day) + n * DAY))).toISOString().slice(0, 10);
        // A sleep episode may include samples dated on either side of the report boundary.
        const rows = all(`SELECT * FROM records WHERE owner=? AND kind='metric' AND metric IN (${RECOVERY},'respiratory_rate')
          AND date BETWEEN ? AND ? AND payload IS NOT NULL ORDER BY date DESC,started DESC,id LIMIT ?`,
        user.id, offset(from, -2), offset(through, 2), SAMPLE_LIMIT + 1);
        const truncated = rows.length > SAMPLE_LIMIT;
        const daily = dailyRecovery(rows.slice(0, SAMPLE_LIMIT).map(row => decode(user.id, row)));
        // The oldest date and adjacent sleep may be incomplete after hitting the sample cap.
        const cutoff = truncated ? offset(rows[SAMPLE_LIMIT - 1].date, 2) : null;
        return json(res, 200, {
          daily: daily.filter(row => row.d >= from && row.d <= through && (!cutoff || row.d > cutoff)),
          truncated,
        });
      }),
      ['GET ' + ROOT + '/batches']: session((req, res, user) => {
        const params = new URL(req.url, origin).searchParams;
        const from = params.get('from') ?? '0';
        const through = params.get('through') ?? String(Date.now());
        const page = params.get('page') ?? '1';
        const exportId = params.get('exportId');
        if (![from, through, page].every(value => /^\d{1,16}$/.test(value) && Number.isSafeInteger(Number(value))) ||
            Number(from) > Number(through) || Number(page) < 1 ||
            Number(page) > Math.floor(Number.MAX_SAFE_INTEGER / RECEIPT_PAGE_SIZE) ||
            (exportId !== null && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(exportId))) {
          return json(res, 400, { error: 'invalid-batch-query' });
        }
        const rows = all(`SELECT b.id, b.at, b.accepted, b.duplicates, r.counts
          FROM batches b LEFT JOIN batch_reconciliation r USING (owner,device,id)
          WHERE b.owner=? AND b.device NOT LIKE 'hc:%' AND b.at BETWEEN ? AND ? ${exportId ? 'AND b.id=?' : ''}
          ORDER BY b.at DESC,b.id DESC,b.device DESC LIMIT ? OFFSET ?`,
          user.id, Math.max(Number(from), Date.now() - RECEIPT_RETENTION), Number(through),
          ...(exportId ? [exportId.toLowerCase()] : []), RECEIPT_PAGE_SIZE + 1, (Number(page) - 1) * RECEIPT_PAGE_SIZE);
        return json(res, 200, {
          through: Number(through), more: rows.length > RECEIPT_PAGE_SIZE,
          batches: rows.slice(0, RECEIPT_PAGE_SIZE).map(row => ({
            exportId: row.id, receivedAt: row.at, received: row.accepted, duplicates: row.duplicates,
            reconciliation: row.counts ? JSON.parse(row.counts) : null,
          })),
        });
      }),
      ['GET ' + ROOT + '/smart-merge']: session((req, res, user) => {
        if (!smartAllowed(user.id)) return json(res, 404, { error: 'smart-merge-disabled' });
        const params = new URL(req.url, origin).searchParams;
        const from = params.get('from'), through = params.get('through');
        if (!isoDay(from) || !isoDay(through) || from > through || Date.parse(through) - Date.parse(from) > 35 * DAY) {
          return json(res, 400, { error: 'invalid-range' });
        }
        const rows = smart.reconcile(user.id, readState(user.id), Date.parse(from) - DAY, Date.parse(through) + 2 * DAY,
          { write: false });
        if (!rows) return json(res, 422, { error: 'smart-merge-range-too-dense' });
        const counts = {};
        for (const row of rows) {
          const key = row.smartMerge.status === 'linked' ? row.smartMerge.method : row.smartMerge.status;
          counts[key] = (counts[key] || 0) + 1;
        }
        const workouts = rows.map(row => {
          const { id, kind, date, d, start, end, sport, activity, subtype, title, seconds, elapsedSeconds,
            meters, kcal, avgHr, maxHr, pace, elapsedPaceSecondsPerKm, sourceBundle, sourceName,
            provider, integrationProvider, platform, receivedAt, completedWorkoutId, smartMerge, copies } = row;
          return { id, kind, date, d, start, end, sport, activity, subtype, title, seconds, elapsedSeconds,
            meters, kcal, avgHr, maxHr, pace, elapsedPaceSecondsPerKm, sourceBundle, sourceName,
            provider, integrationProvider, platform, receivedAt, completedWorkoutId, smartMerge,
            canonicalCopies: copies.map(copy => copy.id) };
        });
        return json(res, 200, { counts, workouts });
      }),
      ['POST ' + ROOT + '/smart-merge']: session(async (req, res, user) => {
        if (!smartAllowed(user.id)) return json(res, 404, { error: 'smart-merge-disabled' });
        const change = await readBody(req, 4096);
        if (readSession(req) !== user) return json(res, 401, { error: 'unauthorized' });
        if (!change || typeof change.id !== 'string' || change.id.length > 100 ||
            !['confirm','reject','unlink'].includes(change.action) ||
            (change.action !== 'unlink' && (!/^oc_[\w-]{32}$/.test(change.occurrenceId) || !/^or_[\w-]{32}$/.test(change.revisionId)))) {
          return json(res, 400, { error: 'invalid-smart-merge-decision' });
        }
        const android = change.id.startsWith('healthconnect:');
        if ((android && !androidEnabled) || !workoutConsent(user.id, android)) return json(res, 403, { error: 'workout-consent-required' });
        const digest = hash(change.id);
        const row = android
          ? get("SELECT * FROM health_connect_records WHERE owner=? AND id=? AND kind='hc_workout' AND payload IS NOT NULL", user.id, digest)
          : get("SELECT r.*,c.workout FROM records r LEFT JOIN completed_workout_links c ON c.owner=r.owner AND c.id=r.id WHERE r.owner=? AND r.id=? AND r.kind='workout' AND payload IS NOT NULL", user.id, digest);
        if (!row) return json(res, 404, { error: 'workout-missing' });
        const status = smart.decide(user.id, readState(user.id), smartRecord(user.id, row), change);
        return json(res, status, status === 200 ? { ok: true } : { error: status === 409 ? 'occurrence-occupied' : 'occurrence-missing' });
      }),
      ['GET ' + ROOT + '/workouts']: session((req, res, user) => {
        const params = new URL(req.url, origin).searchParams;
        const from = params.get('from') ?? '0001-01-01';
        const through = params.get('through') ?? '9999-12-31';
        if (!isoDay(from) || !isoDay(through) || from > through) return json(res, 400, { error: 'invalid-range' });
        const after = params.get('after');
        const cursor = after && /^([\d-]{10})\.([0-9a-f]{64})$/.exec(after);
        if (after && (!cursor || !isoDay(cursor[1]))) return json(res, 400, { error: 'invalid-cursor' });
        const rows = all(`SELECT r.*, p.routine, c.workout FROM records r
          LEFT JOIN workout_links p ON p.owner=r.owner AND p.id=r.id
          LEFT JOIN completed_workout_links c ON c.owner=r.owner AND c.id=r.id
          WHERE r.owner=? AND r.kind='workout' AND r.payload IS NOT NULL AND r.date BETWEEN ? AND ?
          AND (r.date,r.id) < (?,?) ORDER BY r.date DESC,r.id DESC LIMIT 251`,
          user.id, from, through, cursor?.[1] ?? through, cursor?.[2] ?? 'g');
        const last = rows[249];
        return json(res, 200, {
          workouts: rows.slice(0, 250).map(row => ({ ...present(user.id, row),
            routineId: row.routine ?? undefined, completedWorkoutId: row.workout ?? undefined })),
          next: rows.length > 250 ? last.date + '.' + last.id : null,
        });
      }),
      ['POST ' + ROOT + '/completed-workout-link']: session(async (req, res, user) => {
        const { id, workoutId } = await readBody(req, 4096);
        if (readSession(req) !== user) return json(res, 401, { error: 'unauthorized' });
        if (typeof id !== 'string' || id.length > 100 || typeof workoutId !== 'string' || workoutId.length > 200) {
          return json(res, 400, { error: 'invalid-workout' });
        }
        const digest = hash(id);
        const row = get("SELECT * FROM records WHERE owner=? AND kind='workout' AND id=? AND payload IS NOT NULL", user.id, digest);
        if (!row || decode(user.id, row).sport !== 'strength' || !readState(user.id)?.workouts?.some(item => item.id === workoutId)) {
          return json(res, 404, { error: 'workout-missing' });
        }
        const existing = get('SELECT id FROM completed_workout_links WHERE owner=? AND workout=?', user.id, workoutId);
        if (existing && existing.id !== digest) return json(res, 409, { error: 'workout-already-linked' });
        run('INSERT INTO completed_workout_links VALUES (?,?,?) ON CONFLICT(owner,id) DO UPDATE SET workout=excluded.workout',
          user.id, digest, workoutId);
        if (smartAllowed(user.id)) reconcileSmart(user.id, undefined, { rows: [decode(user.id, row)] });
        return json(res, 200, { ok: true });
      }),
      ['GET ' + ROOT + '/samples']: session((req, res, user) => {
        const query = new URL(req.url, origin).searchParams;
        const type = query.get('type');
        if (!Object.hasOwn(metricSpecs, type)) return json(res, 400, { error: 'unknown-metric' });
        const page = Math.min(999, Math.max(1, Math.trunc(Number(query.get('page'))) || 1));
        const items = all(`SELECT * FROM records WHERE owner=? AND metric=? AND kind='metric' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 101 OFFSET ?`, user.id, type, (page - 1) * 100);
        return json(res, 200, { more: items.length > 100, samples: items.slice(0, 100).map(item => present(user.id, item)) });
      }),
      ['POST ' + ROOT + '/workout-link']: session(async (req, res, user) => {
        const { id, routineId } = await readBody(req, 4096);
        if (readSession(req) !== user) return json(res, 401, { error: 'unauthorized' });
        if (typeof id !== 'string' || id.length > 100) return json(res, 400, { error: 'invalid-workout' });
        const digest = hash(id);
        if (!get("SELECT 1 FROM records WHERE owner=? AND kind='workout' AND id=? AND payload IS NOT NULL", user.id, digest)) {
          return json(res, 404, { error: 'workout-missing' });
        }
        if (routineId === null) run('DELETE FROM workout_links WHERE owner=? AND id=?', user.id, digest);
        else {
          const state = readState(user.id);
          if (typeof routineId !== 'string' || !state?.routines?.some(item => item.id === routineId)) {
            return json(res, 400, { error: 'routine-missing' });
          }
          run('INSERT INTO workout_links VALUES (?,?,?) ON CONFLICT(owner,id) DO UPDATE SET routine=excluded.routine', user.id, digest, routineId);
        }
        return json(res, 200, { ok: true });
      }),
      ['POST ' + ROOT + '/connect']: session(async (req, res, user) => {
        const body = await readBody(req, 4096);
        if (readSession(req) !== user) return json(res, 401, { error: 'unauthorized' });
        if (body.consent !== true || !Array.isArray(body.scopes) || !body.scopes.length ||
            body.scopes.length > SCOPES.length || !body.scopes.every(scope => SCOPES.includes(scope))) {
          return json(res, 400, { error: 'consent-required' });
        }
        const token = 'vhs2_' + randomBytes(32).toString('base64url');
        const consent = JSON.stringify({ version: 1, at: Date.now(), scopes: [...new Set(body.scopes)] });
        transaction(() => {
          run(`INSERT INTO connections(owner,hash,version,consent) VALUES (?,?,?,?)
            ON CONFLICT(owner) DO UPDATE SET hash=excluded.hash,version=excluded.version,consent=excluded.consent,verified_at=NULL`,
          user.id, hash(token), sessionVersion(user), consent);
          if (!body.scopes.includes('workouts')) cleanSmartProvider(user.id, false);
        });
        return json(res, 201, { token: user.id + '.' + token, url: origin });
      }),
      ['POST ' + ROOT + '/disconnect']: session((_req, res, user) => {
        transaction(() => {
          run('UPDATE connections SET hash=NULL WHERE owner=?', user.id);
          cleanSmartProvider(user.id, false);
        });
        return json(res, 200, { ok: true });
      }),
      ['DELETE ' + ROOT]: session((_req, res, user) => {
        removeUser(user.id, true);
        return json(res, 200, { ok: true });
      }),
      [UPLOAD]: async (req, res) => {
        if (!authorized) return json(res, 404, { error: 'healthsync-disabled' });
        res.setHeader('Cache-Control', 'no-store');
        const addressWait = ipBudget.take(limitAddress(req));
        if (addressWait) return json(res, 429, { error: 'rate-limited' }, { 'Retry-After': String(addressWait) });
        const auth = authenticate(req.headers.authorization);
        if (!auth) return json(res, 401, { error: 'unauthorized' });
        const wait = ownerBudget.take(auth.user.id);
        if (wait) return json(res, 429, { error: 'rate-limited' }, { 'Retry-After': String(wait) });
        const body = await readBody(req, 256 * 1024);
        const current = authenticate(req.headers.authorization);
        if (!current || current.link.hash !== auth.link.hash) return json(res, 401, { error: 'unauthorized' });
        const batch = normalizeBatch(body, JSON.parse(current.link.consent).scopes);
        if (!batch || String(req.headers['x-device-id'] || '').toLowerCase() !== batch.device) {
          return json(res, 422, { error: 'invalid-batch' });
        }
        const result = ingest(current.user.id, batch);
        if (result?.ok) reconcileSmart(current.user.id, undefined, batch);
        return json(res, 200, result);
      },
    },
  };
}
