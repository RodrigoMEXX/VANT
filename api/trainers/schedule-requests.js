import { trackedOccurrenceAt } from './occurrence-log.js';
import { moveOccurrence } from './occurrence-schedule.js';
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
const publicRow = (row, member) => {
  const { grantId, trainerId, programmeId, version, ...detail } = row;
  return { ...detail, member: { id: member.id, name: member.name } };
};

export function scheduleRequestRoutes({ json, readBody, userById, org, perms, state, guard, supervised }) {
  const grants = (who, role) => org.get().grants.filter(g => g[role] === who && liveDirectGrant(org, userById, g));
  const allowed = (user, grant, action) => grant && user.id === grant.granteeId &&
    perms.can(user, action, { memberId: grant.memberId }, 'plans').ok;
  function coachRows(user) {
    const items = [];
    for (const grant of grants(user.id, 'granteeId')) {
      const member = userById(grant.memberId);
      if (!member || member.disabled || !supervised(member.id) || !allowed(user, grant, 'view')) continue;
      for (const row of rows(state.read(member.id))) if (row.grantId === grant.id && row.trainerId === user.id) items.push({ row, member, grant });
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
      json(res, 200, { requests: rows(state.read(user.id)).map(row => publicRow(row, user)).reverse() });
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
        const grant = grants(user.id, 'memberId').find(g => g.granteeId === day.program.src.trainerId && allowed(userById(g.granteeId), g, 'view'));
        if (!grant) fail(403, 'not-shared', 'This session has no active supervising trainer.');
        const version = day.program.src.version;
        const current = rows(S);
        const pending = current.find(r => r.status === 'pending' && r.grantId === grant.id && r.programmeId === day.program.id &&
          r.version === version && r.sourceDate === body.sourceDate && r.routineId === body.routineId);
        if (pending) {
          if (pending.targetDate === body.targetDate) return pending;
          fail(409, 'already-pending', 'A request for this session is already pending.');
        }
        if (current.filter(r => r.status === 'pending').length >= 100) fail(409, 'request-limit', 'Too many requests are pending.');
        const target = assignedDay(S, body.targetDate);
        const request = { id: 'sr_' + crypto.randomBytes(12).toString('base64url'), grantId: grant.id, trainerId: grant.granteeId,
          programmeId: day.program.id, version, sourceDate: body.sourceDate, targetDate: body.targetDate, routineId: body.routineId,
          routineName: S.routines.find(r => r.id === body.routineId)?.name || '', sameWeek: !!target && target.number === day.number,
          status: 'pending', createdAt: now };
        S.scheduleRequests = [...current.filter(r => r.status !== 'pending').slice(-200), ...current.filter(r => r.status === 'pending'), request];
        return request;
      });
      json(res, 200, { request: publicRow(row, user) });
    }),
    'GET /api/trainer/schedule-requests': guard('trainer.list', async (_req, res, user) => {
      json(res, 200, { requests: coachRows(user).map(({ row, member, grant }) => ({ ...publicRow(row, member), canApply: allowed(user, grant, 'apply') })).sort((a, b) => b.createdAt - a.createdAt) });
    }),
    'POST /api/trainer/schedule-requests/answer': guard('trainer.answer', async (req, res, user) => {
      const body = await readBody(req);
      if (typeof body?.accept !== 'boolean') fail(400, 'invalid-answer', 'An explicit decision is required.');
      const hit = coachRows(user).find(({ row }) => row.id === body.id);
      if (!hit) fail(404, 'no-request', 'No such request.');
      const { member, grant } = hit;
      if (body.accept && !allowed(user, grant, 'apply')) fail(403, 'level', 'The member has not granted plan changes.');
      const status = body.accept ? 'accepted' : 'rejected';
      const result = state.write(member.id, (S, stamp) => {
        const row = rows(S).find(r => r.id === body.id);
        if (!row || row.status !== 'pending') {
          if (row?.status === status) return row;
          fail(409, 'request-closed', 'This request has already been answered.');
        }
        if (body.accept) {
          if (!row.sameWeek) fail(409, 'outside-week', 'This request requires the trainer to replan the programme.');
          const source = validateSource(S, row, Date.now()), target = assignedDay(S, row.targetDate);
          if (!target || source.number !== target.number || source.program.id !== row.programmeId ||
            source.program.src.version !== row.version || source.program.src.trainerId !== user.id || target.ids.includes(row.routineId) ||
            completed(S, row.targetDate, row.routineId))
            fail(409, 'schedule-changed', 'The assignment has changed since this request.');
          const changes = { [row.sourceDate]: source.ids.filter(id => id !== row.routineId), [row.targetDate]: [...target.ids, row.routineId] };
          moveOccurrence(S, row.routineId, row.sourceDate, row.targetDate);
          S.supervisedSchedule = { ...S.supervisedSchedule, ...changes };
          S.dayPlan = { ...S.dayPlan };
          S.edited = { ...S.edited, supervisedSchedule: stamp };
          for (const [date, ids] of Object.entries(changes)) {
            if (ids.length <= 1) S.dayPlan[date] = ids[0] || 'rest';
            else delete S.dayPlan[date];
            S.edited['dayPlan.' + date] = stamp;
          }
        }
        row.status = status;
        row.answeredAt = Date.now();
        return row;
      });
      json(res, 200, { request: publicRow(result, member) });
    }),
  };
}
