import ActuallyConnectWizard from './ActuallyConnectWizard.jsx'
import { isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import HealthSyncWizard from './HealthSyncWizard.jsx'
import { isAndroidHealthWeb } from '../lib/healthsync-guide-state.js'
import HealthSyncFreshnessNotice from './HealthSyncFreshnessNotice.jsx'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { advancedOf } from '../lib/supervised.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { dayOffset, HEALTHSYNC_UPDATED, refreshHealthWorkouts, useHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { getLang, t } from '../lib/i18n.js'
import { todayISO, fmtDate, fmtNum, fmtDur, fmtDaysAgo } from '../lib/format.js'
import { watchVitals } from '../lib/share-card.js'
import { effectiveRoutines, fmtSec } from '../lib/history.js'
import { SPORT_LABEL, SPORT_ICON } from '../lib/activities.js'
import { installedApp } from '../lib/media-prefetch.js'
import { MOBILE } from '../lib/mobile.js'
import { Button, Row, Section, Segmented } from './ui.jsx'
import { distText } from './ActivitySheet.jsx'
import LineChart from './LineChart.jsx'
import WorkoutStickers from './WorkoutStickers.jsx'

const ROOT = '/api/healthsync'
const androidWeb = () => isAndroidHealthWeb(MOBILE)
const L = (en, es) => /^es(?:-|$)/i.test(getLang()) ? es : en
const localProfileOwner = () => {
  try {
    const owner = localStorage.getItem('gym_owner')
    if (owner) return JSON.stringify(['owner', owner])
    if (localStorage.getItem('gym_guest') === '1' && !localStorage.getItem('gym_user')) return 'guest'
  } catch { /* identity cannot be verified */ }
  return undefined
}
const launch = (render, { allowLocal = false } = {}) => {
  const owner = useStore.getState().user?.id
  const localOwner = !owner && allowLocal ? localProfileOwner() : undefined
  useUI.getState().openSheet(close => <OwnerSheet owner={owner} render={render} close={close} allowLocal={allowLocal} localOwner={localOwner} />)
}
export const openHealthWorkoutDay = launch
function OwnerSheet({ owner, render, close, allowLocal, localOwner }) {
  const current = useStore(s => s.user?.id)
  useStore(s => s.S) // Observe changes to the active local copy.
  const [localInvalidated, setLocalInvalidated] = useState(false)
  const localMatches = !current && localOwner !== undefined && localProfileOwner() === localOwner
  useLayoutEffect(() => {
    if (owner || !allowLocal) return
    const check = () => {
      if (useStore.getState().user?.id || localOwner === undefined || localProfileOwner() !== localOwner) setLocalInvalidated(true)
    }
    const onStorage = e => { if (e.key === null || ['gym_owner', 'gym_guest', 'gym_user'].includes(e.key)) setLocalInvalidated(true) }
    window.addEventListener('storage', onStorage)
    const unsubscribe = useStore.subscribe?.(check)
    check()
    return () => { window.removeEventListener('storage', onStorage); unsubscribe?.() }
  }, [owner, allowLocal, localOwner, localMatches])
  const validLocal = allowLocal && !localInvalidated && localMatches
  return current === owner && (owner || validLocal) ? render(close) : null
}
const notify = message => useUI.getState().toast(message)
const request = (path, method, body) => api(ROOT + path, { method, ...(body && { body: JSON.stringify(body) }) })
const when = ms => new Date(ms).toLocaleString()
const rangeOptions = [7, 14, 30, 90]
const phases = {
  asleep_core: () => t('Core sleep'), asleep_rem: () => t('REM sleep'),
  asleep_deep: () => t('Deep sleep'), asleep_unspecified: () => t('Unspecified sleep'),
}
const metricNames = {
  hrv_sdnn: () => t('HRV (SDNN)'), resting_heart_rate: () => t('Resting heart rate'),
  sleep_analysis: () => t('Sleep'), respiratory_rate: () => t('Respiratory rate'),
  step_count: () => t('Steps'), apple_exercise_time: () => t('Exercise time'), active_energy: () => t('Active calories'),
  body_mass: () => t('Body weight'), heart_rate: () => t('Heart rate'), oxygen_saturation: () => t('Blood oxygen'),
  running_power: () => t('Running power'), running_speed: () => t('Running speed'),
  cycling_power: () => t('Cycling power'), cycling_cadence: () => t('Cadence'),
  apple_sleeping_wrist_temperature: () => t('Wrist temperature'),
}

export function useActuallySetupEnabled() {
  return useStore(s => !!s.user && advancedOf(s) && s.config?.actually_healthsync === true) && isHealthSyncIPhone()
}

export function useHealthSyncEnabled() {
  return useStore(s => !!s.user && advancedOf(s) && !!s.config?.healthsync)
}

export function useHealthSync(enabled, days = 30, page = 1, refresh = 0, statusOnly = false) {
  const userId = useStore(s => s.user?.id)
  const [result, setResult] = useState(null)
  const [resume, setResume] = useState(0)
  const statusRequest = useRef(null)
  const current = enabled && result?.userId === userId ? result : null
  const pending = !current || current.refresh !== refresh || current.resume !== resume
  useEffect(() => {
    if (!enabled) return
    let checkedForeground = false
    const resetForeground = () => { checkedForeground = false }
    const reload = () => {
      if (document.hidden) {
        resetForeground()
        return
      }
      // A single return can fire both visibilitychange and focus.
      if (statusOnly && checkedForeground) return
      checkedForeground = true
      if (statusRequest.current) statusRequest.current.recheck = true
      else setResume(value => value + 1)
    }
    window.addEventListener('focus', reload)
    document.addEventListener('visibilitychange', reload)
    if (statusOnly) window.addEventListener('blur', resetForeground)
    const grantChanged = () => { resetForeground(); reload() }
    window.addEventListener('vant-health-connection-change', grantChanged)
    // The guide already refreshes its own status. Workout refreshes also fire when it shows a receipt.
    if (!statusOnly) window.addEventListener(HEALTHSYNC_UPDATED, reload)
    return () => {
      window.removeEventListener('focus', reload)
      document.removeEventListener('visibilitychange', reload)
      if (statusOnly) window.removeEventListener('blur', resetForeground)
      window.removeEventListener('vant-health-connection-change', grantChanged)
      if (!statusOnly) window.removeEventListener(HEALTHSYNC_UPDATED, reload)
    }
  }, [enabled, statusOnly])
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const flight = statusOnly ? { recheck: false } : null
    statusRequest.current = flight
    const settle = response => {
      if (controller.signal.aborted) return
      statusRequest.current = null
      // Keep pending until a request started after the return has settled.
      if (flight?.recheck) setResume(value => value + 1)
      else setResult({ userId, ...response, refresh, resume })
    }
    api(ROOT + (statusOnly ? '?status=1' : '?days=' + days + '&page=' + page + '&through=' + todayISO()), { signal: controller.signal })
      .then(data => settle({ data }), () => settle({ error: true }))
    return () => {
      controller.abort()
      statusRequest.current = null
    }
  }, [enabled, userId, days, page, refresh, statusOnly, resume])
  if (!statusOnly || !enabled) return current
  return { ...current, pending }
}

