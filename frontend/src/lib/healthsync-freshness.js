// UI-only policy. Upload time is not the timestamp of a health measurement.
export const HEALTHYSYNC_STORE_URL = 'https://apps.apple.com/mx/app/healthysync/id6776575569'
export const DEFAULT_FRESHNESS_POLICY = Object.freeze({ maxUploadAgeHours: 18, morningCheckHour: 9, morningCutoffHour: 6 })
const HOUR = 3600000
const stamp = v => typeof v === 'number' && Number.isFinite(v) && v > 0
const dateKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const positiveSleep = row => Number.isFinite(row?.sleep) && row.sleep > 0

export function healthSyncFreshness(state, now = Date.now(), policy = DEFAULT_FRESHNESS_POLICY) {
  const data = state?.data
  // First sync / disconnected / unknown status belong to the existing wizard.
  if (state?.error || !data?.connected || data.disconnected || !stamp(data.verifiedAt) ||
      !stamp(data.lastData) || !stamp(data.lastSync) || !Number.isFinite(now) ||
      !Array.isArray(data.scopes) || !data.scopes.length || data.lastSync > now) return null
  const ageHours = (now - data.lastSync) / HOUR
  if (ageHours >= policy.maxUploadAgeHours) return { reason: 'old-upload', lastSync: data.lastSync, ageHours }
  // Recovery only: do not assume every athlete sleeps or trains every day.
  // Morning reminder is conditional on established sleep history and no morning upload.
  if (data.scopes.includes('recovery')) {
    const local = new Date(now)
    const today = dateKey(local)
    const cutoff = new Date(local.getFullYear(), local.getMonth(), local.getDate(), policy.morningCutoffHour).getTime()
    const daily = Array.isArray(data.daily) ? data.daily : []
    const hadSleep = daily.some(row => row?.d < today && positiveSleep(row))
    const hasSleepToday = daily.some(row => row?.d === today && positiveSleep(row))
    if (local.getHours() >= policy.morningCheckHour && hadSleep && !hasSleepToday && data.lastSync < cutoff) {
      return { reason: 'morning-sleep', lastSync: data.lastSync, ageHours }
    }
  }
  return null
}

export function isHealthSyncIPhone(nav = globalThis.navigator) {
  return /iPhone/i.test(nav?.userAgent || '')
}
