import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atHour, clockAt, shiftDate, validZone, weekOf } from './calendar.js';
import { adjustReadiness, classification } from './lite.js';
import { fuseReadiness } from './fusion.js';
import { morningPhysiology } from './physiology.js';
import { trainingFrom } from './training.js';

export const VERSION = 'readiness-adaptive-1.1.0';
export const feedbackOptions = ['better', 'same', 'worse'];
const filename = (dir, uid) => path.join(dir, 'readiness-' + createHash('sha256').update(uid).digest('hex') + '.json');
const iso = time => new Date(time).toISOString();
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function readDocument(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { days: {}, weeks: {} };
  }
}

export function coachReadiness(dir, uid, through) {
  const { days } = readDocument(filename(dir, uid));
  return Object.keys(days).filter(date => date <= through).sort().slice(-7).reverse().map(date => {
    const row = days[date];
    // The existing metrics grant covers training summaries. Subjective feedback and
    // physiological scores are outside that grant.
    return { date, score: row.predicted_readiness, confidence: row.training_confidence };
  });
}

export function exportReadiness(dir, uid) {
  const { days } = readDocument(filename(dir, uid));
  return Object.values(days).map(publicSnapshot);
}

export function removeReadiness(dir, uid) {
  fs.rmSync(filename(dir, uid), { force: true });
}

export function publicSnapshot(row) {
  if (!row) return null;
  const { fingerprint, views, training_loads, physiology, ...publicFields } = row;
  const sources = Object.fromEntries(Object.entries(physiology).map(([key, { provider, method, protocol, source, coverage }]) =>
    [key, { provider, method, protocol, source, coverage }]));
  return { ...publicFields, sources };
}

export function readinessSummary(rows) {
  const valid = rows.filter(row => row.final_readiness !== null);
  return {
    days: rows.length, valid_days: valid.length,
    average: valid.length ? valid.reduce((sum, row) => sum + row.final_readiness, 0) / valid.length : null,
  };
}

