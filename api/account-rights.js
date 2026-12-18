import { randomUUID } from 'node:crypto';

export function activeRights(user, now) {
  return (Array.isArray(user?.rights) ? user.rights : []).filter(right =>
    right && ['premium', 'eda'].includes(right.kind) && !right.revokedAt &&
    Number.isFinite(right.startsAt) && right.startsAt <= now &&
    (right.endsAt === null || (Number.isFinite(right.endsAt) && now < right.endsAt)));
}

export function updateRights({ previous, body, actorId, coachAllowed, now = Date.now() }) {
  const rights = Array.isArray(previous) ? previous : [];
  const reason = typeof body.reason === 'string' && body.reason.trim();
  // Store a structured reason code rather than free text that could contain private data.
  if (!reason || !/^[a-z][a-z0-9-]{0,63}$/.test(reason)) return null;
  if (body.action === 'revoke') {
    const right = rights.find(entry => entry.id === body.id);
    if (!right) return null;
    if (right.revokedAt) return { rights, id: right.id };
    return { rights: rights.map(entry => entry === right
      ? { ...entry, revokedAt: now, revokedBy: actorId, revokeReason: reason } : entry), id: right.id };
  }
  if (body.action !== 'grant' || !['premium', 'eda'].includes(body.kind)) return null;
  const coachId = body.kind === 'eda' ? body.coachId : null;
  if (body.kind === 'eda' && (typeof coachId !== 'string' || !coachAllowed(coachId))) return null;
  const startsAt = body.startsAt ?? now;
  const endsAt = body.endsAt ?? null;
  if (!Number.isSafeInteger(startsAt) || startsAt < 0 ||
    (endsAt !== null && (!Number.isSafeInteger(endsAt) || endsAt <= Math.max(now, startsAt)))) return null;
  const existing = rights.find(entry => !entry.revokedAt && entry.kind === body.kind && entry.coachId === coachId &&
    (body.startsAt == null ? entry.startsAt <= now : entry.startsAt === startsAt) && entry.endsAt === endsAt);
  if (existing) return { rights, id: existing.id };
  const id = randomUUID();
  return { id, rights: [...rights, { id, kind: body.kind, coachId, startsAt, endsAt, reason, actorId, createdAt: now }] };
}
