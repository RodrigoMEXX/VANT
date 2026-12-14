import { compareSeriesPoints, ANDROID_RAW_RETENTION } from './health-connect-model.js';

const DAY = 86400e3;
const PENDING_RETENTION = 45 * DAY;
export const ANDROID_CHUNKS_PER_OWNER = 30000;

// Series metadata, part boundaries and payloads are all subject to the same owner/storage key.
export const seriesSchema = `
  CREATE TABLE IF NOT EXISTS health_connect_records (
    owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, device TEXT NOT NULL,
    metric TEXT NOT NULL, date TEXT NOT NULL, started INTEGER NOT NULL, updated INTEGER NOT NULL,
    imported INTEGER NOT NULL, payload TEXT, hc_resolution TEXT,
    PRIMARY KEY(owner,kind,id)
  );
  CREATE TABLE IF NOT EXISTS health_connect_batches (
    owner TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL,
    accepted INTEGER NOT NULL, duplicates INTEGER NOT NULL,
    PRIMARY KEY(owner,device,id)
  );
  CREATE TABLE IF NOT EXISTS health_connect_receipts (
    owner TEXT NOT NULL, device TEXT NOT NULL, id TEXT NOT NULL, counts TEXT NOT NULL,
    PRIMARY KEY(owner,device,id)
  );
  CREATE TRIGGER IF NOT EXISTS health_connect_remove_receipt AFTER DELETE ON health_connect_batches
    BEGIN DELETE FROM health_connect_receipts WHERE owner=OLD.owner AND device=OLD.device AND id=OLD.id; END;
  CREATE TABLE IF NOT EXISTS health_connect_series (
    owner TEXT NOT NULL, id TEXT NOT NULL, revision TEXT NOT NULL, part INTEGER NOT NULL,
    signature TEXT NOT NULL, expires INTEGER NOT NULL, published INTEGER NOT NULL, raw_until INTEGER, payload TEXT NOT NULL,
    PRIMARY KEY(owner,id,revision,part)
  );
  CREATE INDEX IF NOT EXISTS health_connect_series_expiry ON health_connect_series(expires);
  CREATE INDEX IF NOT EXISTS health_connect_pending_expiry ON health_connect_series(raw_until) WHERE published=0;
  CREATE INDEX IF NOT EXISTS health_connect_records_retention ON health_connect_records(kind,started);
  CREATE INDEX IF NOT EXISTS health_connect_records_owner ON health_connect_records(owner,kind,started DESC,id);
`;

export const seriesRevision = row => String(row.modified) + '.' + String(row.modifiedNanos ?? 0).padStart(6, '0');

