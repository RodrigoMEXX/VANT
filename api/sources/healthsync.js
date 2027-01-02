import { normalizeAndroidUpload } from './android-healthconnect-model.js';
import { appleHealthCandidates } from '../readiness/apple-health.js';
import { shiftDate } from '../readiness/calendar.js';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { seal, open } from '../integrations/crypto.js';
import { createWindow } from '../rate-limit.js';
import { createActuallyPilot, normalizeActuallyWorkouts } from './actually-pilot.js';
import { countDiscard, dailyRecovery, metricSpecs, normalizeBatch, recoveryBaseline, SCOPES } from './healthsync-model.js';

const require = createRequire(import.meta.url);
const DAY = 86400e3;
const RECOVERY = "'hrv_sdnn','hrv_rmssd','resting_heart_rate','sleep_analysis'";
const SAMPLE_LIMIT = 6000;
const RECEIPT_RETENTION = 45 * DAY;
const SAMPLE_RETENTION = 90 * DAY;
const TOMBSTONE_RETENTION = 180 * DAY;
const RECEIPT_PAGE_SIZE = 100;
const FREQUENT = new Set(['heart_rate', 'running_power', 'running_speed', 'cycling_power', 'cycling_cadence']);
const EXPIRED_RECORD = `((payload IS NULL AND imported<?) OR
  (metric IN (${[...FREQUENT].map(() => '?').join(',')}) AND started<?))`;
const expiryArgs = now => [now - TOMBSTONE_RETENTION, ...FREQUENT, now - SAMPLE_RETENTION];
const UPLOAD = 'POST /api/apple-health/sync';
const ROOT = '/api/healthsync';
const ACTUALLY_ROOT = ROOT + '/actually';
const ANDROID_ROOT = ROOT + '/android';
export const ACTUALLY_UPLOAD = 'POST ' + ACTUALLY_ROOT + '/upload';
const validZone = zone => {
  if (typeof zone !== 'string' || zone.length > 64) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
};
const hash = value => createHash('sha256').update(value).digest('hex');
const isoDay = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

