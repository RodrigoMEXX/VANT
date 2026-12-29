// Only navigation metadata is persisted. Never persist a token, URL, samples or payloads.
export const isAndroidHealthWeb = (mobile, nav = globalThis.navigator) => !mobile && /Android/i.test(nav?.userAgent || '')
export const GUIDE_VERSION = 1
export const STEPS = ['intro','device','install','open','destination','consent','url','token','test','accepted','fitness','access','permissions','access-history','routes','sync','verify','success']
export const DEFAULT_SCOPES = ['workouts','recovery']
const key = owner => `vant.healthsync.guide.v${GUIDE_VERSION}.${owner}`
export function readGuide(storage, owner) {
  if (!owner) return null
  try {
    const raw = JSON.parse(storage.getItem(key(owner)))
    if (!raw || !STEPS.includes(raw.step) || raw.step === 'success') return null
    if (raw.baseline !== null && !Number.isFinite(raw.baseline)) return null
    return { step: raw.step, baseline: raw.baseline, pasted: raw.pasted === true }
  } catch { return null }
}
export function saveGuide(storage, owner, draft) {
  if (!owner) return
  try {
    if (!draft || draft.step === 'success') storage.removeItem(key(owner))
    else storage.setItem(key(owner), JSON.stringify({ step: draft.step, baseline: draft.baseline ?? null, pasted: draft.pasted === true }))
    globalThis.window?.dispatchEvent(new Event('vant-health-guide-change'))
  } catch { /* private browsing/storage restrictions */ }
}
export function firstGuide(data, saved) {
  if (!data) return null
  if (saved && data.connected) {
    // Keep explicit consent/reconfiguration steps; never rotate automatically.
    return saved
  }
  if (saved && !data.connected && STEPS.indexOf(saved.step) <= STEPS.indexOf('consent')) return saved
  if (data.disconnected && !saved) return null
  if (data.connected && data.lastData != null && data.lastSync != null) return null
  if (data.connected) return { step:'verify', baseline:data.lastSync ?? null, pasted:true }
  return { step:'intro', baseline:data.lastSync ?? null, pasted:false }
}
export function received(data, baseline) {
  return !!data?.connected && Number.isFinite(data.verifiedAt) && Number.isFinite(data.lastData) &&
    (baseline == null || data.verifiedAt > baseline)
}
export function metricStatus(data, scopes) {
  const metrics = new Set(data?.metrics || [])
  const rows = []
  if (scopes.includes('workouts')) rows.push(['workouts', (data?.workoutCount || 0) > 0])
  if (scopes.includes('recovery')) rows.push(['hrv',metrics.has('hrv_sdnn')], ['resting',metrics.has('resting_heart_rate')], ['sleep',metrics.has('sleep_analysis')], ['respiratory',metrics.has('respiratory_rate')])
  if (scopes.includes('activity')) rows.push(['activity', ['step_count','active_energy','apple_exercise_time'].some(k=>metrics.has(k))])
  if (scopes.includes('body')) rows.push(['body',metrics.has('body_mass')])
  if (scopes.includes('advanced')) rows.push(['advanced',['heart_rate','running_power','running_speed','cycling_power','cycling_cadence','oxygen_saturation','apple_sleeping_wrist_temperature'].some(k=>metrics.has(k))])
  return rows
}