function sampleStats(points) {
  let count = 0, sum = 0, min = Infinity, max = -Infinity;
  for (const { value } of points) {
    count++;
    sum += value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const stamp = point => ({ at: point.at, subMillisecondNanos: point.subMillisecondNanos });
  return { count, sum, min, max, first: stamp(points[0]), last: stamp(points.at(-1)) };
}

function summarize(parts) {
  let count = 0, sum = 0, min = Infinity, max = -Infinity, first, last;
  for (const part of parts) {
    const stats = Array.isArray(part) ? sampleStats(part) : part.statistics;
    if (last && compareSeriesPoints(stats.first, last) < 0) return null;
    first ??= stats.first;
    last = stats.last;
    count += stats.count;
    sum += stats.sum;
    min = Math.min(min, stats.min);
    max = Math.max(max, stats.max);
  }
  return count ? { count, sum, min, max, firstAt: first.at, lastAt: last.at } : null;
}

export const summarizeInline = row => {
  const { samples, ...rest } = row;
  return { ...rest, statistics: summarize([samples]), resolution: 'summary' };
};

export function healthConnectSeries({ get, all, run, encrypt, decrypt, hash }) {
  const keyOf = (id, rev, part) => JSON.stringify(['hc-series', id, rev, part]);
  const read = (owner, row) => decrypt(owner, 'hc_chunk', keyOf(row.id, row.revision, row.part), row.payload);
  const purgeFor = (owner, id) => run('DELETE FROM health_connect_series WHERE owner=? AND id=?', owner, id);

  function put(owner, id, row, now) {
    const { samples, part, ...meta } = row;
    const revision = seriesRevision(row);
    // Each part must agree on the enclosing record and expected part count.
    const signature = hash(JSON.stringify([meta, part.count]));
    const previous = get('SELECT signature FROM health_connect_series WHERE owner=? AND id=? AND revision=? LIMIT 1', owner, id, revision);
    if (previous && previous.signature !== signature) return { reason: 'series_metadata_conflict' };
    const stored = get('SELECT * FROM health_connect_series WHERE owner=? AND id=? AND revision=? AND part=?',
      owner, id, revision, part.index);
    if (stored) {
      const previousPart = read(owner, stored);
      if ((Array.isArray(previousPart) ? hash(JSON.stringify(previousPart)) : previousPart.digest) !== hash(JSON.stringify(samples))) {
        return { reason: 'series_part_conflict' };
      }
      return { duplicate: true };
    }
    const n = get('SELECT COUNT(*) AS n FROM health_connect_series WHERE owner=?', owner).n;
    if (n >= ANDROID_CHUNKS_PER_OWNER) return { reason: 'series_quota_exceeded' };
    const expires = row.end + ANDROID_RAW_RETENTION;
    const payload = expires > now ? samples : { digest: hash(JSON.stringify(samples)), statistics: sampleStats(samples) };
    run('INSERT INTO health_connect_series VALUES (?,?,?,?,?,?,0,?,?)', owner, id, revision, part.index, signature,
      now + PENDING_RETENTION, expires > now ? expires : null, encrypt(owner, 'hc_chunk', keyOf(id, revision, part.index), payload));
    if (get('SELECT COUNT(*) AS n FROM health_connect_series WHERE owner=? AND id=? AND revision=?', owner, id, revision).n !== part.count) {
      return {};
    }
    const chunks = all('SELECT * FROM health_connect_series WHERE owner=? AND id=? AND revision=? ORDER BY part', owner, id, revision);
    const statistics = summarize(chunks.map(chunk => read(owner, chunk)));
    if (!statistics) {
      run('DELETE FROM health_connect_series WHERE owner=? AND id=? AND revision=?', owner, id, revision);
      return { reason: 'series_order_conflict' };
    }
    run('DELETE FROM health_connect_series WHERE owner=? AND id=? AND revision<>? AND published=1', owner, id, revision);
    if (expires <= now) {
      run('DELETE FROM health_connect_series WHERE owner=? AND id=? AND revision=?', owner, id, revision);
      return { record: { ...meta, statistics, resolution: 'summary', seriesParts: part.count } };
    }
    run('UPDATE health_connect_series SET published=1,expires=? WHERE owner=? AND id=? AND revision=?', expires, owner, id, revision);
    return { record: { ...meta, statistics, resolution: 'paged', seriesParts: part.count } };
  }

  function getPart(owner, id, revision, part, now) {
    const row = get(`SELECT * FROM health_connect_series WHERE owner=? AND id=? AND revision=?
      AND part=? AND published=1 AND expires>?`, owner, id, revision, part, now);
    return row ? read(owner, row) : null;
  }

  function prune(now) {
    run('DELETE FROM health_connect_series WHERE expires<=?', now);
    const oldParts = all('SELECT * FROM health_connect_series WHERE published=0 AND raw_until<=? LIMIT 256', now);
    for (const part of oldParts) {
      const samples = read(part.owner, part);
      const compact = { digest: hash(JSON.stringify(samples)), statistics: sampleStats(samples) };
      run('UPDATE health_connect_series SET payload=?,raw_until=NULL WHERE owner=? AND id=? AND revision=? AND part=?',
        encrypt(part.owner, 'hc_chunk', keyOf(part.id, part.revision, part.part), compact),
        part.owner, part.id, part.revision, part.part);
    }
  }

  return { put, getPart, purgeFor, prune,
    removeOwner: owner => run('DELETE FROM health_connect_series WHERE owner=?', owner),
    removePending: owner => run('DELETE FROM health_connect_series WHERE owner=? AND published=0', owner) };
}
