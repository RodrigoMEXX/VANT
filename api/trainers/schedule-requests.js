import { trackedOccurrenceAt } from './occurrence-log.js';
import { prepareOccurrenceMoves } from './occurrence-schedule.js';
import crypto from 'node:crypto';
import { OrgError } from './org-store.js';
import { memberISODate } from './ops.js';
import { assignedDay, liveDirectGrant, validDate } from './supervised.js';

const fail = (status, code, message) => { throw new OrgError(status, code, message); };
const rows = S => Array.isArray(S?.scheduleRequests) ? S.scheduleRequests : [];
const completed = (S, date, id) => {
  const tracked = trackedOccurrenceAt(S, date, id);
  return tracked ? !!tracked.workoutId : (S.workouts || []).some(w => (w?.scheduledDate || w?.d) === date &&
    (w.routineId === id || w.routineIds?.includes(id) || w.entries?.some(e => e?.rid === id)));
};
const runReference = S => {
  const run = S?.programme;
  return run?.occurrenceRun || JSON.stringify([run?.id, run?.startsOn, run?.startedOn]);
};
const reasons = {
  'target-past': 'The requested date has passed.',
  'schedule-changed': 'The assignment has changed since this request.',
  'connection-changed': 'The supervising trainer connection has changed.',
  'outside-week': 'This request requires the trainer to replan the programme.',
  'active-session': 'The athlete is training. Wait until the workout finishes.',
};
const terminal = status => status === 'expired' || status === 'superseded';

// A read-only projection. Expiration follows the member's local date, not the coach's or UTC.
// Legacy requests lack run/occurrence references; use their existing grant/programme/version checks.
function requestEligibility(S, row, now, connected, active = false) {
  if (row.status !== 'pending') return { status: row.status, reason: row.closeReason || null };
  if (!connected) return { status: 'superseded', reason: 'connection-changed' };
  if (!validDate(row.sourceDate) || !validDate(row.targetDate) || row.sourceDate === row.targetDate)
    return { status: 'superseded', reason: 'schedule-changed' };
  if (row.targetDate < memberISODate(S, now)) return { status: 'expired', reason: 'target-past' };
  const source = assignedDay(S, row.sourceDate);
  const occurrence = trackedOccurrenceAt(S, row.sourceDate, row.routineId);
  if (!source || !source.ids.includes(row.routineId) || completed(S, row.sourceDate, row.routineId) ||
    source.program.id !== row.programmeId || source.program.src.version !== row.version ||
    source.program.src.trainerId !== row.trainerId || (row.runRef && row.runRef !== runReference(S)) ||
    (row.occurrenceId && row.occurrenceId !== occurrence?.id))
    return { status: 'superseded', reason: 'schedule-changed' };
  if (!row.sameWeek) return { status: 'pending', reason: 'outside-week' };
  const target = assignedDay(S, row.targetDate);
  if (!target || source.number !== target.number || target.ids.includes(row.routineId) || completed(S, row.targetDate, row.routineId))
    return { status: 'superseded', reason: 'schedule-changed' };
  const inProgress = S.active?.routineId === row.routineId || S.active?.routineIds?.includes(row.routineId);
  return { status: 'pending', reason: active || inProgress ? 'active-session' : null };
}
const publicRow = (row, member, eligibility = { status: row.status, reason: row.closeReason || null }) => {
  const { grantId, trainerId, programmeId, version, runRef, occurrenceId, closeReason, ...detail } = row;
  return { ...detail, ...eligibility, member: { id: member.id, name: member.name } };
};
function closeStale(row, eligibility, now) {
  row.status = eligibility.status;
  row.closeReason = eligibility.reason;
  row.answeredAt = now;
}

