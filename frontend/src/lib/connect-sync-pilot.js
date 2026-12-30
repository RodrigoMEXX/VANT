// Deliberately isolated trial. Never expose the pilot in production or to another account implicitly.
export const PILOT_HOST = 'vant-stg-web-vant-002-staging.up.railway.app'
export const PILOT_SHORTCUT = 'PRUEBA VANT CONNECT'
export const PILOT_DOWNLOAD = '/shortcuts/PRUEBA%20VANT%20CONNECT.shortcut'
export const PILOT_CHANGE = 'vant:connect-sync-pilot-change'
export const pilotAllowed = ({ hostname, owner, healthsync, iphone }) =>
  hostname === PILOT_HOST && !!owner && healthsync === true && iphone === true
export const pilotKey = owner => 'vant.connect-sync-pilot.v1:' + owner
export const shortcutRunUrl = () => 'shortcuts://run-shortcut?name=' + encodeURIComponent(PILOT_SHORTCUT)
export const measuredWatch = row => ['avgHr', 'maxHr', 'kcal', 'meters'].some(key => Number.isFinite(row?.[key]) && row[key] > 0)
export const nextPilotDelay = elapsed => elapsed >= 30_000 ? null : Math.min(3000, 30_000 - Math.max(0, elapsed))
export const connectedForPilot = status => status?.connected === true && Number.isFinite(status.verifiedAt) &&
  status.scopes?.includes('workouts') === true
// A historical upload or a batch of daily statistics cannot satisfy a new-workout test.
export function newRecentWorkout(rows, baselineIds, started, now) {
  const seen = new Set(baselineIds)
  return rows.some(row => !!row.id && !seen.has(row.id) && Number.isFinite(row.end) &&
    row.end >= started - 30 * 60_000 && row.end <= now + 60_000)
}