export function createHealthSync({ dataDir, key, origin, requested, actuallyRequested = false, actuallySleepRequested = false, androidRequested = false, androidAllowed = () => true, json, readBody, readSession, sessionVersion, findUser, limitAddress, readState, onRecoveryErase = () => {} }) {
  const keyAvailable = /^[a-f0-9]{64}$/i.test(key || '');
  const authorized = requested && /^https:\/\//i.test(origin) && keyAvailable;
  if (requested && !authorized) console.warn('HealthSync disabled: requires HTTPS origin and a 32-byte storage key.');
  const actuallyPilot = createActuallyPilot({ enabled: authorized, origin, json, readBody, readSession, sessionVersion, findUser, limitAddress });
  const storageKey = keyAvailable ? Buffer.from(key, 'hex') : null;
  const actuallyEnabled = authorized && actuallyRequested;
  const actuallySleepEnabled = actuallyEnabled && actuallySleepRequested;
  const androidEnabled = authorized && androidRequested;
  // Only the authenticated owner can re-derive the active key. Store a random
  // nonce and a digest, never a plaintext authorization header. Rotation
  // changes the nonce; the independent context binds the key to this account.
  const actuallyToken = (owner, link) => 'vact2_' + createHmac('sha256', storageKey)
    .update(JSON.stringify(['vant-actually-upload-v2', owner, link.device, link.version, link.nonce])).digest('base64url');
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
        CREATE TABLE IF NOT EXISTS actually_connections (
          owner TEXT PRIMARY KEY, hash TEXT, nonce TEXT, device TEXT NOT NULL,
          version INTEGER NOT NULL, consent TEXT NOT NULL, last_sync INTEGER,
          last_data INTEGER, verified_at INTEGER, test_verified_at INTEGER, sleep_verified_at INTEGER, last_sleep_data INTEGER
        );
        CREATE TABLE IF NOT EXISTS android_connections (
          owner TEXT PRIMARY KEY, device TEXT NOT NULL, grant TEXT, version INTEGER NOT NULL,
          consent TEXT NOT NULL, last_sync INTEGER, last_data INTEGER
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
      const actualColumns = candidate.prepare('PRAGMA table_info(actually_connections)').all().map(column => column.name);
      if (!actualColumns.includes('sleep_verified_at')) candidate.exec('ALTER TABLE actually_connections ADD COLUMN sleep_verified_at INTEGER');
      if (!actualColumns.includes('last_sleep_data')) candidate.exec('ALTER TABLE actually_connections ADD COLUMN last_sleep_data INTEGER');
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
  const androidConnection = id => get('SELECT * FROM android_connections WHERE owner=?',id);
  const androidDevice = id => androidConnection(id)?.device ?? '';
  const androidActive = (user,link) => !!(androidEnabled && user && androidAllowed(user) && !user.disabled && link?.grant && link.owner===user.id && link.version===sessionVersion(user));
  const androidStatus = (user,link) => ({connected:androidActive(findUser(user.id),link),grant:androidActive(findUser(user.id),link)?link.grant:null,
    consent:androidActive(findUser(user.id),link)?JSON.parse(link.consent):null,lastSync:link?.last_sync??null,lastData:link?.last_data??null});
  const actuallyConnection = id => get('SELECT * FROM actually_connections WHERE owner=?', id);
  const actuallyActive = (user, link) => {
    if (!actuallyEnabled || !user || user.disabled || link?.owner !== user.id ||
        typeof link.hash !== 'string' || !/^[a-f0-9]{64}$/.test(link.hash) ||
        typeof link.nonce !== 'string' || !/^[\w-]{43}$/.test(link.nonce) ||
        typeof link.device !== 'string' || !link.device || link.version !== sessionVersion(user)) return false;
    // A restored or rotated storage key can no longer reconstruct a previously
    // issued token. Thus even the old bearer must fail until renewed consent;
    // otherwise /credentials would hand out a different, unusable token.
    return timingSafeEqual(Buffer.from(link.hash, 'hex'),
      Buffer.from(hash(actuallyToken(user.id, link)), 'hex'));
  };
  const actualSleepConsentAt = link => {
    try { const at = JSON.parse(link?.consent || '{}').sleepAt; return Number.isSafeInteger(at) && at > 0 ? at : null; }
    catch { return null; }
  };
  const actualSleepActive = (user, link) => actuallySleepEnabled && actuallyActive(user,link) && actualSleepConsentAt(link)!==null;
  const actuallyHasGrant = link => !!(link?.hash || link?.nonce);
  const actuallyStatus = (user, link) => ({
    hasGrant: actuallyHasGrant(link),
    sleepConsent: actualSleepConsentAt(link)!==null && actuallyHasGrant(link),
    sleepVerifiedAt: link?.sleep_verified_at ?? null, lastSleepData: link?.last_sleep_data ?? null,
    connected: actuallyActive(findUser(user.id), link), verifiedAt: link?.verified_at ?? null,
    lastSync: link?.last_sync ?? null, lastData: link?.last_data ?? null,
    testVerifiedAt: link?.test_verified_at ?? null,
  });
  const actuallyCredentials = (owner, link) => ({ token: owner + '.' + actuallyToken(owner, link),
    url: origin + ACTUALLY_ROOT + '/upload' });
  const actuallyDevice = owner => actuallyConnection(owner)?.device ?? '';
  function authenticateActually(header) {
    const match = /^Bearer ([\w-]{1,80})\.(vact2_[\w-]{43})$/.exec(header || '');
    if (!match) return null;
    const user = findUser(match[1]);
    if (!user || user.disabled) return null;
    const link = actuallyConnection(user.id);
    if (!actuallyActive(user, link) ||
        !timingSafeEqual(Buffer.from(link.hash, 'hex'), Buffer.from(hash(match[2]), 'hex'))) return null;
    return { user, link };
  }
  // Diagnose an authenticated but fully discarded measurement batch for the current grant only.
  // Read one bounded, indexed receipt; never deserialize records or expose the device/export ID.
  // Equality with the consent timestamp is ambiguous on clock granularity, so fail closed.
  function latestRejectedBatch(owner, consentAt) {
    if (!Number.isFinite(consentAt)) return null;
    const row = get(`SELECT r.counts FROM batches b LEFT JOIN batch_reconciliation r USING (owner,device,id)
      WHERE b.owner=? AND b.device<>? AND b.device<>? AND b.at>? AND b.at>=?
      ORDER BY b.at DESC,b.id DESC,b.device DESC LIMIT 1`, owner, actuallyDevice(owner),androidDevice(owner),consentAt, Date.now() - RECEIPT_RETENTION);
    if (!row) return null;
    let counts;
    try { counts = JSON.parse(row.counts); } catch { return null; }
    const safeCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 500;
    const reasons = {};
    let submitted = 0, discarded = 0;
    const allowed = ['scope_disabled','unsupported_metric','invalid_metric','invalid_unit','invalid_value',
      'invalid_record_identity_or_interval','invalid_aggregate','invalid_sleep','invalid_workout',
      'outside_retention','record_deleted','stale_record'];
    for (const kind of ['metrics', 'workouts']) {
      const item = counts?.[kind];
      if (!safeCount(item?.submitted) || !safeCount(item?.discarded) || item.submitted !== item.discarded) return null;
      submitted += item.submitted; discarded += item.discarded;
      for (const reason of allowed) {
        const n = item.reasons?.[reason];
        if (safeCount(n) && n > 0) reasons[reason] = (reasons[reason] || 0) + n;
      }
    }
    if (!submitted || submitted > 500 || Object.values(reasons).reduce((sum,n) => sum+n,0) !== discarded) return null;
    return { submitted, discarded, reasons };
  }
  const aad = (owner, kind, id) => JSON.stringify(['vant-healthsync', owner, kind, id]);
  const decode = (owner, record) => {
    const data = open(storageKey, record.payload, aad(owner, record.kind, record.id));
    if (data === null) throw new Error('HealthSync unavailable: storage key does not decrypt a record.');
    return JSON.parse(data);
  };
  const present = (owner, record) => ({
    ...decode(owner, record), integrationProvider: record.device === androidDevice(owner) ? 'android_healthconnect' : record.device === actuallyDevice(owner) ? 'actually' : 'healthysync', platform:record.device===androidDevice(owner)?'health_connect':'apple_health', receivedAt: record.imported,
  });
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

  function ingest(owner, batch, provider = 'healthysync') {
    if (batch.empty) return { ok: true, received: 0, duplicates: 0, deleted: 0 };
    return transaction(() => {
      const now = Date.now();
      const actualDevice = actuallyDevice(owner);
      const fromActually = provider === 'actually';
      const fromAndroid = provider === 'android_healthconnect';
      const hcDevice=androidDevice(owner);
      // Shared record identity is the HealthKit UUID (owner/kind/hash). The
      // first provider retains ownership of that record, preventing sparse or
      // conflicting duplicate payloads from overwriting it.
      const otherProvider = record => record &&
        (fromAndroid ? record.device !== hcDevice : fromActually ? record.device !== actualDevice : record.device === actualDevice || record.device===hcDevice);
      const prior = get('SELECT accepted,duplicates FROM batches WHERE owner=? AND device=? AND id=?', owner, batch.device, batch.exportId);
      if (prior) return { ok: true, received: 0, duplicates: prior.accepted + prior.duplicates, deleted: 0 };
      let received = 0, duplicates = 0, deleted = 0, workoutDeleted = 0;
      const { reconciliation } = batch;
      const usable = new Set();
      let latestActualData = null, latestSleepData = null;
      const actualWorkoutIds=new Set(), actualSleepIds=new Set();
      const sleepAt=fromActually ? actualSleepConsentAt(actuallyConnection(owner)) : null;
      const markActual = (row,id) => {
        if (row.kind==='workout') { actualWorkoutIds.add(id); latestActualData=Math.max(latestActualData??0,row.start); }
        else if (row.type==='sleep_analysis') { actualSleepIds.add(id); latestSleepData=Math.max(latestSleepData??0,row.end); }
      };
      const lookup = database().prepare('SELECT * FROM records WHERE owner=? AND kind=? AND id=?');
      const store = database().prepare(`INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(owner,kind,id) DO UPDATE SET metric=excluded.metric,date=excluded.date,started=excluded.started,
        updated=excluded.updated,imported=excluded.imported,payload=excluded.payload`);
      for (const row of batch.rows) {
        const id = hash(row.id);
        const counts = row.kind === 'workout' ? reconciliation.workouts : reconciliation.metrics;
        if (FREQUENT.has(row.type) && row.start < now - SAMPLE_RETENTION) {
          countDiscard(counts, 'outside_retention');
          continue;
        }
        const existing = lookup.get(owner, row.kind, id);
        if (existing && (existing.updated > batch.updated || existing.payload === null)) {
          countDiscard(counts, existing.payload === null ? 'record_deleted' : 'stale_record');
          duplicates++;
          continue;
        }
        if (otherProvider(existing)) {
          // A deduplicated canonical workout still verifies Actually's read,
          // but must not alter HealthySync data or consent state.
          if (fromActually) {
            usable.add(row.kind + id);
            markActual(row,id);
          }
          counts.duplicates++;
          duplicates++;
          continue;
        }
        usable.add(row.kind + id);
        if (fromActually) markActual(row,id);
        if (existing && JSON.stringify(decode(owner, existing)) === JSON.stringify(row)) {
          if (fromAndroid && row.kind==='metric' && existing.imported < JSON.parse(androidConnection(owner).consent).at) {
            run('UPDATE records SET updated=?,imported=? WHERE owner=? AND kind=? AND id=?',batch.updated,now,owner,row.kind,id);
          } else if (fromActually && row.type==='sleep_analysis' && sleepAt!==null && existing.imported<sleepAt) {
            run('UPDATE records SET updated=?,imported=? WHERE owner=? AND kind=? AND id=?', batch.updated, now, owner,row.kind,id);
          } else if (batch.updated > existing.updated) {
            run('UPDATE records SET updated=? WHERE owner=? AND kind=? AND id=?', batch.updated, owner, row.kind, id);
          }
          counts.duplicates++;
          duplicates++;
          continue;
        }
        store.run(owner, row.kind, id, existing?.device ?? batch.device, row.type ?? row.activity, row.d, row.start,
          batch.updated, now, seal(storageKey, JSON.stringify(row), aad(owner, row.kind, id)));
        counts.accepted++;
        received++;
      }
      for (const row of batch.deletions) {
        const id = hash(row.id);
        const current = lookup.get(owner, row.kind, id);
        const counts = reconciliation.deletions;
        if (fromActually && (!current || otherProvider(current))) {
          countDiscard(counts, 'different_device');
          continue;
        }
        if (current && (current.device !== batch.device || current.updated > batch.updated)) {
          countDiscard(counts, current.device !== batch.device ? 'different_device' : 'stale_record');
          continue;
        }
        if (current?.payload === null) counts.duplicates++;
        else counts.accepted++;
        usable.delete(row.kind + id);
        actualWorkoutIds.delete(id); actualSleepIds.delete(id);
        if (current?.payload) { deleted++; if(row.kind==='workout')workoutDeleted++; }
        if (row.kind === 'workout') {
          run('DELETE FROM workout_links WHERE owner=? AND id=?', owner, id);
          run('DELETE FROM completed_workout_links WHERE owner=? AND id=?', owner, id);
        }
        store.run(owner, row.kind, id, batch.device, '', '', 0, batch.updated, now, null);
      }
      run('DELETE FROM batches WHERE owner=? AND at<?', owner, now - RECEIPT_RETENTION);
      run(`DELETE FROM records WHERE owner=? AND ${EXPIRED_RECORD}`, owner, ...expiryArgs(now));
      run('INSERT INTO batches VALUES (?,?,?,?,?,?)', owner, batch.device, batch.exportId, now, received, duplicates);
      run('INSERT INTO batch_reconciliation VALUES (?,?,?,?)', owner, batch.device, batch.exportId, JSON.stringify(reconciliation));
      if (fromActually) {
        run(`UPDATE actually_connections SET last_sync=COALESCE(?,last_sync),
          last_data=CASE WHEN ? IS NULL THEN last_data ELSE MAX(COALESCE(last_data,0),?) END,
          verified_at=COALESCE(?,verified_at), sleep_verified_at=COALESCE(?,sleep_verified_at),
          last_sleep_data=CASE WHEN ? IS NULL THEN last_sleep_data ELSE MAX(COALESCE(last_sleep_data,0),?) END WHERE owner=?`,
          actualWorkoutIds.size || workoutDeleted ? now : null, actualWorkoutIds.size?latestActualData:null, actualWorkoutIds.size?latestActualData:null, actualWorkoutIds.size ? now : null,
          actualSleepIds.size ? now : null, actualSleepIds.size?latestSleepData:null,actualSleepIds.size?latestSleepData:null,owner);
      } else if(fromAndroid) {
        const lastData=get('SELECT MAX(started) AS at FROM records WHERE owner=? AND device=? AND payload IS NOT NULL',owner,hcDevice).at;
        run('UPDATE android_connections SET last_sync=COALESCE(?,last_sync),last_data=? WHERE owner=?',usable.size?now:null,lastData,owner);
      } else {
        const lastData = get('SELECT MAX(started) AS at FROM records WHERE owner=? AND device<>? AND device<>? AND payload IS NOT NULL',
          owner, actualDevice,hcDevice).at;
        run('UPDATE connections SET last_sync=COALESCE(?,last_sync),last_data=?,verified_at=COALESCE(?,verified_at) WHERE owner=?',
          usable.size || deleted ? now : null, lastData, usable.size ? now : null, owner);
      }
      return { ok: true, received, duplicates, deleted };
    });
  }

  function pruneExpired(now = Date.now()) {
    if (!authorized || (!db && !fs.existsSync(file))) return;
    transaction(() => {
      run('DELETE FROM batches WHERE at<?', now - RECEIPT_RETENTION);
      const removed = run(`DELETE FROM records WHERE ${EXPIRED_RECORD}`, ...expiryArgs(now));
      if (removed.changes) {
        run(`UPDATE connections SET last_data=(
          SELECT MAX(started) FROM records WHERE owner=connections.owner AND payload IS NOT NULL
            AND device<>COALESCE((SELECT device FROM actually_connections WHERE owner=connections.owner),'')
            AND device<>COALESCE((SELECT device FROM android_connections WHERE owner=connections.owner),'')
        ) WHERE last_data<?`, now - SAMPLE_RETENTION);
      }
    });
  }

  function removeUser(owner) {
    actuallyPilot.removeUser(owner);
    if (!db && !fs.existsSync(file)) return;
    transaction(() => {
      for (const table of ['connections', 'actually_connections', 'android_connections', 'records', 'batches', 'workout_links', 'completed_workout_links']) run('DELETE FROM ' + table + ' WHERE owner=?', owner);
    });
  }
  const historyAvailable = () => authorized || (!!storageKey && fs.existsSync(file));
  const session = (handler, historyOnly = false) => async (req, res) => {
    if (!(historyOnly ? historyAvailable() : authorized)) return json(res, 404, { error: 'healthsync-disabled' });
    res.setHeader('Cache-Control', 'no-store');
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'unauthorized' });
    return handler(req, res, user);
  };

  function readinessGrants(owner) {
    if (!authorized) return {};
    const user = findUser(owner);
    if (!user || user.disabled) return {};
    const link=connection(owner), actual=actuallyConnection(owner);
    let healthy=null;
    if (link?.hash && link.version===sessionVersion(user)) {
      const consent=JSON.parse(link.consent);
      if(consent.scopes.includes('recovery')) healthy={at:consent.at,digest:hash(JSON.stringify([consent.at,link.version,link.hash]))};
    }
    const sleepAt=actualSleepConsentAt(actual);
    const sleep=actualSleepActive(user,actual)?{at:sleepAt,digest:hash(JSON.stringify(['actually-sleep',sleepAt,actual.hash,actual.version]))}:null;
    const hc=androidConnection(owner),hcConsent=androidActive(user,hc)?JSON.parse(hc.consent):null;
    const android=hcConsent?.scopes?.includes('sleep')?{at:hcConsent.at,recovery:hcConsent.recovery===true,digest:hash(JSON.stringify(['android-sleep',hc.grant,hc.version]))}:null;
    return {healthy,sleep,device:actual?.device??'',android,androidDevice:hc?.device??''};
  }
  function readinessConsent(owner) {
    const {healthy,sleep,android}=readinessGrants(owner);
    const digests=[healthy?.digest,sleep?.digest,android?.digest].filter(Boolean);
    return digests.length>1?hash(JSON.stringify(digests)):digests[0]??null;
  }
  function readinessSamples(owner, { zone, now, from, through, sleepOnly = false, currentConsentOnly = false }) {
    const {healthy,sleep,device,android,androidDevice:hcDevice}=readinessGrants(owner);
    const filters=[],args=[];
    if(healthy && Number.isFinite(healthy.at)){
      filters.push('(device<>? AND device<>? AND imported>=?)'); args.push(device,hcDevice,currentConsentOnly?healthy.at:0);
    }
    // Actually sleep is independently opt-in and always restricted to the current consent.
    if(sleep && Number.isFinite(sleep.at)){
      filters.push("(device=? AND metric='sleep_analysis' AND imported>=?)"); args.push(device,sleep.at);
    }
    if(android && Number.isFinite(android.at)){filters.push(android.recovery?"(device=? AND imported>=?)":"(device=? AND metric='sleep_analysis' AND imported>=?)");args.push(hcDevice,android.at);}
    if(!filters.length)return [];
    const rows=all(`SELECT * FROM records WHERE owner=? AND metric IN (${sleepOnly ? "'sleep_analysis'" : RECOVERY})
      AND date BETWEEN ? AND ? AND payload IS NOT NULL AND (${filters.join(' OR ')}) ORDER BY date DESC,started DESC,id LIMIT ?`,
      owner,shiftDate(from,-2),shiftDate(through,2),...args,SAMPLE_LIMIT+1);
    if(rows.length>SAMPLE_LIMIT)return [];
    const records=rows.map(row=>({...decode(owner,row),device:row.device,ingestedAt:row.imported}));
    return [...appleHealthCandidates(records.filter(row=>row.device!==hcDevice),{athleteId:owner,zone,now}),
      ...appleHealthCandidates(records.filter(row=>row.device===hcDevice),{athleteId:owner,zone,now,provider:'Health Connect'})];
  }

  return {
    enabled: authorized, actuallyEnabled, actuallySleepEnabled, androidEnabled, androidAvailableFor:user=>androidEnabled&&!!user&&androidAllowed(user), historyAvailable, removeUser, pruneExpired, readinessSamples, readinessConsent,
    hasActuallySleep(owner) {
      if(!actuallySleepEnabled || (!db && !fs.existsSync(file)))return false;
      try{return actualSleepActive(findUser(owner),actuallyConnection(owner));}catch{return false;}
    },
    hasStoredHistory: () => !!db || fs.existsSync(file),
    hasActuallyGrant(owner) {
      if (!historyAvailable() || (!db && !fs.existsSync(file))) return false;
      try { return actuallyHasGrant(actuallyConnection(owner)); }
      catch { return false; } // A broken health store must not prevent app startup.
    },
    trainingWorkouts(owner, { from = '0001-01-01', to = '9999-12-31' } = {}) {
      if (!historyAvailable() || (!db && !fs.existsSync(file))) return [];
      return all(`SELECT r.*, c.workout FROM records r
        LEFT JOIN completed_workout_links c ON c.owner=r.owner AND c.id=r.id
        WHERE r.owner=? AND r.kind='workout' AND r.payload IS NOT NULL AND r.date BETWEEN ? AND ?`, owner, from, to)
        .map(row => {
          const { id, sport, start, end } = decode(owner, row);
          return { id, sport, start, end, date: row.date, completedWorkoutId: row.workout };
        });
    },
    exportHistory(owner) {
      if (!db && !fs.existsSync(file)) return null;
      if (!storageKey) throw new Error('HealthSync storage key unavailable');
      const records = all('SELECT * FROM records WHERE owner=? AND payload IS NOT NULL ORDER BY started,id', owner);
      return {
        records: records.map(record => present(owner, record)),
        workoutLinks: all(`SELECT r.*, p.routine, c.workout FROM records r
          LEFT JOIN workout_links p ON p.owner=r.owner AND p.id=r.id
          LEFT JOIN completed_workout_links c ON c.owner=r.owner AND c.id=r.id
          WHERE r.owner=? AND r.kind='workout' AND r.payload IS NOT NULL AND (p.routine IS NOT NULL OR c.workout IS NOT NULL)`, owner)
          .map(record => ({ id: decode(owner, record).id, routineId: record.routine, completedWorkoutId: record.workout })),
      };
    },
    hasConnection(owner) {
      if (!authorized) return false;
      const user = findUser(owner);
      if (!user) return false;
      const link = connection(owner);
      return !!link?.hash && link.version === sessionVersion(user);
    },
    routes: {
      ...actuallyPilot.routes,
      ['GET '+ANDROID_ROOT+'/status']: session((_req,res,user)=>json(res,200,androidStatus(user,androidConnection(user.id))),true),
      ['POST '+ANDROID_ROOT+'/connect']: session(async(req,res,user)=>{
        if(!androidEnabled||!androidAllowed(user))return json(res,404,{error:'android-disabled'});
        const b=await readBody(req,4096);
        if(readSession(req)!==user)return json(res,401,{error:'unauthorized'});
        if(b?.consent!==true||b.source!=='garmin'||!validZone(b.zone)||!Array.isArray(b.scopes)||!b.scopes.length||b.scopes.length>2||
          !b.scopes.every(scope=>['sleep','exercise'].includes(scope))||typeof b.history!=='boolean'||typeof b.metrics!=='boolean'||(b.recovery!==undefined&&typeof b.recovery!=='boolean')||(b.recovery&&!b.scopes.includes('sleep'))||(b.metrics&&!b.scopes.includes('exercise')))
          return json(res,400,{error:'consent-required'});
        const device=androidDevice(user.id)||randomUUID(),grant=randomUUID(),consent={at:Date.now(),scopes:[...new Set(b.scopes)],history:b.history,metrics:b.metrics,recovery:b.recovery===true,zone:b.zone,source:'garmin'};
        run(`INSERT INTO android_connections(owner,device,grant,version,consent) VALUES(?,?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET grant=excluded.grant,version=excluded.version,consent=excluded.consent,last_sync=NULL,last_data=NULL`,
          user.id,device,grant,sessionVersion(user),JSON.stringify(consent));
        return json(res,201,androidStatus(user,androidConnection(user.id)));
      }),
      ['POST '+ANDROID_ROOT+'/disconnect']: session((_req,res,user)=>{
        run('UPDATE android_connections SET grant=NULL WHERE owner=?',user.id);return json(res,200,{ok:true});
      },true),
      ['POST '+ANDROID_ROOT+'/upload']: session(async(req,res,user)=>{
        if(!androidEnabled||!androidAllowed(user))return json(res,404,{error:'android-disabled'});
        const link=androidConnection(user.id);
        if(!androidActive(findUser(user.id),link))return json(res,403,{error:'consent-required'});
        const wait=ownerBudget.take(user.id);if(wait)return json(res,429,{error:'rate-limited'});
        const body=await readBody(req,256*1024),current=androidConnection(user.id);
        if(readSession(req)!==user||!androidActive(findUser(user.id),current)||current.grant!==link.grant||body?.grant!==current.grant)return json(res,403,{error:'consent-required'});
        const batch=normalizeAndroidUpload(body,{device:current.device,...JSON.parse(current.consent)});
        if(!batch)return json(res,422,{error:'invalid-batch'});
        return json(res,200,ingest(user.id,batch,'android_healthconnect'));
      }),
      ['GET ' + ACTUALLY_ROOT + '/status']: session((_req, res, user) =>
        json(res, 200, actuallyStatus(user, actuallyConnection(user.id))), true),
      ['POST ' + ACTUALLY_ROOT + '/connect']: session(async (req, res, user) => {
        if (!actuallyEnabled) return json(res, 404, { error: 'actually-disabled' });
        const body = await readBody(req, 4096);
        if (body?.consent !== true || !validZone(body.zone)) return json(res, 400, { error: 'consent-required' });
        const current = findUser(user.id);
        if (readSession(req) !== user || !current) return json(res, 401, { error: 'unauthorized' });
        const link = transaction(() => {
          const device = actuallyDevice(user.id) || randomUUID();
          const version = sessionVersion(current), nonce = randomBytes(32).toString('base64url');
          const secret = actuallyToken(user.id, { device, version, nonce });
          const consent = JSON.stringify({ version: 1, at: Date.now(), scopes: ['workouts'], zone: body.zone });
          run(`INSERT INTO actually_connections(owner,hash,nonce,device,version,consent) VALUES (?,?,?,?,?,?)
            ON CONFLICT(owner) DO UPDATE SET hash=excluded.hash,nonce=excluded.nonce,version=excluded.version,
              consent=excluded.consent,last_sync=NULL,last_data=NULL,verified_at=NULL,test_verified_at=NULL,sleep_verified_at=NULL,last_sleep_data=NULL`,
            user.id, hash(secret), nonce, device, version, consent);
          return { device, version, nonce };
        });
        return json(res, 201, actuallyCredentials(user.id, link));
      }),
      ['POST ' + ACTUALLY_ROOT + '/credentials']: session((_req, res, user) => {
        if (!actuallyEnabled) return json(res, 404, { error: 'actually-disabled' });
        const link = actuallyConnection(user.id);
        if (!actuallyActive(findUser(user.id), link)) return json(res, 404, { error: 'actually-disconnected' });
        return json(res, 200, actuallyCredentials(user.id, link));
      }),
      ['POST ' + ACTUALLY_ROOT + '/sleep-consent']: session(async (req,res,user)=>{
        const body=await readBody(req,4096);
        if(typeof body?.consent!=='boolean'||Object.keys(body).length!==1)return json(res,400,{error:'consent-required'});
        const link=actuallyConnection(user.id);
        if(readSession(req)!==user)return json(res,401,{error:'unauthorized'});
        if(body.consent && (!actuallySleepEnabled || !actuallyActive(findUser(user.id),link))) return json(res,403,{error:'sleep-unavailable'});
        if(!actuallyHasGrant(link))return json(res,404,{error:'actually-disconnected'});
        if((actualSleepConsentAt(link)!==null)!==body.consent){
          const consent=JSON.parse(link.consent);
          if(body.consent)consent.sleepAt=Date.now();else delete consent.sleepAt;
          run('UPDATE actually_connections SET consent=?,sleep_verified_at=NULL,last_sleep_data=NULL WHERE owner=?',JSON.stringify(consent),user.id);
        }
        return json(res,200,actuallyStatus(user,actuallyConnection(user.id)));
      },true),
      ['POST ' + ACTUALLY_ROOT + '/disconnect']: session((_req, res, user) => {
        run('UPDATE actually_connections SET hash=NULL,nonce=NULL WHERE owner=?', user.id);
        return json(res, 200, { ok: true });
      }, true),
      [ACTUALLY_UPLOAD]: async (req, res) => {
        if (!actuallyEnabled) return json(res, 404, { error: 'actually-disabled' });
        res.setHeader('Cache-Control','no-store');
        const addressWait = ipBudget.take(limitAddress(req));
        if (addressWait) return json(res, 429, { error:'rate-limited' }, { 'Retry-After': String(addressWait) });
        const auth = authenticateActually(req.headers.authorization);
        if (!auth) return json(res, 401, { error: 'unauthorized' });
        const wait = ownerBudget.take(auth.user.id);
        if (wait) return json(res, 429, { error:'rate-limited' }, { 'Retry-After': String(wait) });
        const body = await readBody(req, 256 * 1024);
        const current = authenticateActually(req.headers.authorization);
        if (!current || current.link.hash !== auth.link.hash) return json(res, 401, { error: 'unauthorized' });
        const batch = normalizeActuallyWorkouts(body, { device: current.link.device, zone: JSON.parse(current.link.consent).zone, allowSleep: actualSleepActive(current.user,current.link) });
        if (!batch) return json(res, 422, { error:'invalid-or-out-of-scope-payload' });
        if (batch.test) {
          run('UPDATE actually_connections SET test_verified_at=? WHERE owner=?', Date.now(), current.user.id);
          return json(res, 200, { ok:true,test:true,received:0,duplicates:0,deleted:0 });
        }
        return json(res, 200, { ...ingest(current.user.id, batch, 'actually'), test:false });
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
        const tally = all('SELECT kind, metric, COUNT(*) AS n FROM records WHERE owner=? AND payload IS NOT NULL GROUP BY kind,metric', user.id);
        const status = {
          connected, disconnected: !!link && !connected,
          ...(actuallyEnabled ? (() => {
            const actual = actuallyStatus(user, actuallyConnection(user.id));
            return { actuallyConnected: actual.connected, actuallyVerifiedAt: actual.verifiedAt };
          })() : {}),
          ...(androidEnabled&&androidAllowed(user)?(()=>{const hc=androidStatus(user,androidConnection(user.id));return {androidConnected:hc.connected,androidLastSync:hc.lastSync,androidLastData:hc.lastData};})():{}),
          scopes: link ? JSON.parse(link.consent).scopes : [],
          lastSync: link?.last_sync ?? null, lastData: link?.last_data ?? null, verifiedAt: link?.verified_at ?? null,
          workoutCount: tally.filter(row => row.kind === 'workout').reduce((sum, row) => sum + row.n, 0),
          metrics: tally.filter(row => row.kind === 'metric').map(row => row.metric),
        };
        if (p.get('status') === '1') {
          const rejected = connected && status.verifiedAt == null
            ? latestRejectedBatch(user.id, JSON.parse(link.consent).at) : null;
          return json(res, 200, rejected ? { ...status, latestRejectedBatch: rejected } : status);
        }
        const workouts = all(`SELECT * FROM records WHERE owner=? AND kind='workout' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 51 OFFSET ?`, user.id, 50 * (page - 1));
        const boundary = new Date(Date.parse(through) - Math.max(days, 30) * DAY).toISOString().slice(0, 10);
        const recovery = all(`SELECT * FROM records WHERE owner=? AND metric IN (${RECOVERY})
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
        const rows = all(`SELECT * FROM records WHERE owner=? AND metric IN (${RECOVERY},'respiratory_rate')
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
          WHERE b.owner=? AND b.device<>? AND b.device<>? AND b.at BETWEEN ? AND ? ${exportId ? 'AND b.id=?' : ''}
          ORDER BY b.at DESC,b.id DESC,b.device DESC LIMIT ? OFFSET ?`,
          user.id, actuallyDevice(user.id),androidDevice(user.id),Math.max(Number(from), Date.now() - RECEIPT_RETENTION), Number(through),
          ...(exportId ? [exportId.toLowerCase()] : []), RECEIPT_PAGE_SIZE + 1, (Number(page) - 1) * RECEIPT_PAGE_SIZE);
        return json(res, 200, {
          through: Number(through), more: rows.length > RECEIPT_PAGE_SIZE,
          batches: rows.slice(0, RECEIPT_PAGE_SIZE).map(row => ({
            exportId: row.id, receivedAt: row.at, received: row.accepted, duplicates: row.duplicates,
            reconciliation: row.counts ? JSON.parse(row.counts) : null,
          })),
        });
      }, true),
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
      }, true),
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
        return json(res, 200, { ok: true });
      }),
      ['GET ' + ROOT + '/samples']: session((req, res, user) => {
        const query = new URL(req.url, origin).searchParams;
        const type = query.get('type');
        if (!Object.hasOwn(metricSpecs, type) && type!=='hrv_rmssd') return json(res, 400, { error: 'unknown-metric' });
        const page = Math.min(999, Math.max(1, Math.trunc(Number(query.get('page'))) || 1));
        const items = all(`SELECT * FROM records WHERE owner=? AND metric=? AND kind='metric' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 101 OFFSET ?`, user.id, type, (page - 1) * 100);
        return json(res, 200, { more: items.length > 100, samples: items.slice(0, 100).map(item => present(user.id, item)) });
      }, true),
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
        run(`INSERT INTO connections(owner,hash,version,consent) VALUES (?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET hash=excluded.hash,version=excluded.version,consent=excluded.consent,verified_at=NULL`,
        user.id, hash(token), sessionVersion(user), consent);
        return json(res, 201, { token: user.id + '.' + token, url: origin });
      }),
      ['POST ' + ROOT + '/disconnect']: session((_req, res, user) => {
        run('UPDATE connections SET hash=NULL WHERE owner=?', user.id);
        return json(res, 200, { ok: true });
      }, true),
      ['DELETE ' + ROOT]: session((_req, res, user) => {
        onRecoveryErase(user.id);
        removeUser(user.id);
        return json(res, 200, { ok: true });
      }, true),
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
        if (!batch || String(req.headers['x-device-id'] || '').toLowerCase() !== batch.device || (batch.device === actuallyDevice(current.user.id) || batch.device===androidDevice(current.user.id))) {
          return json(res, 422, { error: 'invalid-batch' });
        }
        return json(res, 200, ingest(current.user.id, batch));
      },
    },
  };
}