function connectionState(data, error, combined=false) {
  if (error) return t('Could not reach your server')
  if (!data) return t('Loading…')
  if(combined&&data.androidConnected===true)return data.androidLastSync?L('Health Connect · synced','Health Connect · sincronizado'):L('Health Connect · waiting for first sync','Health Connect · esperando primera sincronización')
  if (combined && isHealthSyncIPhone() && data.actuallyConnected===true && !data.connected) return Number.isFinite(data.actuallyVerifiedAt)?L('Actually · connected','Actually · conectado'):L('Actually · waiting for first sync','Actually · esperando primera sincronización')
  if (data.disconnected) return t('Disconnected')
  if (!data.connected) return t('Not connected')
  if (!data.lastSync) return t('Waiting for first sync')
  if (!data.lastData) return t('Sync received without usable data')
  if (Date.now() - data.lastData > 3 * 86400e3) return t('Health data is out of date')
  return t('Sync received')
}

// The PWA cannot call Android Health Connect. Apple Health account data remains readable and
// revocable on Android, but only an iPhone can carry out the HealthySync onboarding.
function AndroidHealthConnection({ close }) {
  const owner = useStore(s => s.user?.id)
  const [refresh, setRefresh] = useState(0)
  const state = useHealthSync(true, 7, 1, refresh, true)
  const data = state?.data
  const ready = !!data && !state?.pending && !state?.error
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState(false)
  const lock = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const isCurrent = () => alive.current && !!owner && useStore.getState().user?.id === owner
  const reload = () => setRefresh(n => n + 1)
  const mutate = async (path, method) => {
    if (!ready || lock.current || !isCurrent()) return
    lock.current = true; setBusy(true); setError(false)
    try {
      await request(path, method)
      if (!isCurrent()) return
      setConfirmDelete(false); refreshHealthWorkouts(); reload()
    } catch {
      if (isCurrent()) setError(true)
    } finally {
      lock.current = false
      if (isCurrent()) setBusy(false)
    }
  }
  return <section className="vhs">
    <header>
      <p className="vhs-eyebrow">VANT CONNECT</p>
      <h3>{L('Apple Health account', 'Cuenta de Apple Salud')}</h3>
      <p>{L('Setup requires an iPhone with HealthySync. Automatic Android sync is not available in VANT web.', 'La configuración requiere un iPhone con HealthySync. La sincronización automática de Android no está disponible en VANT web.')}</p>
      <p role="status">{state?.pending ? t('Loading…') : connectionState(data, state?.error)}</p>
    </header>
    {ready && data.lastSync != null && <p className="vhs-muted">{L('Last records received:', 'Última recepción de registros:')} {when(data.lastSync)}</p>}
    <Button disabled={busy || state?.pending} onClick={() => { reload(); refreshHealthWorkouts() }}>{t('Refresh received data')}</Button>
    {ready && data.connected && <Button disabled={busy} onClick={() => mutate('/disconnect', 'POST')}>{t('Disconnect')}</Button>}
    {ready && (data.connected || data.disconnected || data.lastSync) && <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(v => !v)}>{t('Delete imported health data')}</Button>}
    {ready && confirmDelete && <div className="vhs-panel" role="group" aria-label={t('Delete imported health data')}>
      <p>{t('This removes the Apple Health data in VANT and revokes the token.')}</p>
      <Button disabled={busy} onClick={() => mutate('', 'DELETE')}>{t('Delete')}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>{t('Cancel')}</Button>
    </div>}
    {error && <p role="alert">{L('Could not complete the request. Try again.', 'No se pudo completar la solicitud. Intenta nuevamente.')}</p>}
    <Button variant="ghost" disabled={busy} onClick={close}>{t('Close')}</Button>
  </section>
}
function Connection({ close, showHistory, legacyOnly=false }) {
  if (androidWeb()) return <AndroidHealthConnection close={close} />
  return <ConnectionChoice close={close} showHistory={showHistory} legacyOnly={legacyOnly} />
}
function ConnectionChoice({ close, showHistory, legacyOnly }) {
  const legacyEnabled=useHealthSyncEnabled()
  const actually=useActuallySetupEnabled()
  const grant=useStore(s=>s.config?.actually_grant===true)
  const [refresh,setRefresh]=useState(0)
  const state=useHealthSync(legacyEnabled,7,1,refresh,true)
  if(legacyEnabled && (state?.pending || !state?.data))return <section className="vhs"><h3>VANT Connect</h3><p role="status">{state?.error?L('Could not reach VANT.','No se pudo conectar con VANT.'):L('Loading…','Cargando…')}</p>{state?.error&&<Button onClick={()=>setRefresh(n=>n+1)}>{L('Retry','Reintentar')}</Button>}<Button onClick={close}>{L('Close','Cerrar')}</Button></section>
  const legacyActive=state?.data?.connected===true
  if(legacyEnabled&&(legacyOnly||legacyActive||showHistory))return <HealthSyncWizard close={close} showHistory={showHistory&&legacyActive} manageOnly useHealthSync={useHealthSync} request={request}/>
  if(actually&&!legacyOnly&&!showHistory)return <ActuallyConnectWizard close={close}/>
  if(grant)return <ActuallyPrivacy close={close}/>
  return <section className="vhs"><h3>VANT Connect</h3><p>{L('No connection available on this device.','No hay una conexión disponible en este dispositivo.')}</p><Button onClick={close}>{L('Close','Cerrar')}</Button></section>
}

