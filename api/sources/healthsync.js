import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { seal, open } from '../integrations/crypto.js';
import { createWindow } from '../rate-limit.js';
import { dailyRecovery, metricSpecs, normalizeBatch, recoveryBaseline, SCOPES } from './healthsync-model.js';

const require = createRequire(import.meta.url);
const DAY = 86400e3;
const RECOVERY = "'hrv_sdnn','resting_heart_rate','sleep_analysis'";
const SAMPLE_LIMIT = 6000;
const UPLOAD = 'POST /api/apple-health/sync';
const ROOT = '/api/healthsync';
const hash = value => createHash('sha256').update(value).digest('hex');
const isoDay = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

export function createHealthSync({ dataDir, key, origin, requested, json, readBody, readSession, sessionVersion, findUser, limitAddress, readState }) {
  const authorized = requested && /^https:\/\//i.test(origin) && /^[a-f0-9]{64}$/i.test(key || '');
  if (requested && !authorized) console.warn('HealthSync disabled: requires HTTPS origin and a 32-byte storage key.');
  const storageKey = authorized ? Buffer.from(key, 'hex') : null;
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
          last_sync INTEGER, last_data INTEGER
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
      `);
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
  const aad = (owner, kind, id) => JSON.stringify(['vant-healthsync', owner, kind, id]);
  const decode = (owner, record) => {
    const data = open(storageKey, record.payload, aad(owner, record.kind, record.id));
    if (data === null) throw new Error('HealthSync unavailable: storage key does not decrypt a record.');
    return JSON.parse(data);
  };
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

  function ingest(owner, batch) {
    if (batch.empty) return { ok: true, received: 0, duplicates: 0, deleted: 0 };
    return transaction(() => {
      const now = Date.now();
      const prior = get('SELECT accepted,duplicates FROM batches WHERE owner=? AND device=? AND id=?', owner, batch.device, batch.exportId);
      if (prior) return { ok: true, received: 0, duplicates: prior.accepted + prior.duplicates, deleted: 0 };
      let received = 0, duplicates = 0, deleted = 0;
      const lookup = database().prepare('SELECT * FROM records WHERE owner=? AND kind=? AND id=?');
      const store = database().prepare(`INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(owner,kind,id) DO UPDATE SET metric=excluded.metric,date=excluded.date,started=excluded.started,
        updated=excluded.updated,imported=excluded.imported,payload=excluded.payload`);
      for (const row of batch.rows) {
        const id = hash(row.id);
        const existing = lookup.get(owner, row.kind, id);
        if (existing && (existing.updated > batch.updated || existing.payload === null ||
            JSON.stringify(decode(owner, existing)) === JSON.stringify(row))) {
          duplicates++;
          continue;
        }
        store.run(owner, row.kind, id, existing?.device ?? batch.device, row.type ?? row.activity, row.d, row.start,
          batch.updated, now, seal(storageKey, JSON.stringify(row), aad(owner, row.kind, id)));
        received++;
      }
      for (const row of batch.deletions) {
        const id = hash(row.id);
        const current = lookup.get(owner, row.kind, id);
        if (current && (current.device !== batch.device || current.updated > batch.updated)) continue;
        if (current?.payload) deleted++;
        if (row.kind === 'workout') {
          run('DELETE FROM workout_links WHERE owner=? AND id=?', owner, id);
          run('DELETE FROM completed_workout_links WHERE owner=? AND id=?', owner, id);
        }
        store.run(owner, row.kind, id, batch.device, '', '', 0, batch.updated, now, null);
      }
      run('DELETE FROM batches WHERE owner=? AND at<?', owner, now - 45 * DAY);
      run(`DELETE FROM records WHERE owner=? AND ((payload IS NULL AND imported<?) OR
        (metric IN ('heart_rate','running_power','running_speed','cycling_power','cycling_cadence') AND started<?))`,
      owner, now - 180 * DAY, now - 90 * DAY);
      run('INSERT INTO batches VALUES (?,?,?,?,?,?)', owner, batch.device, batch.exportId, now, received, duplicates);
      const lastData = get('SELECT MAX(started) AS at FROM records WHERE owner=? AND payload IS NOT NULL', owner).at;
      run('UPDATE connections SET last_sync=COALESCE(?,last_sync),last_data=? WHERE owner=?',
        batch.rows.length || deleted ? now : null, lastData, owner);
      return { ok: true, received, duplicates, deleted };
    });
  }

  function removeUser(owner) {
    if (!db && !fs.existsSync(file)) return;
    transaction(() => {
      for (const table of ['connections', 'records', 'batches', 'workout_links', 'completed_workout_links']) run('DELETE FROM ' + table + ' WHERE owner=?', owner);
    });
  }
  const session = handler => async (req, res) => {
    if (!authorized) return json(res, 404, { error: 'healthsync-disabled' });
    res.setHeader('Cache-Control', 'no-store');
    const user = readSession(req);
    if (!user) return json(res, 401, { error: 'unauthorized' });
    return handler(req, res, user);
  };

  return {
    enabled: authorized, removeUser,
    routes: {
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
        const workouts = all(`SELECT * FROM records WHERE owner=? AND kind='workout' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 51 OFFSET ?`, user.id, 50 * (page - 1));
        const boundary = new Date(Date.parse(through) - Math.max(days, 30) * DAY).toISOString().slice(0, 10);
        const recovery = all(`SELECT * FROM records WHERE owner=? AND metric IN (${RECOVERY})
          AND date BETWEEN ? AND ? AND payload IS NOT NULL ORDER BY date DESC LIMIT ?`, user.id, boundary, through, SAMPLE_LIMIT + 1);
        const observed = recovery.slice(0, SAMPLE_LIMIT).map(row => decode(user.id, row));
        const recent = workouts.slice(0, 50).map(row => ({ ...decode(user.id, row),
          routineId: get('SELECT routine FROM workout_links WHERE owner=? AND id=?', user.id, row.id)?.routine }));
        const sources = [...new Set(observed.concat(recent).map(row => row.sourceName).filter(Boolean))].slice(0, 20);
        const daily = dailyRecovery(observed);
        return json(res, 200, {
          connected,
          disconnected: !!link && (!link.hash || link.version !== sessionVersion(user)),
          scopes: link ? JSON.parse(link.consent).scopes : [],
          lastSync: link?.last_sync ?? null, lastData: link?.last_data ?? null,
          workoutCount: tally.filter(row => row.kind === 'workout').reduce((sum, row) => sum + row.n, 0),
          metrics: tally.filter(row => row.kind === 'metric').map(row => row.metric),
          daily: daily.filter(row => row.d >= since), baseline: recoveryBaseline(daily, through), sources,
          workoutMore: workouts.length > 50, truncated: recovery.length > SAMPLE_LIMIT,
          workouts: recent,
        });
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
          workouts: rows.slice(0, 250).map(row => ({ ...decode(user.id, row),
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
        return json(res, 200, { ok: true });
      }),
      ['GET ' + ROOT + '/samples']: session((req, res, user) => {
        const query = new URL(req.url, origin).searchParams;
        const type = query.get('type');
        if (!Object.hasOwn(metricSpecs, type)) return json(res, 400, { error: 'unknown-metric' });
        const page = Math.min(999, Math.max(1, Math.trunc(Number(query.get('page'))) || 1));
        const items = all(`SELECT * FROM records WHERE owner=? AND metric=? AND kind='metric' AND payload IS NOT NULL
          ORDER BY started DESC,id LIMIT 101 OFFSET ?`, user.id, type, (page - 1) * 100);
        return json(res, 200, { more: items.length > 100, samples: items.slice(0, 100).map(item => decode(user.id, item)) });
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
        run(`INSERT INTO connections(owner,hash,version,consent) VALUES (?,?,?,?)
          ON CONFLICT(owner) DO UPDATE SET hash=excluded.hash,version=excluded.version,consent=excluded.consent`,
        user.id, hash(token), sessionVersion(user), consent);
        return json(res, 201, { token: user.id + '.' + token, url: origin });
      }),
      ['POST ' + ROOT + '/disconnect']: session((_req, res, user) => {
        run('UPDATE connections SET hash=NULL WHERE owner=?', user.id);
        return json(res, 200, { ok: true });
      }),
      ['DELETE ' + ROOT]: session((_req, res, user) => {
        removeUser(user.id);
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
        return json(res, 200, ingest(current.user.id, batch));
      },
    },
  };
}