export function scheduleRequestRoutes({ json, readBody, userById, org, perms, state, guard, supervised, liveWorkout = () => false }) {
  const grants = (who, role) => org.get().grants.filter(g => g[role] === who && liveDirectGrant(org, userById, g));
  const allowed = (user, grant, action) => {
    if (!user || !grant?.id || user.id !== grant.granteeId) return false;
    const permission = perms.can(user, action, { memberId: grant.memberId }, 'plans');
    return permission.ok && permission.via === grant.id;
  };
  const memberGrants = memberId => supervised(memberId) ? grants(memberId, 'memberId') : [];
  const connected = (row, currentGrants) => currentGrants.some(g => g.id === row.grantId && g.granteeId === row.trainerId && allowed(userById(g.granteeId), g, 'view'));
  function coachRows(user) {
    const items = [];
    for (const grant of grants(user.id, 'granteeId')) {
      const member = userById(grant.memberId);
      if (!member || member.disabled || !supervised(member.id) || !allowed(user, grant, 'view')) continue;
      const S = state.read(member.id);
      for (const row of rows(S)) if (row.grantId === grant.id && row.trainerId === user.id) items.push({ row, member, grant, S });
    }
    return items;
  }
  function validateSource(S, row, now) {
    const day = assignedDay(S, row.sourceDate);
    if (!day || !day.ids.includes(row.routineId) || completed(S, row.sourceDate, row.routineId))
      fail(409, 'schedule-changed', 'The prescribed session is no longer available on that date.');
    if (row.targetDate < memberISODate(S, now)) fail(409, 'target-past', 'Choose today or a future date.');
    return day;
  }
  return {
    'GET /api/sharing/schedule-requests': guard('sharing.read', async (_req, res, user) => {
      const S = state.read(user.id), now = Date.now(), currentGrants = memberGrants(user.id);
      json(res, 200, { requests: rows(S).map(row => publicRow(row, user, requestEligibility(S, row, now, connected(row, currentGrants)))).reverse() });
    }),
    'POST /api/sharing/schedule-request': guard('sharing.write', async (req, res, user) => {
      const body = await readBody(req);
      if (!supervised(user.id)) fail(403, 'not-supervised', 'This profile has no supervising trainer.');
      if (!validDate(body?.sourceDate) || !validDate(body.targetDate) || body.sourceDate === body.targetDate ||
        typeof body.routineId !== 'string' || !body.routineId || body.routineId.length > 120)
        fail(400, 'invalid-schedule-request', 'Choose a prescribed session and two different valid dates.');
      const row = state.write(user.id, S => {
        const now = Date.now();
        const day = validateSource(S, body, now);
        const currentGrants = memberGrants(user.id);
        const grant = currentGrants.find(g => g.granteeId === day.program.src.trainerId && allowed(userById(g.granteeId), g, 'view'));
        if (!grant) fail(403, 'not-shared', 'This session has no active supervising trainer.');
        const version = day.program.src.version;
        const target = assignedDay(S, body.targetDate);
        if (target && (target.ids.includes(body.routineId) || completed(S, body.targetDate, body.routineId)))
          fail(409, 'schedule-changed', reasons['schedule-changed']);
        const current = rows(S);
        // Only this member's authorized state changes here. Terminal requests do not block
        // a fresh request or consume the pending quota, and their original dates are retained.
        for (const row of current) if (row.status === 'pending') {
          const eligibility = requestEligibility(S, row, now, connected(row, currentGrants));
          if (terminal(eligibility.status)) closeStale(row, eligibility, now);
        }
        const pending = current.find(r => r.status === 'pending' && r.grantId === grant.id && r.programmeId === day.program.id &&
          r.version === version && r.sourceDate === body.sourceDate && r.routineId === body.routineId);
        if (pending) {
          if (pending.targetDate === body.targetDate) return pending;
          fail(409, 'already-pending', 'A request for this session is already pending.');
        }
        if (current.filter(r => r.status === 'pending').length >= 100) fail(409, 'request-limit', 'Too many requests are pending.');
        const occurrence = trackedOccurrenceAt(S, body.sourceDate, body.routineId);
        const request = { id: 'sr_' + crypto.randomBytes(12).toString('base64url'), grantId: grant.id, trainerId: grant.granteeId,
          programmeId: day.program.id, version, sourceDate: body.sourceDate, targetDate: body.targetDate, routineId: body.routineId,
          runRef: runReference(S), ...(occurrence ? { occurrenceId: occurrence.id } : {}),
          routineName: S.routines.find(r => r.id === body.routineId)?.name || '', sameWeek: !!target && target.number === day.number,
          status: 'pending', createdAt: now };
        S.scheduleRequests = [...current.filter(r => r.status !== 'pending').slice(-200), ...current.filter(r => r.status === 'pending'), request];
        return request;
      });
      json(res, 200, { request: publicRow(row, user) });
    }),
    'GET /api/trainer/schedule-requests': guard('trainer.list', async (_req, res, user) => {
      const now = Date.now();
      json(res, 200, { requests: coachRows(user).map(({ row, member, grant, S }) => {
        const eligibility = requestEligibility(S, row, now, true, !!liveWorkout(member.id));
        return { ...publicRow(row, member, eligibility), canApply: eligibility.status === 'pending' && !eligibility.reason && allowed(user, grant, 'apply'),
          canReplan: eligibility.status === 'pending' && eligibility.reason === 'outside-week' && allowed(user, grant, 'apply'),
          needsClosure: row.status === 'pending' && terminal(eligibility.status) };
      }).sort((a, b) => b.createdAt - a.createdAt) });
    }),
    'POST /api/trainer/schedule-requests/answer': guard('trainer.answer', async (req, res, user) => {
      const body = await readBody(req);
      if (typeof body?.accept !== 'boolean') fail(400, 'invalid-answer', 'An explicit decision is required.');
      const hit = coachRows(user).find(({ row }) => row.id === body.id);
      if (!hit) fail(404, 'no-request', 'No such request.');
      const { member, grant } = hit;
      if (body.accept && !allowed(user, grant, 'apply')) fail(403, 'level', 'The member has not granted plan changes.');
      let unchanged = false;
      const result = state.write(member.id, (S, stamp) => {
        const row = rows(S).find(r => r.id === body.id && r.grantId === grant.id && r.trainerId === user.id);
        // Re-check current permission/connection inside the atomic state write as well.
        const currentGrant = memberGrants(member.id).find(g => g.id === grant.id && g.granteeId === user.id);
        if (!row || !allowed(user, currentGrant, 'view')) fail(404, 'no-request', 'No such request.');
        if (body.accept && !allowed(user, currentGrant, 'apply')) fail(403, 'level', 'The member has not granted plan changes.');
        if (row.status !== 'pending') {
          if (body.accept ? row.status === 'accepted' : row.status === 'rejected' || terminal(row.status)) {
            unchanged = true;
            return row;
          }
          fail(409, 'request-closed', 'This request has already been answered.');
        }
        const now = Date.now();
        const eligibility = requestEligibility(S, row, now, true, !!liveWorkout(member.id));
        if (body.accept && eligibility.reason) fail(409, eligibility.reason, reasons[eligibility.reason]);
        if (!body.accept && terminal(eligibility.status)) {
          closeStale(row, eligibility, now);
          return row;
        }
        if (body.accept) {
          const source = assignedDay(S, row.sourceDate), target = assignedDay(S, row.targetDate);
          const changes = { [row.sourceDate]: source.ids.filter(id => id !== row.routineId), [row.targetDate]: [...target.ids, row.routineId] };
          const move = prepareOccurrenceMoves(S, [{ id: row.routineId, date: row.sourceDate, target: row.targetDate }]);
          if (!move) fail(409, 'schedule-changed', reasons['schedule-changed']);
          move();
          S.supervisedSchedule = { ...S.supervisedSchedule, ...changes };
          S.dayPlan = { ...S.dayPlan };
          S.edited = { ...S.edited, supervisedSchedule: stamp };
          for (const [date, ids] of Object.entries(changes)) {
            if (ids.length <= 1) S.dayPlan[date] = ids[0] || 'rest';
            else delete S.dayPlan[date];
            S.edited['dayPlan.' + date] = stamp;
          }
        }
        row.status = body.accept ? 'accepted' : 'rejected';
        row.answeredAt = now;
        return row;
      }, { skipIf: () => unchanged });
      json(res, 200, { request: publicRow(result, member) });
    }),
  };
}