export function usePendingHealthGuide() {
  // Legacy drafts never re-open a new iPhone connection. The Actually wizard
  // restores its own owner-scoped step when opened.
  return false
}

export const openHealthHistory = () => launch(close => <Connection close={close} showHistory legacyOnly />)
export const openConnection = () => launch(close => <Connection close={close} />)
const openLegacyManagement = () => launch(close => <Connection close={close} legacyOnly />)
export const openActuallyConnection = () => launch(close => <ActuallyConnectWizard close={close} />)

export function HealthSyncWelcome() {
  const enabled=useActuallySetupEnabled(), legacy=useHealthSyncEnabled()
  const grant=useStore(s=>s.config?.actually_grant === true)
  const userId = useStore(s => s.user?.id)
  const [dismissedFor, setDismissedFor] = useState(null)
  const [offeredTo, setOfferedTo] = useState(null)
  const storageKey = 'vant.actually.welcome.' + userId
  const eligible = enabled && !!userId && !MOBILE && installedApp() && !grant
  useEffect(() => {
    setOfferedTo(null)
    if (!eligible || dismissedFor === userId) return
    try { if (localStorage.getItem(storageKey) === '1') return } catch { /* storage may be unavailable */ }
    const controller = new AbortController()
    const path=legacy?ROOT+'?status=1':ROOT+'/actually/status'
    api(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setOfferedTo(data?.connected === false && data?.actuallyConnected !== true && data?.hasGrant !== true ? userId : null)
    }).catch(() => {})
    return () => controller.abort()
  }, [eligible, userId, dismissedFor, storageKey, legacy])
  if (!eligible || offeredTo !== userId || dismissedFor === userId) return null
  function dismiss() {
    setDismissedFor(userId)
    try { localStorage.setItem(storageKey, '1') } catch { /* still dismissed for this view */ }
  }
  return <div className="card">
    <h3>VANT Connect</h3>
    <p className="small muted">{L('Connect Actually to import workouts from Apple Health, regardless of your watch brand.','Conecta Actually para importar entrenamientos desde Apple Salud, sin importar la marca de tu reloj.')}</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <Button variant="tinted" onClick={() => {dismiss();openConnection()}}>{L('Connect Actually','Conectar Actually')}</Button>
      <Button variant="ghost" onClick={dismiss}>{t('Set up later')}</Button>
    </div>
  </div>
}

