import { consentCurrent, currentConsent } from '../consent.js';
import { adherenceCoverageForRange } from './adherence.js';
import { GRACE_DAYS } from './occurrence-log.js';
import { addDays } from './projections.js';
import { liveDirectGrant } from './supervised.js';

const KIND = 'coachStatusQA';
const ID = /^(?!all$)[A-Za-z0-9_-]{1,64}$/i;
const BASE_SCOPES = ['plans', 'workouts', 'metrics'];
const NOT_FOUND = { code: 'not-found', error: 'Coach Status unavailable' };

function reportingRange(now) {
  // Allow for UTC-12 and the engine's strict deadline < local date check.
  const to = addDays(new Date(now).toISOString().slice(0, 10), -GRACE_DAYS - 2);
  return { from: addDays(to, -6), to };
}

export function coachStatusCohort(env) {
  const coachId = env?.VANT_COACH_STATUS_QA_COACH;
  const ids = typeof env?.VANT_COACH_STATUS_QA_ATHLETES === 'string' ? env.VANT_COACH_STATUS_QA_ATHLETES.split(',').map(s => s.trim()) : [];
  const athletes = new Set(ids);
  const configured = env?.VANT_COACH_STATUS_QA === '1' &&
    env.RAILWAY_ENVIRONMENT_NAME === 'vant-002-staging' &&
    env.RAILWAY_ENVIRONMENT_ID === 'd8b088b9-7f97-4280-b982-05ee9061384d' &&
    env.RAILWAY_PROJECT_ID === '851393d6-749f-4a22-af6e-8ea2ee8d057f' &&
    env.RAILWAY_SERVICE_ID === '4ebf53b0-f439-48ca-88d7-70c65c3148b2' &&
    typeof coachId === 'string' && ID.test(coachId) && ids.length === 5 &&
    athletes.size === ids.length && ids.every(id => ID.test(id) && id !== coachId);
  return { coachId, allowed: memberId => configured && athletes.has(memberId) };
}

