import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { atHour, clockAt, shiftDate, validZone, weekOf } from './calendar.js';
import { adjustReadiness, classification } from './lite.js';
import { fuseAdaptiveReadiness, fuseReadiness, RECOVERY_SCORES } from './fusion.js';
import { manualSleepScore, morningPhysiology, validManualMinutes } from './physiology.js';
import { trainingFrom } from './training.js';

export const ADAPTIVE_VERSION = 'readiness-adaptive-2.0.0';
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

export function exportMorningInputs(dir, uid) {
  return Object.values(readDocument(filename(dir, uid)).morning_inputs || {});
}

const publicAdaptive = ({fingerprint,health_consent,...row})=>row;
const visibleAdaptive = (row,consent)=>!row.erased && (row.health_consent==null || row.health_consent===consent);
export function exportAdaptiveReadiness(dir, uid, consent = null) {
  return Object.values(readDocument(filename(dir,uid)).adaptive_days || {}).filter(row=>visibleAdaptive(row,consent)).map(publicAdaptive);
}
// Explicit HealthSync erasure must clear derived values in both contracts. Preserve
// training, explicit manual input, and the shared claim; never keep historical views
// whose original physiological provenance cannot be proven.
export function eraseAdaptivePhysiology(dir,uid,write) {
  const file = filename(dir,uid);
  const doc = readDocument(file);
  let changed=false;
  for (const [date,row] of Object.entries(doc.adaptive_days || {})) {
    if (row.health_consent!=null) {
      doc.adaptive_days[date]={local_date:date,revision:row.revision,erased:true};
      changed=true;
    }
  }
  for (const row of Object.values(doc.days || {})) {
    const physiology=row.physiology || {};
    const manualSleep=physiology.sleep?.source==='manual' ? physiology.sleep : null;
    const hadHealth=!!physiology.hrv || !!physiology.rhr || !!physiology.sleep && !manualSleep ||
      row.components?.hrv!=null || row.components?.rhr!=null || row.components?.sleep!=null && !manualSleep;
    const hasUnattributedViews=!!row.views?.length || row.feedback_seen_base!=null;
    if (!hadHealth && !hasUnattributedViews) continue;
    const fused=fuseReadiness({predictive:row.predicted_readiness,trainingConfidence:row.training_confidence,
      sleep:manualSleep?{score:row.components?.sleep}:null});
    Object.assign(row,{
      fused_readiness:fused.base,mode:fused.mode,components:fused.components,effective_weights:fused.effectiveWeights,
      source:fused.mode==='hybrid'&&manualSleep?'training_and_logged_sleep':fused.mode,
      confidence:fused.confidence,flags:fused.flags,missing:fused.missing,
      missing_reasons:Object.fromEntries(fused.missing.filter(key=>key!=='predictive').map(key=>[key,'unavailable'])),
      physiology:manualSleep?{sleep:manualSleep}:{},fingerprint:null,revision:(row.revision||0)+1,
      updated_at:iso(Date.now()),views:[],feedback_seen_base:null,feedback_seen_version:null,feedback_seen_revision:null,
    });
    setStatus(row,row.status==='stale'?'stale':'calibrating');
    changed=true;
  }
  if (changed) write(file,JSON.stringify(doc),0o600);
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
export function readinessStore({ dir, write, readPhysiology = () => [], adaptiveEnabled = () => false, readPhysiologyConsent = () => null }) {
  function open(athleteId, state, requestedZone, now, sharing = null) {
    const file = filename(dir, athleteId);
    const doc = readDocument(file);
    const storedDate = sharing ? Object.keys(doc.days).sort().at(-1) : null;
    const zone = validZone(state.reminder?.tz) || validZone(state.checkinReminder?.tz) ||
      validZone(requestedZone) || (storedDate && validZone(doc.days[storedDate]?.timezone));
    if (!zone) return null;
    const local = clockAt(now, zone);
    const enhanced = adaptiveEnabled(athleteId);
    const rowToday = doc.days[local.date];
    const todayZone = rowToday?.timezone || (enhanced && doc.morning_inputs?.[local.date]?.timezone) || zone;
    const todayClock = clockAt(now, todayZone);
    const todayCutoff = rowToday ? Date.parse(rowToday.evaluation_at) : atHour(local.date, 6, todayZone);
    const eligibleDate = now >= todayCutoff ? local.date : shiftDate(local.date, -1);
    // The adaptive questionnaire follows the first eligible opening for the whole day; keep the legacy morning claim window.
    const adaptiveWindow = now >= todayCutoff && todayClock.date === local.date;
    const inWindow = adaptiveWindow && todayClock.time < '12:00:00';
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

    function candidatesFor(date, timezone) {
      const through = date < shiftDate(eligibleDate, -30) ? date : eligibleDate;
      const window = timezone + '|' + through;
      if (!candidatesByZone.has(window)) {
        const samples = sharing && !readPhysiologyConsent(athleteId) ? [] : readPhysiology(athleteId, {
          zone: timezone, now, from: shiftDate(through,-59), through,
          ...(sharing ? { currentConsentOnly: true, sleepOnly: !sharing.physiology } : {}),
        });
        candidatesByZone.set(window, sharing && !sharing.physiology ? samples.filter(row => row.metric === 'sleep') : samples);
      }
      return candidatesByZone.get(window);
    }

    function morningFor(date, timezone, legacyRow = evaluate(date)) {
      const input = doc.morning_inputs?.[date];
      const allSamples = candidatesFor(date, timezone);
      const samples = allSamples.filter(row => row.metric === 'sleep');
      function night(day) {
        return morningPhysiology(samples, { athleteId, date: day, zone: timezone, now,
          firstSession: trainingFor(timezone).firstSession });
      }
      const { selected, wearableSleep, sleepObservation, dailySummaries } = morningPhysiology(allSamples, {
        athleteId,date,zone:timezone,now,firstSession:trainingFor(timezone).firstSession,
      });
      let healthSleep = !!wearableSleep;
      let sleep = { value:null, max:100, unit:'percent', source:null, method:null, duration_minutes:null, confidence:null,
        regularity:null, prior_nights:0, observed_at:null };
      const withSource = (observation, source) => ({ ...sleep, value:observation.score, source, duration_minutes:observation.duration_minutes,
        confidence:observation.coverage, method:observation.kind, observed_at:observation.observed_at });
      if (wearableSleep) sleep = withSource(wearableSleep,'wearable');
      else if (validManualMinutes(input?.sleep_minutes)) {
        const prior = Array.from({length:7},(_,i)=>shiftDate(date,-i-1)).map(day => {
          const observations = night(day);
          if (observations.wearableSleep?.duration_minutes != null) healthSleep = true;
          return observations.wearableSleep?.duration_minutes ?? doc.morning_inputs?.[day]?.sleep_minutes ?? observations.sleepObservation?.duration_minutes;
        });
        const scored = manualSleepScore(input.sleep_minutes,prior);
        sleep = {...sleep,value:scored.score,source:'manual',duration_minutes:input.sleep_minutes,
          confidence:'low',method:'sleep-duration-estimate',regularity:scored.regularity,prior_nights:scored.prior_nights,observed_at:input.sleep_recorded_at};
      } else if (sleepObservation) sleep = withSource(sleepObservation,'manual');
      const metrics = {predictive:legacyRow?.predicted_readiness,trainingConfidence:legacyRow?.training_confidence,
        hrv:selected.hrv,rhr:selected.rhr,sleep:sleep.value===null?null:{score:sleep.value,directHigh:wearableSleep?.directHigh===true},
        sleepSource:sleep.source,recovery:input?.recovery ?? null};
      const unadjusted = fuseAdaptiveReadiness(metrics);
      // Never reinterpret an absolute response as relative feedback. Historic V1 feedback
      // may inform a same-day wearable reading only when the athlete has not given an absolute answer.
      const relative = input?.relative_feedback && (input.relative_revision ?? 0) >= (input.recovery_revision ?? 0) ? input.relative_feedback : (!input?.recovery ? legacyRow?.feedback : null);
      const fused = unadjusted.mode==='wearable' && relative ? fuseAdaptiveReadiness({...metrics,feedback:relative}) : unadjusted;
      const fields = {...fused,local_date:date,timezone,algorithm_version:ADAPTIVE_VERSION,
        evaluation_at:legacyRow?.evaluation_at ?? iso(atHour(date,6,timezone)),sleep_source:sleep.source,
        input_revision:input?.revision ?? 0,
        health_consent:healthSleep || !!selected.hrv || !!selected.rhr || fused.mode==='wearable' ? readPhysiologyConsent(athleteId) ?? 'unverified' : null};
      const fingerprint = hash(fields);
      let row = doc.adaptive_days?.[date];
      if (!row || row.fingerprint!==fingerprint) {
        row = {...fields,fingerprint,revision:(row?.revision||0)+1,updated_at:iso(now)};
        (doc.adaptive_days ||= {})[date] = row;
        dirty = true;
      }
      const readiness = publicAdaptive(row);
      const pending_questions = [];
      if (sleep.value===null) pending_questions.push('sleep');
      if (fused.mode==='wearable') {
        if (!relative && !input?.recovery) pending_questions.push('relative');
      } else if (!input?.recovery) pending_questions.push('recovery');
      return {local_date:date,timezone,input_revision:input?.revision ?? 0,sleep_minutes:input?.sleep_minutes ?? null,
        sleep_recorded_at:input?.sleep_recorded_at ?? null,sleep,readiness,pending_questions,
        recovery:input?.recovery ?? null,recovery_recorded_at:input?.recovery_recorded_at ?? null,
        relative_feedback:relative ?? null,...(sharing?.physiology ? { dailySummaries } : {}),can_claim:adaptiveWindow && !state.active && pending_questions.length>0 && !legacyRow?.prompt_presented_at};
    }

    function saveMorning(body) {
      if (!enhanced) return {status:404,error:'adaptive status unavailable'};
      const { date, revision, sleep_minutes, recovery, relative_feedback, assessment_revision } = body;
      const hasSleep = Object.hasOwn(body,'sleep_minutes');
      const hasRecovery = Object.hasOwn(body,'recovery');
      const hasRelative = Object.hasOwn(body,'relative_feedback');
      if (!Number.isSafeInteger(revision) || revision < 0 || !(hasSleep || hasRecovery || hasRelative) ||
        hasSleep && !validManualMinutes(sleep_minutes) || hasRecovery && (typeof recovery !== 'string' || !Object.hasOwn(RECOVERY_SCORES,recovery)) ||
        hasRelative && (!feedbackOptions.includes(relative_feedback) || !Number.isSafeInteger(assessment_revision) || assessment_revision<1) ||
        (hasRecovery || hasSleep) && hasRelative || !hasRelative && Object.hasOwn(body,'assessment_revision') ||
        Object.keys(body).some(key=>!['date','revision','sleep_minutes','recovery','relative_feedback','assessment_revision'].includes(key))) {
        return {status:400,error:'invalid morning input'};
      }
      if (eligibleDate !== local.date || date !== local.date || todayClock.date !== date) return {status:409,error:'morning date changed'};
      const old = doc.morning_inputs?.[date];
      if (old && revision <= old.revision && (!hasSleep || old.sleep_minutes===sleep_minutes) &&
        (!hasRecovery || old.recovery===recovery) && (!hasRelative || old.relative_feedback===relative_feedback && old.assessment_revision===assessment_revision)) {
        const morning_v2 = morningFor(date,todayZone);
        save();
        return {status:200,morning_v2};
      }
      if (revision !== (old?.revision ?? 0)) return {status:409,error:'morning input changed'};
      if (hasRecovery || hasRelative) {
        const current = morningFor(date,todayZone);
        if (hasRecovery && current.readiness.mode==='wearable' || hasRelative &&
          (current.readiness.mode!=='wearable' || current.readiness.revision!==assessment_revision)) {
          save();
          return {status:409,error:'morning assessment changed'};
        }
      }
      (doc.morning_inputs ||= {})[date] = {...old,local_date:date,timezone:old?.timezone || todayZone,revision:revision+1,
        ...(hasSleep?{sleep_minutes,sleep_recorded_at:iso(now)}:{}),
        ...(hasRecovery?{recovery,recovery_recorded_at:iso(now),recovery_revision:revision+1}:{}),
        ...(hasRelative?{relative_feedback,assessment_revision,relative_recorded_at:iso(now),relative_revision:revision+1}:{})};
      dirty = true;
      const morning_v2 = morningFor(date,todayZone);
      save();
      return {status:200,morning_v2};
    }

    function claimMorning(date) {
      if (!enhanced) return {status:404,error:'adaptive status unavailable'};
      if (!adaptiveWindow || state.active || date!==local.date) return {status:200,claimed:false,morning_v2:null};
      const legacyRow = evaluate(date);
      const morning = morningFor(date,todayZone,legacyRow);
      // One durable claim shared with the legacy client, even when no score is available.
      const claimed = !!legacyRow && morning.can_claim;
      if (claimed) {
        legacyRow.prompt_presented_at = iso(now);
        dirty = true;
      }
      save();
      return {status:200,claimed,morning_v2:claimed?{...morning,can_claim:false}:null};
    }

    function evaluate(date) {
      const old = doc.days[date];
      if (date > eligibleDate) return null;
      if (old && old.algorithm_version !== VERSION) return old;
      const timezone = old?.timezone || (enhanced && doc.morning_inputs?.[date]?.timezone) || zone;
      const cutoff = old ? Date.parse(old.evaluation_at) : atHour(date, 6, timezone);
      if (cutoff > now) return null;
      const input = trainingFor(timezone);
      const week = weekOf(date);
      const reference = referenceFor(input, week, timezone);
      const lite = input.evaluate(date, cutoff, reference);
      candidates = candidatesFor(date, timezone);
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
      if (dirty && !sharing) write(file, JSON.stringify(doc), 0o600);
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
      // Live Demand follows the declared zone, even when a preference changes across a midnight.
      const demandDate = clockAt(now, todayZone).date;
      const demandV2 = enhanced ? input.residualDemand(demandDate, now, referenceFor(input, weekOf(demandDate), todayZone)) : null;
      const morning = enhanced && eligibleDate === local.date && todayClock.date === local.date ? morningFor(local.date,todayZone,current) : null;
      save();
      return { demand, ...(enhanced ? { demand_v2: demandV2, morning_v2: morning } : {}), current: publicSnapshot(current), previous: publicSnapshot(previous), local_date: local.date, timezone: todayZone,
        can_claim: inWindow && !state.active && current?.fused_readiness != null && !current.feedback && !current.prompt_presented_at };
    }

    function history(end, count) {
      const rows = [];
      for (let i = count - 1; i >= 0; i--) {
        const row = evaluate(shiftDate(end, -i));
        if (row) rows.push(publicSnapshot(row));
      }
      save();
      const adaptive = enhanced ? Object.values(doc.adaptive_days || {}).filter(row=>row.local_date<=end && row.local_date>=shiftDate(end,-count+1))
        .filter(row=>visibleAdaptive(row,readPhysiologyConsent(athleteId))).sort((a,b)=>b.local_date.localeCompare(a.local_date)).map(publicAdaptive) : null;
      return { snapshots: rows.reverse(), summary: readinessSummary(rows), ...(enhanced?{adaptive_snapshots:adaptive}:{}) };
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

    function sharedStatus() {
      if (!enhanced) return null;
      const missing = { status: 'missing' };
      const band = { optimal: 'high', favorable: 'high', moderate: 'moderate', low: 'low' };
      const date = local.date;
      const morning = date === eligibleDate && todayClock.date === date ? morningFor(date, todayZone) : null;
      const score = morning?.readiness.score;
      const sleepMinutes = morning?.sleep.duration_minutes ?? null;
      const metrics = {
        sleep: Number.isFinite(morning?.sleep.value) ? { value: morning.sleep.value } : missing,
        readiness: Number.isFinite(score) ? { value: score, band: band[morning.readiness.classification],
          confidence: morning.readiness.confidence, status: ['low','none'].includes(morning.readiness.confidence) ? 'partial' : 'ready' } : missing,
        demand: missing,
      };
      if (!sharing.includeHistory) return { metrics };
      const days = Array.from({ length: 7 }, (_, i) => {
        const day = shiftDate(date, i - 6);
        const row = day === date ? morning : morningFor(day, doc.days[day]?.timezone || doc.morning_inputs?.[day]?.timezone || zone);
        return { date: day, sleepMinutes: row?.sleep.duration_minutes ?? null };
      });
      const input = trainingFor(todayZone);
      const demandDate = clockAt(now, todayZone).date;
      const week = weekOf(demandDate);
      const demand = input.residualDemand(demandDate, now, referenceFor(input, week, todayZone));
      if (demandDate === date && Number.isFinite(demand.value)) {
        metrics.demand = { value: demand.value, max: demand.max, unit: demand.unit, status: demand.status, incomplete: demand.incomplete };
      }
      return { date, evaluatedAt: morning?.readiness.evaluation_at ?? null, metrics, sleepMinutes, days,
        ...(sharing.physiology ? { physiology: {
          hrvMs: morning?.dailySummaries.hrv ?? null, restingHeartRateBpm: morning?.dailySummaries.rhr ?? null,
        } } : {}) };
    }

    return { today, history, claim, respond, saveMorning, claimMorning, eligibleDate, sharedStatus };
  }

  return { open, coachStatus: (athleteId, state, options) =>
    open(athleteId, state || {}, null, options.now, options)?.sharedStatus() ?? null };
}

function setStatus(row, unavailableStatus) {
  row.final_readiness = adjustReadiness(row.fused_readiness, row.feedback);
  row.classification = classification(row.final_readiness);
  row.status = row.final_readiness === null ? unavailableStatus : row.feedback === null ? 'estimated' : 'adjusted';
}
