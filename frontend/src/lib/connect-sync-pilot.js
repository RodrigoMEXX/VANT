// Deliberately isolated trial. Never expose the pilot in production or to another account implicitly.
export const PILOT_HOST = 'vant-stg-web-vant-002-staging.up.railway.app'
export const PILOT_SHORTCUT = 'PRUEBA VANT CONNECT'
export const PILOT_DOWNLOAD = '/shortcuts/PRUEBA%20VANT%20CONNECT.shortcut'
export const PILOT_CHANGE = 'vant:connect-sync-pilot-change'
export const pilotAllowed = ({ hostname, owner, healthsync, iphone }) =>
  hostname === PILOT_HOST && !!owner && healthsync === true && iphone === true
export const pilotKey = owner => 'vant.connect-sync-pilot.v1:' + owner
export const shortcutRunUrl = () => 'shortcuts://run-shortcut?name=' + encodeURIComponent(PILOT_SHORTCUT)
// Explicit experiment only: iOS may open Safari instead of the installed web app.
export const shortcutCallbackUrl = () => {
  const back = 'https://' + PILOT_HOST + '/#/settings/integrations'
  return 'shortcuts://x-callback-url/run-shortcut?name=' + encodeURIComponent(PILOT_SHORTCUT) +
    '&x-success=' + encodeURIComponent(back)
}
export const measuredWatch = row => ['avgHr', 'maxHr', 'kcal', 'meters'].some(key => Number.isFinite(row?.[key]) && row[key] > 0)
export const nextPilotDelay = (elapsed, mode) => {
  const duration = mode === 'passive' ? 5 * 60_000 : 30_000
  const interval = mode === 'passive' ? (elapsed < 60_000 ? 5000 : 15000) : 3000
  return elapsed >= duration ? null : Math.min(interval, duration - Math.max(0, elapsed))
}
export const connectedForPilot = status => status?.connected === true && Number.isFinite(status.verifiedAt) &&
  status.scopes?.includes('workouts') === true
// A historical upload or a batch of daily statistics cannot satisfy a new-workout test.
export function newRecentWorkout(rows, baselineIds, started, now) {
  return recentWorkoutReceipt(rows, baselineIds, started, now).found
}
export function recentWorkoutReceipt(rows, baselineIds, started, now, mode) {
  const seen = new Set(baselineIds)
  const fresh = rows.filter(row => !!row.id && !seen.has(row.id) && Number.isFinite(row.end) &&
    row.end >= (mode === 'passive' ? started : started - 30 * 60_000) && row.end <= now + 60_000)
  return { found:fresh.length > 0, record:fresh.length === 1 ? fresh[0] : null }
}
export function receiptTiming(record, tappedAt) {
  const { end, receivedAt } = record || {}
  if (!Number.isFinite(end) || !Number.isFinite(receivedAt) || receivedAt < end)
    return { endToServer:null, tapToServer:null }
  return { endToServer:(receivedAt-end)/1000,
    tapToServer:Number.isFinite(tappedAt) && receivedAt >= tappedAt ? (receivedAt-tappedAt)/1000 : null }
}