export function createCoachStatus(options, { org, perms, userById, helpers, json, readBody, log }) {
  const { coachId, allowed } = coachStatusCohort(options?.env);
  const secure = req => options?.secure?.(req) === true;
  const signedIn = (req, actor) => options?.session?.(req)?.id === actor.id;

  function direct(grant, actorId, memberId) {
    if (actorId !== coachId || !allowed(memberId) ||
        grant?.memberId !== memberId || grant.granteeId !== coachId ||
        !grant.consentId || grant.offerUntil != null || helpers.pausedWhy(grant) ||
        !liveDirectGrant(org, userById, grant) || !userById(memberId) || userById(memberId).disabled ||
        (helpers.managed && !helpers.managed.visibleGrant(grant))) return false;
    return true;
  }

  function underlyingConsent(grant) {
    return org.get().consents.some(row => row.id === grant.consentId && row.memberId === grant.memberId &&
      row.subjectId === grant.id && row.revokedAt === null &&
      ['trainer', 'managedTrainer', 'edaTraining'].includes(row.kind));
  }

  const recordFor = grant => org.get().consents.findLast(row => row.kind === KIND && row.subjectId === grant.id);
  function scopesFor(grant, record) {
    const status = record?.memberId === grant.memberId && record.coachId === grant.granteeId &&
      record.grantConsentId === grant.consentId && record.revokedAt === null &&
      consentCurrent(KIND, record) && record.scopes?.status === true;
    return { status, physiology: status && record.scopes.physiology === true };
  }

  const trainingAllowed = (actor, grant) => BASE_SCOPES.every(category => {
    const permission = perms.can(actor, 'view', { memberId: grant.memberId }, category);
    return permission.ok && permission.via === grant.id;
  });

  function memberGrant(req, actor, memberId, candidate) {
    if (!secure(req) || actor.id !== coachId || !allowed(memberId) || !signedIn(req, actor)) return null;
    const grants = candidate ? [candidate] : org.get().grants;
    return grants.find(grant => direct(grant, actor.id, memberId) && underlyingConsent(grant) &&
      scopesFor(grant, recordFor(grant)).status && trainingAllowed(actor, grant)) ?? null;
  }

  function project(req, actor, grant, state, includeHistory, now) {
    const scopes = scopesFor(grant, recordFor(grant));
    const projection = options.read(grant.memberId, state, { now, physiology: scopes.physiology, includeHistory });
    // The existing dashboard route logs access under its authorized training scopes.
    // Do not persist any additional derived-health reads or measurements here.
    return projection;
  }

  function adherence(actor, grant, state, now) {
    if (!trainingAllowed(actor, grant)) return null;
    const range = reportingRange(now);
    const result = adherenceCoverageForRange(state, { ...range, trainerId: actor.id, now });
    return { range, ...result };
  }

  const canExpand = grant => direct(grant, coachId, grant.memberId) && underlyingConsent(grant) &&
    trainingAllowed(userById(coachId), grant);
  const response = grant => {
    const record = recordFor(grant);
    return { grantId: grant.id, coachId: grant.granteeId, coachName: userById(grant.granteeId)?.name || '',
      scopes: scopesFor(grant, record), canExpand: canExpand(grant), revision: record?.id ?? null, consent: currentConsent(KIND) };
  };
  const send = (res, status, data) => json(res, status, data, { 'Cache-Control': 'private, no-store' });
  const route = (write, fn) => helpers.guard(write ? 'sharing.write' : 'sharing.read', async (req, res, actor) => {
    if (!secure(req) || !allowed(actor.id)) return send(res, 404, NOT_FOUND);
    if (!signedIn(req, actor)) return send(res, 401, { error: 'not signed in' });
    const body = write ? await readBody(req, 4096) : null;
    if (write && !signedIn(req, actor)) return send(res, 401, { error: 'not signed in' });
    if (write && (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => !['grantId', 'coachId', 'status', 'physiology', 'consent', 'revision', 'lang'].includes(key)) ||
        typeof body.status !== 'boolean' || typeof body.physiology !== 'boolean' || (body.physiology && !body.status))) {
      return send(res, 400, { code: 'invalid-scopes', error: 'Choose the scopes to share' });
    }
    const grantId = write ? body.grantId : new URL(req.url, 'http://local').searchParams.get('grantId');
    const grant = typeof grantId === 'string' ? org.grant(grantId) : null;
    // Own active grant is readable even if paused. Reducing previously granted
    // scopes is always permitted; extending them requires live eligible access.
    if (grant?.kind !== 'trainer' || grant.status !== 'active' || grant.memberId !== actor.id ||
        grant.granteeId !== coachId || (write && body.coachId !== grant.granteeId)) return send(res, 404, NOT_FOUND);
    const previous = scopesFor(grant, recordFor(grant));
    const reducing = !write || ((!body.status || previous.status) && (!body.physiology || previous.physiology));
    if (!reducing && !canExpand(grant)) return send(res, 404, NOT_FOUND);
    return fn(req, res, actor, grant, body);
  });

  return { memberGrant, project, adherence, routes: {
    'GET /api/sharing/coach-status': route(false, (_req, res, _actor, grant) => send(res, 200, response(grant))),
    'PUT /api/sharing/coach-status': route(true, (_req, res, actor, grant, body) => {
      if (body.status && !consentCurrent(KIND, body.consent)) return send(res, 409, { code: 'consent-changed', ...response(grant) });
      org.setCoachStatusConsent({ grantId: grant.id, memberId: actor.id, coachId, revision: body.revision,
        scopes: { status: body.status, physiology: body.physiology }, lang: body.lang });
      log.append(actor.id, { ev: body.status ? 'coach-status.update' : 'coach-status.revoke',
        actor: { kind: 'self', id: actor.id, name: actor.name }, grantId: grant.id });
      return send(res, 200, response(grant));
    }),
  } };
}

export function coachTeam(rows, now) {
  if (!rows.length) return null;
  const distribution = { favorable: 0, moderate: 0, low: 0, uncertain: 0, noData: 0 };
  let permission = 0, covered = 0, completed = 0, eligible = 0;
  for (const { status, adherence } of rows) {
    const readiness = status?.metrics?.readiness;
    const band = readiness?.band;
    distribution[Number.isFinite(readiness?.value) && readiness.status === 'partial' ? 'uncertain' :
      band === 'high' ? 'favorable' : band === 'moderate' || band === 'low' ? band : 'noData']++;
    if (!adherence) continue;
    permission++;
    if (!['available', 'empty'].includes(adherence.coverage.status)) continue;
    covered++;
    completed += adherence.summary.adherence.completed;
    eligible += adherence.summary.adherence.eligible;
  }
  const complete = covered === rows.length;
  return {
    readiness: { distribution, denominator: rows.length, assessed: rows.length - distribution.noData },
    adherence: { ...reportingRange(now), denominator: rows.length,
      permitted: permission, covered, completed: complete ? completed : null, eligible: complete ? eligible : null,
      percent: complete && eligible ? Math.round(1000 * completed / eligible) / 10 : null },
  };
}