// Like the existing account state, this uses synchronous read/modify/durable rename in the
// single API process. The claim and its write contain no await point.
export function readinessStore({ dir, write, readPhysiology = () => [], adaptiveEnabled = () => false }) {
  function open(athleteId, state, requestedZone, now) {
    const file = filename(dir, athleteId);
    const doc = readDocument(file);
    const zone = validZone(state.reminder?.tz) || validZone(state.checkinReminder?.tz) || validZone(requestedZone);
    if (!zone) return null;
    const local = clockAt(now, zone);
    const rowToday = doc.days[local.date];
    const todayZone = rowToday?.timezone || zone;
    const todayClock = clockAt(now, todayZone);
    const todayCutoff = rowToday ? Date.parse(rowToday.evaluation_at) : atHour(local.date, 6, zone);
    const eligibleDate = now >= todayCutoff ? local.date : shiftDate(local.date, -1);
    const inWindow = now >= todayCutoff && todayClock.date === local.date && todayClock.time < '12:00:00';
    const training = new Map();
    let dirty = false;
    let candidates;
    const candidatesByZone = new Map();

    function trainingFor(timezone) {
      if (!training.has(timezone)) training.set(timezone, trainingFrom(state, timezone));
      return training.get(timezone);
    }

    function referenceFor(input, week, timezone) {
      if (!doc.weeks[week]) {
        const past = Object.keys(doc.weeks).filter(key => key < week && !doc.weeks[key].provisional).sort().at(-1);
        let ref = input.weekly(week, doc.weeks[past]?.k);
        if (ref.stale || ref.provisional) {
          const recovered = input.recoverReference(week, past, doc.weeks);
          if (recovered) {
            doc.weeks[recovered.monday] = { ...recovered.ref, timezone, version: VERSION };
            ref = { k: recovered.ref.k, provisional: false, stale: true };
          }
        }
        doc.weeks[week] = { ...ref, timezone, version: VERSION };
        dirty = true;
      }
      return doc.weeks[week];
    }

    function evaluate(date) {
      const old = doc.days[date];
      if (date > eligibleDate) return null;
      if (old && old.algorithm_version !== VERSION) return old;
      const timezone = old?.timezone || zone;
      const cutoff = old ? Date.parse(old.evaluation_at) : atHour(date, 6, timezone);
      if (cutoff > now) return null;
      const input = trainingFor(timezone);
      const week = weekOf(date);
      const reference = referenceFor(input, week, timezone);
      const lite = input.evaluate(date, cutoff, reference);
      const through = date < shiftDate(eligibleDate, -30) ? date : eligibleDate;
      const window = timezone + '|' + through;
      if (!candidatesByZone.has(window)) {
        candidatesByZone.set(window, readPhysiology(athleteId, {
          zone: timezone, now, from: shiftDate(through, -59), through,
        }));
      }
      candidates = candidatesByZone.get(window);
      const { selected, provenance, missing } = morningPhysiology(candidates, {
        athleteId, date, zone: timezone, now, firstSession: input.firstSession,
      });
      const fused = fuseReadiness({ predictive: lite.score, trainingConfidence: lite.confidence, ...selected });
      const fingerprint = hash([lite, fused, provenance, missing]);
      if (old?.fingerprint === fingerprint) return old;
      const revision = (old?.revision || 0) + 1;
      const row = {
        local_date: date, timezone, evaluation_at: iso(cutoff),
        algorithm_version: VERSION, reference_load: reference.k,
        reference_provisional: reference.provisional, reference_stale: reference.stale,
        residual_fatigue: lite.fatigue, predicted_readiness: fused.predicted, fused_readiness: fused.base,
        mode: fused.mode, components: fused.components, effective_weights: fused.effectiveWeights,
        source: fused.mode === 'hybrid' && provenance.sleep?.source === 'manual' && !provenance.hrv && !provenance.rhr
          ? 'training_and_logged_sleep' : fused.mode,
        confidence: fused.confidence, training_confidence: lite.confidence, resolved_days_7: lite.resolvedDays,
        training_estimated: lite.loads.some(load => load.source !== 'reported'),
        flags: fused.flags, missing: fused.missing, missing_reasons: missing,
        revision, fingerprint, computed_at: iso(now), updated_at: iso(now),
        training_loads: lite.loads, physiology: provenance,
        prompt_presented_at: old?.prompt_presented_at ?? null,
        feedback: old?.feedback ?? null, feedback_at: old?.feedback_at ?? null, feedback_revision: old?.feedback_revision ?? 0,
        feedback_seen_base: old?.feedback_seen_base ?? null, feedback_seen_version: old?.feedback_seen_version ?? null,
        feedback_seen_revision: old?.feedback_seen_revision ?? null,
        views: [...(old?.views || []), { revision, base: fused.base }].slice(-32),
      };
      setStatus(row, lite.status);
      doc.days[date] = row;
      dirty = true;
      return row;
    }

    function save() {
      if (dirty) write(file, JSON.stringify(doc), 0o600);
      dirty = false;
    }

    function today() {
      const current = evaluate(eligibleDate);
      let previous = null;
      if (current?.final_readiness == null && (current?.status === 'stale' || candidates?.length || Object.keys(doc.days).some(date => date < eligibleDate))) {
        // Find yesterday's score even if Home wasn't opened. Older stored values are already dated.
        for (let i = 1; i <= 14 && !previous; i++) {
          const candidate = evaluate(shiftDate(eligibleDate, -i));
          if (candidate?.final_readiness != null) previous = candidate;
        }
        if (!previous) {
          const prior = Object.keys(doc.days).filter(date => date < eligibleDate && doc.days[date].final_readiness !== null).sort().reverse();
          for (const date of prior.slice(0, 7)) {
            const candidate = evaluate(date);
            if (candidate?.final_readiness != null) { previous = candidate; break; }
          }
        }
      }
      const input = trainingFor(todayZone);
      const week = weekOf(local.date);
      const demand = input.recentDemand(local.date, now, doc.weeks[week] ?? input.weekly(week));
      const enhanced = adaptiveEnabled(athleteId);
      // Live Demand follows the declared zone, even when a preference changes across a midnight.
      const demandDate = clockAt(now, todayZone).date;
      const demandV2 = enhanced ? input.residualDemand(demandDate, now, referenceFor(input, weekOf(demandDate), todayZone)) : null;
      save();
      return { demand, ...(enhanced ? { demand_v2: demandV2 } : {}), current: publicSnapshot(current), previous: publicSnapshot(previous), local_date: local.date, timezone: todayZone,
        can_claim: inWindow && !state.active && current?.fused_readiness != null && !current.feedback && !current.prompt_presented_at };
    }

    function history(end, count) {
      const rows = [];
      for (let i = count - 1; i >= 0; i--) {
        const row = evaluate(shiftDate(end, -i));
        if (row) rows.push(publicSnapshot(row));
      }
      save();
      return { snapshots: rows.reverse(), summary: readinessSummary(rows) };
    }

    function claim(date) {
      const row = inWindow && !state.active && date === local.date ? evaluate(date) : null;
      const claimed = row?.fused_readiness != null && !row.feedback && !row.prompt_presented_at;
      if (claimed) {
        row.prompt_presented_at = iso(now);
        dirty = true;
      }
      save();
      return { claimed, snapshot: claimed ? publicSnapshot(row) : null };
    }

    function respond({ date, feedback, revision, feedback_revision = 0 }) {
      const row = eligibleDate === local.date && date === local.date ? evaluate(date) : null;
      const seen = row?.views.find(view => view.revision === revision);
      if (row?.fused_readiness == null || seen?.base == null) {
        save();
        return null;
      }
      if (row.feedback === feedback && row.feedback_seen_revision === revision) {
        save();
        return publicSnapshot(row);
      }
      if (feedback_revision !== (row.feedback_revision ?? 0)) {
        save();
        return null;
      }
      row.feedback = feedback;
      row.feedback_at = iso(now);
      row.feedback_revision = feedback_revision + 1;
      row.feedback_seen_base = seen.base;
      row.feedback_seen_version = row.algorithm_version;
      row.feedback_seen_revision = revision;
      row.updated_at = iso(now);
      setStatus(row, row.status);
      dirty = true;
      save();
      return publicSnapshot(row);
    }

    return { today, history, claim, respond, eligibleDate };
  }

  return { open };
}

function setStatus(row, unavailableStatus) {
  row.final_readiness = adjustReadiness(row.fused_readiness, row.feedback);
  row.classification = classification(row.final_readiness);
  row.status = row.final_readiness === null ? unavailableStatus : row.feedback === null ? 'estimated' : 'adjusted';
}
