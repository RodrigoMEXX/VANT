// Bounds for explicit consent. Omitted categories stay off.
export const PILOT_SCOPES = Object.freeze({
  metrics: 'view', workouts: 'view', plans: 'apply', bodyweight: 'view',
  measurements: 'view', photos: 'view', notes: 'view', nutrition: 'view',
});

export const PILOT_PENDING_ROUTES = new Set([
  'GET /api/config', 'GET /api/me', 'GET /api/pilot/access',
  'POST /api/logout', 'POST /api/logout/all',
  'GET /api/account/password', 'GET /api/account/passkeys', 'POST /api/account/email', 'POST /api/account/delete',
  'POST /api/login/options', 'POST /api/login/verify',
  'GET /api/pilot/export',
  'GET /api/sharing/export', 'POST /api/sharing/disconnect',
  'POST /api/sharing/code', 'POST /api/sharing/connect',
  'POST /api/pilot/photo', 'PUT /api/pilot/photo',
]);