export function HealthSyncIntegration() {
  const on = useHealthSyncEnabled()
  const actually = useActuallySetupEnabled()
  const actualGrant = useStore(s => !!s.user && s.config?.actually_grant === true)
  const android=androidWeb()
  const [legacyRefresh,setLegacyRefresh]=useState(0)
  const legacyStatus=useHealthSync(on&&!android,7,1,legacyRefresh,true)
  const legacyReady=!!legacyStatus?.data&&!legacyStatus.pending&&!legacyStatus.error
  const legacyActive=legacyReady&&legacyStatus.data.connected===true
  const legacyHistory=legacyReady&&(legacyStatus.data.disconnected===true||legacyStatus.data.lastSync!=null)
  const showLegacy=on&&(android||legacyActive||legacyHistory)
  const showActual=actually&&(actualGrant||!on||(legacyReady&&(!legacyActive||legacyStatus.data.actuallyConnected===true)))
  const checking=on&&!android&&!legacyReady
  if (!showLegacy&&!showActual&&!actualGrant&&!checking) return null
  return <Section title="VANT Connect">
    {checking&&<div className="small muted" role="status">{legacyStatus?.error?L('Connection status unavailable.','No pudimos comprobar la conexión.'):L('Checking connections…','Comprobando conexiones…')}{legacyStatus?.error&&<Button variant="ghost" onClick={()=>setLegacyRefresh(n=>n+1)}>{L('Retry','Reintentar')}</Button>}</div>}
    {showActual && <Row icon="heart" title="Actually" subtitle={L('Apple Health workouts','Entrenamientos de Apple Salud')} accessory="chevron" onClick={openActuallyConnection}/>}
    {!showActual && actualGrant && <Row icon="heart" title="Actually" subtitle={L('Manage existing connection','Gestionar conexión existente')} accessory="chevron" onClick={() => launch(close => <ActuallyPrivacy close={close}/>)}/>}
    {showLegacy && <Row icon="heart" title={t('Apple Health')} subtitle={android?L('Automatic Android sync is not available · manage existing iPhone connection', 'Sincronización automática de Android no disponible · gestionar conexión de iPhone'):legacyActive?L('HealthySync · Manage existing connection','HealthySync · Gestionar conexión existente'):L('HealthySync · Previous data','HealthySync · Datos anteriores')} accessory="chevron"
      onClick={openLegacyManagement}/>}
  </Section>
}

