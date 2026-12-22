import { validDate } from './calendar.js';
import { feedbackOptions } from './store.js';

export function readinessRoutes({ json, readBody, readSession, readState, store, allowed = () => true, now = Date.now }) {
  const send = (res, code, data) => json(res, code, data, { 'Cache-Control': 'private, no-store' });
  const route = (handler, write = false) => async (req, res) => {
    if (!readSession(req)) return send(res, 401, { error: 'not signed in' });
    const body = write ? await readBody(req, 4096) : null;
    const user = readSession(req);
    if (!user) return send(res, 401, { error: 'not signed in' });
    if (!allowed(user)) return send(res, 403, { error: 'profile unavailable' });
    if (write && (!body || typeof body !== 'object' || Array.isArray(body))) return send(res,400,{ error:'invalid request body' });
    const query = new URL(req.url, 'http://localhost').searchParams;
    if (query.has('athlete_id') || body && ('athlete_id' in body || 'userId' in body)) {
      return send(res, 403, { error: 'readiness is managed by the athlete' });
    }
    try {
      const tx = store.open(user.id, readState(user.id) || {}, query.get('timezone'), now());
      if (!tx) return send(res, 400, { error: 'valid timezone required' });
      return handler(tx, query, body, (status, data) => send(res, status, data));
    } catch {
      return send(res, 503, { error: 'readiness temporarily unavailable' });
    }
  };
  return {
    'GET /api/readiness': route((tx, query, body, send) => send(200, tx.today())),
    'GET /api/readiness/history': route((tx, query, body, send) => {
      const end = query.get('end') ?? tx.eligibleDate;
      const count = Number(query.get('days') ?? 7);
      if (!validDate(end) || end < '1900-02-01' || end > tx.eligibleDate || !Number.isInteger(count) || count < 1 || count > 31) {
        return send(400, { error: 'invalid history range' });
      }
      return send(200, tx.history(end, count));
    }),
    'POST /api/readiness/claim': route((tx, query, body, send) => {
      if (!validDate(body.date)) return send(400, { error: 'valid date required' });
      return send(200, tx.claim(body.date));
    }, true),
    'POST /api/readiness/morning/claim': route((tx, query, body, send) => {
      if (!validDate(body.date) || Object.keys(body).some(key=>key!=='date')) return send(400,{error:'valid date required'});
      const {status,...result} = tx.claimMorning(body.date);
      return send(status,result);
    }, true),
    'PUT /api/readiness/morning': route((tx, query, body, send) => {
      if (!validDate(body.date)) return send(400,{error:'valid date required'});
      const {status, ...result} = tx.saveMorning(body);
      return send(status,result);
    }, true),
    'PUT /api/readiness/feedback': route((tx, query, body, send) => {
      if (!validDate(body.date) || !feedbackOptions.includes(body.feedback) ||
        !Number.isSafeInteger(body.revision) || body.revision < 1 ||
        (body.feedback_revision !== undefined && (!Number.isSafeInteger(body.feedback_revision) || body.feedback_revision < 0))) {
        return send(400, { error: 'invalid readiness feedback' });
      }
      const snapshot = tx.respond(body);
      return snapshot ? send(200, { snapshot }) : send(409, { error: 'readiness has changed' });
    }, true),
  };
}
