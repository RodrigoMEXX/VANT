import { sameRecording, smartAssignments, smartCandidates, SMART_MERGE_VERSION } from './smart-merge.js';

const DAY = 86400000;
export const smartMergeSchema = `
  CREATE TABLE IF NOT EXISTS occurrence_activity_links (
    owner TEXT NOT NULL, activity TEXT NOT NULL, occurrence TEXT NOT NULL, revision TEXT NOT NULL,
    status TEXT NOT NULL, method TEXT NOT NULL, score INTEGER, coverage INTEGER, version INTEGER NOT NULL,
    created INTEGER NOT NULL, updated INTEGER NOT NULL,
    PRIMARY KEY(owner,activity,occurrence,revision)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS smart_merge_activity_active ON occurrence_activity_links(owner,activity) WHERE status='linked';
  CREATE UNIQUE INDEX IF NOT EXISTS smart_merge_occurrence_active ON occurrence_activity_links(owner,occurrence) WHERE status='linked';
  CREATE INDEX IF NOT EXISTS smart_merge_occurrence ON occurrence_activity_links(owner,occurrence);
`;

export function smartMergeStore({ all, get, run, transaction, records, enabled }) {
  const relations = owner => all('SELECT * FROM occurrence_activity_links WHERE owner=?', owner);
  function save(owner, activity, candidate, status, method, now) {
    run(`INSERT INTO occurrence_activity_links VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(owner,activity,occurrence,revision) DO UPDATE SET status=excluded.status,
        method=excluded.method, score=excluded.score, coverage=excluded.coverage, updated=excluded.updated`,
      owner, activity, candidate.occurrenceId, candidate.revisionId, status, method,
      candidate.score ?? null, candidate.coverage ?? null, SMART_MERGE_VERSION, now, now);
  }

  function group(rows, links) {
    const priority = row => (links.some(link => link.activity === row.digest && link.status === 'linked') ? 100 : 0) +
      (row.completedWorkoutId ? 20 : 0) + ['meters', 'avgHr', 'maxHr', 'kcal', 'pace'].filter(key => Number.isFinite(row[key])).length;
    const ordered = [...rows].sort((a,b) => priority(b) - priority(a) || a.digest.localeCompare(b.digest));
    const canonical = [];
    for (const row of ordered) {
      const copy = canonical.find(item => sameRecording(item, row));
      if (copy && !(priority(row) >= 100 && priority(copy) >= 100)) (copy.copies ||= []).push({ digest: row.digest, id: row.id });
      else canonical.push({ ...row, copies: [] });
    }
    return canonical;
  }

  function reconcile(owner, state, from, to, { write = true, now = Date.now() } = {}) {
    if (!enabled) return [];
    const links = relations(owner);
    const raw = records(owner, from - 2 * DAY, to + 2 * DAY);
    if (!raw) return null;
    const rows = group(raw, links);
    const uncertainCopy = (a,b) => a !== b && a.sport === b.sport && Math.abs(a.start - b.start) <= 90000 &&
      Math.min(a.end,b.end) - Math.max(a.start,b.start) >= .8 * Math.min(a.end-a.start,b.end-b.start);
    const candidates = new Map(rows.map(row => {
      const options = smartCandidates(state, row, now);
      return [row.digest, rows.some(other => uncertainCopy(row, other))
        ? options.map(option => ({ ...option, auto:false, untimed:false, uncertainCopy:true })) : options];
    }));
    const matrix = new Map();
    for (const row of rows) {
      const own = links.filter(link => (row.digest === link.activity || row.copies.some(copy => copy.digest === link.activity)));
      const match = own.find(link => link.status === 'linked');
      const allOptions = candidates.get(row.digest);
      const existing = match && allOptions.find(option => option.occurrenceId === match.occurrence && option.revisionId === match.revision);
      row.smartMerge = { status: existing ? 'linked' : match ? 'review' : 'independent',
        ...(existing && { ...existing, method: match.method }), candidates: [] };
      const options = allOptions.filter(option =>
        !own.some(link => link.occurrence === option.occurrenceId && ['unlinked','rejected','superseded'].includes(link.status)) &&
        !links.some(link => link.occurrence === option.occurrenceId && link.status === 'linked' && link.activity !== row.digest));
      row.smartMerge.candidates = options.slice(0,3);
      if (!match && options.length) {
        row.smartMerge.status = 'suggested';
        matrix.set(row.digest, options);
      }
    }
    // Conflicting evidence arriving later requests review without moving the original link.
    for (const row of rows) if (row.smartMerge.status === 'linked' && row.smartMerge.method === 'auto' &&
      rows.some(other => other !== row && other.sport === row.sport &&
        candidates.get(other.digest).some(option => option.occurrenceId === row.smartMerge.occurrenceId &&
          (option.auto || option.untimed || option.uncertainCopy) && option.score >= row.smartMerge.score - 14))) {
      row.smartMerge.status = 'review';
    }
    if (write) {
      const auto = new Map(smartAssignments(matrix));
      transaction(() => {
        const items = state?.trainingOccurrences?.items || {};
        for (const link of links) if (link.status === 'linked' &&
          (!items[link.occurrence] || items[link.occurrence].retired || items[link.occurrence].decision?.state === 'excused')) {
          run("UPDATE occurrence_activity_links SET status='superseded', updated=? WHERE owner=? AND activity=? AND occurrence=? AND revision=?",
            now, owner, link.activity, link.occurrence, link.revision);
        }
        for (const row of rows) {
          if (row.start < from || row.start > to || row.smartMerge.status !== 'suggested') continue;
          const candidate = auto.get(row.digest);
          if (candidate) {
            const method = candidate.workoutId && row.completedWorkoutId === candidate.workoutId ? 'legacy' : 'auto';
            save(owner, row.digest, candidate, 'linked', method, now);
            row.smartMerge = { ...row.smartMerge, ...candidate, status: 'linked', method };
          } else {
            for (const option of row.smartMerge.candidates) save(owner, row.digest, option, 'suggested', 'auto', now);
          }
        }
      });
    }
    return rows.filter(row => row.start >= from && row.start <= to);
  }

  function decide(owner, state, activity, change) {
    const now = Date.now();
    return transaction(() => {
      const { action, occurrenceId, revisionId } = change;
      const current = get("SELECT * FROM occurrence_activity_links WHERE owner=? AND activity=? AND status='linked'", owner, activity.digest);
      const candidate = smartCandidates(state, activity, now).find(row => row.occurrenceId === occurrenceId && row.revisionId === revisionId);
      if (action === 'unlink') {
        if (!current) return 404;
        run("UPDATE occurrence_activity_links SET status='unlinked',method='manual',updated=? WHERE owner=? AND activity=? AND status='linked'",
          now, owner, activity.digest);
        return 200;
      }
      if (!candidate) return 404;
      if (action === 'reject') {
        if (current?.occurrence === occurrenceId) return 409;
        save(owner, activity.digest, candidate, 'rejected', 'manual', now);
        return 200;
      }
      if (get("SELECT 1 FROM occurrence_activity_links WHERE owner=? AND occurrence=? AND status='linked' AND activity<>?",
        owner, occurrenceId, activity.digest)) return 409;
      const nearby = records(owner, activity.start - 90000, activity.start + 90000);
      if (!nearby) return 409;
      const duplicates = nearby.filter(row => row.digest !== activity.digest && sameRecording(row, activity));
      if (duplicates.some(row => get("SELECT 1 FROM occurrence_activity_links WHERE owner=? AND activity=? AND status='linked'",
        owner, row.digest))) return 409;
      if (current && (current.occurrence !== occurrenceId || current.revision !== revisionId)) {
        run("UPDATE occurrence_activity_links SET status='unlinked',method='manual',updated=? WHERE owner=? AND activity=? AND status='linked'",
          now, owner, activity.digest);
      }
      save(owner, activity.digest, candidate, 'linked', 'manual', now);
      return 200;
    });
  }

  return { reconcile, decide, enabled };
}