// Revocation is always available to the signed-in owner of an existing
// grant, independently of current setup entitlement or device. Never request
// or show credentials in this privacy-only view.
function ActuallyPrivacy({ close }) {
  const owner = useStore(s => s.user?.id)
  const [status, setStatus] = useState(null), [confirm, setConfirm] = useState(false)
  const [error, setError] = useState(false), [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const alive = useRef(false), lock = useRef(false)
  const valid = () => alive.current && useStore.getState().user?.id === owner
  useEffect(() => {
    alive.current = true
    const controller = new AbortController()
    setError(false)
    api(ROOT + '/actually/status', { signal: controller.signal }).then(data => {
      if (valid() && !controller.signal.aborted) setStatus(data)
    }).catch(() => { if (valid() && !controller.signal.aborted) setError(true) })
    return () => { alive.current = false; controller.abort() }
  }, [owner, retry])
  const revoke = async (sleepOnly=false) => {
    if (!valid() || !status?.hasGrant || lock.current) return
    lock.current = true; setBusy(true); setError(false)
    try {
      const result=await api(ROOT + (sleepOnly?'/actually/sleep-consent':'/actually/disconnect'), { method:'POST',...(sleepOnly?{body:JSON.stringify({consent:false})}:{}) })
      if (valid()) { setStatus(sleepOnly?result:{ connected:false,hasGrant:false }); setConfirm(false); refreshHealthWorkouts(); useStore.getState().refreshConfig?.() }
    } catch { if (valid()) setError(true) }
    finally { lock.current = false; if (valid()) setBusy(false) }
  }
  return <div>
    <h3>{L('Actually connection','Conexión de Actually')}</h3>
    <p>{L('Previously imported workouts remain. Revoking stops future uploads, even if VANT Connect becomes available again.','Los entrenamientos ya importados se conservan. Revocar impide futuros envíos, aunque VANT Connect vuelva a estar disponible.')}</p>
    {status?.sleepConsent&&<p>{L('Previously imported sleep remains in private history.','El sueño ya importado permanece en el historial privado.')}</p>}
    {error && <p role="alert">{L('Could not complete the request. Try again.','No se pudo completar. Intenta de nuevo.')}</p>}
    {!status && (error ? <Button onClick={() => setRetry(n => n + 1)}>{L('Retry','Reintentar')}</Button> : <p role="status">{L('Loading…','Cargando…')}</p>)}
    {status?.hasGrant ? (confirm ? <>
      <p>{L('Revoke this connection?','¿Revocar esta conexión?')}</p>
      <Button disabled={busy} onClick={()=>revoke()}>{L('Revoke connection','Revocar conexión')}</Button>
      <Button variant="ghost" disabled={busy} onClick={() => setConfirm(false)}>{L('Cancel','Cancelar')}</Button>
    </> : <Button variant="ghost" onClick={() => setConfirm(true)}>{L('Disconnect','Desconectar')}</Button>)
      : status && <p role="status">{L('No remaining connection grant.','No queda ninguna autorización de conexión.')}</p>}
    {status?.sleepConsent&&<div><p>{L('Stop using optional sleep data in readiness. Imported history remains.','Deja de usar datos de sueño opcionales en readiness. El historial importado se conserva.')}</p><Button disabled={busy} onClick={()=>revoke(true)}>{L('Revoke sleep permission','Revocar permiso de sueño')}</Button></div>}
    <Button disabled={busy} onClick={close}>{L('Close','Cerrar')}</Button>
  </div>
}

function Recovery({ close }) {
  const [days, setDays] = useState(30)
  const [refresh, setRefresh] = useState(0)
  const state = useHealthSync(true, days, 1, refresh)
  const data = state?.data
  const daily = data?.daily || []
  const lastSleep = daily.findLast(row => row.sleep != null)
  const profile = useStore(s => s.S)
  const through = todayISO()
  const from = dayOffset(through, 1 - days)
  const imported = useHealthWorkouts({ from, through })
  const periodWorkouts = useMemo(() => {
    const { health } = healthActivitySources(profile, imported?.workouts)
    const { candidates } = matchStrengthWorkouts(profile.workouts, health)
    return health.filter(row => !candidates.has(row.id))
  }, [profile, imported])
  const reload = () => {
    setRefresh(value => value + 1)
    refreshHealthWorkouts()
  }
  const readouts = [
    ['hrv', t('HRV (SDNN)'), 'ms', 1], ...(daily.some(row=>row.hrvRmssd!=null)?[['hrvRmssd',t('HRV (RMSSD)'), 'ms',1]]:[]), ['restingHr', t('Resting heart rate'), 'bpm', 1], ['sleep', t('Sleep'), 'h', 3600],
  ]
  return <>
    <h3>{t('Health and recovery')}</h3>
    <p role="status">{connectionState(data, state?.error, true)}</p>
    <Segmented value={days} options={rangeOptions.map(value => ({ value, label: t('{0} days', value) }))} onChange={setDays} />
    {readouts.map(([key, title, unit, divisor]) => {
      const points = daily.filter(row => row[key] != null).map(row => ({ t: Date.parse(row.d + 'T12:00:00'), d: row.d, y: row[key] / divisor }))
      const latest = points.at(-1)
      return <div key={key} className="card">
        <h4>{title}</h4>
        <p>{latest ? fmtNum(Math.round(latest.y * 10) / 10) + ' ' + unit + ' · ' + fmtDate(latest.d, true) + ' · ' + fmtDaysAgo(latest.d) : t('No data available')}</p>
        {points.length > 1 && <LineChart points={points} unit={unit} />}
      </div>
    })}
    {lastSleep?.phases && <div className="card">
      <h4>{t('Sleep stages')}</h4>
      <p>{fmtDate(lastSleep.d, true)} · {fmtDur(lastSleep.sleep * 1000)}</p>
      <ul>{Object.entries(lastSleep.phases).map(([key, value]) =>
        <li key={key}>{phases[key]?.()} · {fmtDur(value * 1000)}</li>)}</ul>
    </div>}
    <div className="card">
      <h4>{data?.androidConnected?L('Health Connect workouts','Entrenamientos de Health Connect'):t('Apple Health workouts')}</h4>
      {imported?.error ? <p role="status">{t('Could not load Apple Health workouts')}</p>
        : !imported ? <p role="status">{t('Loading…')}</p>
        : periodWorkouts.length === 0 ? <p>{t('No data available')}</p>
        : <>
          <p>{t('Recorded training time')} · {fmtDur(periodWorkouts.reduce((sum, row) => sum + row.seconds * 1000, 0))}</p>
          {periodWorkouts.slice(0, 3).map(row => <HealthSyncWorkoutRow key={row.id} row={row} reload={reload} />)}
        </>}
    </div>
    {data?.truncated && <p className="small">{t('Some older samples are outside this view.')}</p>}
    <Button onClick={reload}>{t('Refresh received data')}</Button>
    <Button variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

export function HealthSyncRecoveryLink() {
  const on = useHealthSyncEnabled()
  return on ? <HealthOverview /> : null
}

function HealthOverview() {
  const state = useHealthSync(true, 30)
  const daily = state?.data?.daily || []
  const values = [
    ['hrv', t('HRV (SDNN)'), 'ms', 1],
    ['restingHr', t('Resting heart rate'), 'bpm', 1],
    ['sleep', t('Sleep'), 'h', 3600],
  ]
  return <div className="card">
    <h2>{t('Health and recovery')}</h2>
    <p role="status" className="small muted">{connectionState(state?.data, state?.error, true)}</p>
    <HealthSyncFreshnessNotice health={state} />
    <div className="kpis">
      {values.map(([key, label, unit, divisor]) => {
        const latest = daily.findLast(row => row[key] != null)
        return <div className="tile" key={key}>
          <div className="l">{label}</div>
          <div className="v">{latest ? fmtNum(Math.round(latest[key] / divisor * 10) / 10) : '–'}</div>
          <div className="small muted">{latest ? unit + ' · ' + fmtDaysAgo(latest.d) : t('No data available')}</div>
        </div>
      })}
    </div>
    <Button variant="ghost" onClick={() => launch(close => <Recovery close={close} />)}>{t('Health and recovery')} ›</Button>
  </div>
}

const workoutTitle = row => SPORT_LABEL[row.sport] ? t(SPORT_LABEL[row.sport])
  : row.sport === 'strength' ? t('Strength') : row.sport === 'walk' ? t('Walk') : row.sport === 'hybrid' ? t('Hybrid training') : row.activity
function workoutStats(row, profile) {
  return [
    { id: 'duration', label: t('Duration'), value: fmtSec(Math.round(row.seconds)) },
    ...(row.meters != null ? [{ id: 'distance', label: t('Distance'), value: distText(profile, row.meters / 1000) }] : []),
    ...(row.pace != null && ['run', 'walk', 'hike'].includes(row.sport) ? [{ id: 'pace', label: t('Pace'), value: fmtSec(Math.round(row.pace * (profile.unit === 'lb' ? 1.609344 : 1))) + (profile.unit === 'lb' ? '/mi' : '/km') }] : []),
    ...watchVitals(row),
  ]
}

function ImportedWorkout({ row, reload, close, candidates }) {
  const profile = useStore(s => s.S)
  const [choice, setChoice] = useState(row.routineId || '')
  const [completed, setCompleted] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const routines = effectiveRoutines(profile, row.d)
  const stats = workoutStats(row, profile)
  const save = async () => {
    setBusy(true)
    setError(false)
    try {
      await (candidates
        ? request('/completed-workout-link', 'POST', { id: row.id, workoutId: completed })
        : request('/workout-link', 'POST', { id: row.id, routineId: choice || null }))
      reload()
      if (candidates) notify(t('Watch and VANT workouts joined'))
      close()
    }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  const share = () => launch(done => <WorkoutStickers close={done} session={row} source="health"
    importedModel={{ title: workoutTitle(row), date: fmtDate(row.d, true), stats, lifts: [], records: [], streak: 0, levels: null }} />)
  return <>
    <h3>{workoutTitle(row)}</h3>
    <p>{when(row.start)} · {(row.platform==='health_connect'?L('From Health Connect','De Health Connect'):t('From Apple Health'))}{row.sourceName ? ' · ' + row.sourceName : ''}</p>
    <dl>{stats.map(item => <div key={item.id}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    {candidates ? <>
      <p>{t('More than one match. Choose the VANT workout that goes with this watch session.')}</p>
      <label>{t('Workout recorded in VANT')}
        <select className="input" value={completed} onChange={event => setCompleted(event.target.value)}>
          <option value="">{t('Choose the workout')}</option>
          {candidates.map(w => <option key={w.id} value={w.id}>{w.name} · {when(Number(w.start) || w.start)}</option>)}
        </select>
      </label>
      <Button variant="primary" disabled={busy || !completed} onClick={save}>{t('Join workouts')}</Button>
    </> : (routines.length > 0 || row.routineId) && <>
      <label>{t('Link to a planned session')}
        <select className="input" value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">{t('No linked session')}</option>
          {routines.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          {row.routineId && !routines.some(r => r.id === row.routineId) && <option value={row.routineId}>{t('Previously linked session')}</option>}
        </select>
      </label>
      <Button disabled={busy || choice === (row.routineId || '')} onClick={save}>{t('Save')}</Button>
    </>}
    {error && <p role="alert">{t('Could not complete the request. Try again.')}</p>}
    <Button onClick={share}>{t('Share as image')}</Button>
  </>
}

export function HealthSyncWorkoutRow({ row, reload, candidates }) {
  return <Row icon={SPORT_ICON[row.sport] || 'heart'} title={workoutTitle(row)}
    subtitle={[fmtDate(row.d), fmtSec(Math.round(row.seconds)), (row.platform==='health_connect'?L('From Health Connect','De Health Connect'):t('From Apple Health')), ...(candidates ? [t('Choose matching workout')] : [])].join(' · ')}
    onClick={() => launch(close => <ImportedWorkout row={row} reload={reload} close={close} candidates={candidates} />)} accessory="chevron" />
}
