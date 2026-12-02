import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { copyText } from '../lib/clipboard.js'
import { t } from '../lib/i18n.js'
import { todayISO, fmtDate, fmtNum, fmtDur } from '../lib/format.js'
import { closeThenNav } from '../lib/nav.js'
import { dayOffset, refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { watchVitals } from '../lib/share-card.js'
import { effectiveRoutines, fmtSec } from '../lib/history.js'
import { SPORT_LABEL, SPORT_ICON } from '../lib/activities.js'
import { installedApp } from '../lib/media-prefetch.js'
import { MOBILE } from '../lib/mobile.js'
import { Button, Row, Section, Segmented } from './ui.jsx'
import { distText } from './ActivitySheet.jsx'
import LineChart from './LineChart.jsx'
import ShareWorkout from './ShareWorkout.jsx'
import dashboardImage from '../assets/healthsync-guide/dashboard.jpg'
import welcomeImage from '../assets/healthsync-guide/welcome.jpg'
import destinationChoiceImage from '../assets/healthsync-guide/destination-choice.jpg'
import destinationFormImage from '../assets/healthsync-guide/destination-form.jpg'
import fitnessImage from '../assets/healthsync-guide/fitness.jpg'
import healthAccessImage from '../assets/healthsync-guide/health-access.jpg'
import historyPermissionImage from '../assets/healthsync-guide/history-permission.jpg'
import historicalImage from '../assets/healthsync-guide/historical.jpg'
import connectionErrorImage from '../assets/healthsync-guide/connection-error.jpg'
import connectionSuccessImage from '../assets/healthsync-guide/connection-success.jpg'

function GuideImage({ src, description, highlight }) {
  return <figure className="healthsync-example">
    <div className="healthsync-example-image">
      <img src={src} alt={description} loading="lazy" />
      {highlight && <span className={'healthsync-highlight ' + highlight} aria-hidden="true" />}
    </div>
    <figcaption>{description}</figcaption>
  </figure>
}

const ROOT = '/api/healthsync'
const appStore = 'https://apps.apple.com/mx/app/healthysync/id6776575569'
const launch = render => {
  const owner = useStore.getState().user?.id
  useUI.getState().openSheet(close => <OwnerSheet owner={owner} render={render} close={close} />)
}
export const openHealthWorkoutDay = launch
function OwnerSheet({ owner, render, close }) {
  const current = useStore(s => s.user?.id)
  return owner && current === owner ? render(close) : null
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

export function useHealthSyncEnabled() {
  return useStore(s => !!s.user && !!s.config?.healthsync)
}

export function useHealthSync(enabled, days = 30, page = 1, refresh = 0) {
  const userId = useStore(s => s.user?.id)
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    api(ROOT + '?days=' + days + '&page=' + page + '&through=' + todayISO(), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ userId, data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ userId, error: true }) })
    return () => controller.abort()
  }, [enabled, userId, days, page, refresh])
  return enabled && result?.userId === userId ? result : null
}

const scopeOptions = {
  workouts: () => t('Workouts and workout summaries'),
  recovery: () => t('HRV, resting heart rate, sleep and respiratory rate'),
  activity: () => t('Steps, active calories and exercise minutes'),
  body: () => t('Body weight'),
  advanced: () => t('Pulse samples, power, cadence, speed, wrist temperature and blood oxygen'),
}

function connectionState(data, error) {
  if (error) return t('Could not reach your server')
  if (!data) return t('Loading…')
  if (data.disconnected) return t('Disconnected')
  if (!data.connected) return t('Not connected')
  if (!data.lastSync) return t('Waiting for first sync')
  if (!data.lastData) return t('Sync received without usable data')
  if (Date.now() - data.lastData > 3 * 86400e3) return t('Health data is out of date')
  return t('Sync received')
}

function Connection({ close, onConnect }) {
  const [refresh, setRefresh] = useState(0)
  const state = useHealthSync(true, 7, 1, refresh)
  const data = state?.data
  const [scopes, setScopes] = useState(null)
  const [credential, setCredential] = useState(null)
  const [credentialScopes, setCredentialScopes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [deleteCheck, setDeleteCheck] = useState(false)
  const [step, setStep] = useState(null)
  const [previousSync, setPreviousSync] = useState(null)
  const [checkedSync, setCheckedSync] = useState(false)
  const [history, setHistory] = useState(false)
  const [historyDays, setHistoryDays] = useState(30)
  const headingRef = useRef(null)
  const setupStep = step ?? (data && (!data.connected || !data.lastSync) ? 1 : null)
  const syncReceived = !!data?.lastData && !!data?.lastSync && data.lastSync !== previousSync
  const selected = scopes ?? (data?.scopes?.length ? data.scopes : ['workouts', 'recovery'])
  useLayoutEffect(() => {
    const container = headingRef.current?.closest('.sheet, .center')
    if (container) container.scrollTop = 0
  }, [setupStep, history])
  const reload = () => setRefresh(x => x + 1)
  const run = async task => {
    setBusy(true)
    setError(false)
    try { await task(); reload() }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  const copy = async value => notify(t(await copyText(value) ? 'Copied' : 'Could not copy'))
  const verify = () => { reload(); refreshHealthWorkouts() }
  const done = () => { setCredential(null); setHistory(false); setStep(null) }
  if (history) return <>
    <h3 ref={headingRef}>{t('Bring past workouts')}</h3>
    <p>{t('Start with {0} days. You can bring older workouts whenever you want.', 30)}</p>
    <label>{t('How far back?')}
      <select className="input" value={historyDays} onChange={event => setHistoryDays(Number(event.target.value))}>
        {[30, 90, 365].map(days => <option key={days} value={days}>{t('{0} days', days)}</option>)}
      </select>
    </label>
    <ol className="healthsync-steps">
      <li>{t('Open HealthySync. Under Sync, tap Sync historical data. The next screen is called Historical Sync.')}
        <GuideImage src={dashboardImage} highlight="history" description={t('Example: tap Sync historical data in HealthySync.')} />
      </li>
      <li>{t('Tap Start Date and pick {0}. Leave End Date set to today. For more history, pick an earlier start date.', fmtDate(dayOffset(todayISO(), -historyDays), true, true))}
        <GuideImage src={historicalImage} highlight="historical-dates" description={t('Example: choose the start and end dates in Historical Sync.')} />
      </li>
      <li>{t('Leave Data detail on Daily summaries to bring your workouts. Tap Keep Screen On & Sync and keep HealthySync open until you see Historical Sync Complete.')}
        <GuideImage src={historicalImage} highlight="historical-sync" description={t('Tap Keep Screen On & Sync. The green message appears after it finishes.')} />
      </li>
      <li>{t('Come back to VANT and tap View workout history. Your workouts will also appear in Progress → Activity → Time.')}</li>
    </ol>
    <Button variant="primary" onClick={() => { refreshHealthWorkouts(); closeThenNav(close, '/history') }}>{t('View workout history')}</Button>
    <Button variant="ghost" onClick={() => setHistory(false)}>{t('Back')}</Button>
  </>
  return <>
    <h3 ref={headingRef}>VANT Connect · {t('Apple Health')}</h3>
    {(!setupStep || state?.error) && <p role="status">{connectionState(data, state?.error)}</p>}
    {setupStep && <p className="small muted">{t('Step {0} of 3', setupStep)}</p>}
    {setupStep === 1 && <>
      <h4>{t('Install HealthySync')}</h4>
      <p>{t('Set this up once. Your workouts and recovery data help you see how you performed, how ready you are, and when to train harder or take it easy.')}</p>
      <p>{t('Tap Download HealthySync. In the App Store, tap Get and confirm if asked. Then open HealthySync on your iPhone.')}</p>
      <p><a className="btn tinted" href={appStore} target="_blank" rel="noreferrer">{t('Download HealthySync')}</a></p>
      <ol className="healthsync-steps">
        <li>{t('Open HealthySync. On the welcome screen, tap Continue.')}
          <GuideImage src={welcomeImage} highlight="welcome" description={t('Tap Continue on the welcome screen.')} />
        </li>
        <li>{t('On Storage Destination, tap My own backend. If you already set up HealthySync, open Settings → Storage Destination.')}
          <GuideImage src={destinationChoiceImage} highlight="choice" description={t('Choose My own backend to send data to VANT.')} />
        </li>
        <li>{t('For now, leave HealthySync open on this screen.')}</li>
      </ol>
      <p>{t('The recommended choices are Workouts and Recovery. You can change what you share below.')}</p>
      {data?.connected && !credential && <p>{t('Accepting again creates a new code. You will need to paste it into HealthySync to keep syncing.')}</p>}
      <fieldset disabled={busy || !data}>
        <legend>{t('Data to import from Apple Health')}</legend>
        {Object.entries(scopeOptions).map(([key, label]) => <label key={key} className="row" style={{ minHeight: 44, gap: 8 }}>
          <input type="checkbox" checked={selected.includes(key)}
            onChange={event => setScopes(event.target.checked ? [...selected, key] : selected.filter(value => value !== key))} /> {label()}
        </label>)}
      </fieldset>
      <p className="small muted">{t('By tapping Ready, continue with setup, you let VANT save the data checked above in your private profile. You can disconnect or delete it here at any time.')}</p>
      <Button variant="primary" disabled={busy || !data || !selected.length}
        onClick={() => run(async () => {
          if (credential && credentialScopes?.length === selected.length && selected.every(scope => credentialScopes.includes(scope))) {
            setStep(2)
            return
          }
          setCredential(await request('/connect', 'POST', { consent: true, scopes: selected }))
          setCredentialScopes([...selected])
          setPreviousSync(data.lastSync ?? null)
          setCheckedSync(false)
          setStep(2)
          onConnect?.()
        })}>
        {t('Ready, continue with setup')}
      </Button>
    </>}
    {!setupStep && <>
      {data?.lastSync != null && <p>{t('Last sync received')} · {when(data.lastSync)}</p>}
      {data?.lastData != null && <p>{t('Latest health data')} · {when(data.lastData)}</p>}
      {data?.workoutCount > 0 && <p>{t('{0} workouts imported', data.workoutCount)}</p>}
      {!!data?.metrics?.length && <p>{data.metrics.map(key => metricNames[key]?.() ?? key).join(' · ')}</p>}
      {!!data?.sources?.length && <p>{t('Sources')} · {data.sources.join(' · ')}</p>}
    </>}
    {setupStep === 2 && credential && <>
      <h4>{t('Set up Your Own Backend')}</h4>
      <ol className="healthsync-steps">
        <li>
          {t('Come back to VANT and tap Copy server URL. Go back to HealthySync, press and hold the Backend URL field, then tap Paste.')}
          <Button onClick={() => copy(credential.url)}>{t('Copy server URL')}</Button>
          <input className="input" aria-label={t('Server URL')} value={credential.url} readOnly />
          <GuideImage src={destinationFormImage} highlight="url" description={t('Paste your VANT address in Backend URL.')} />
        </li>
        <li>
          {t('Come back to VANT and tap Copy private code. Go back to HealthySync and paste it into Auth token, just like you pasted the URL. Keep this code private.')}
          <Button onClick={() => copy(credential.token)}>{t('Copy private code')}</Button>
          <input className="input" type="password" aria-label={t('Sync token')} value={credential.token} readOnly />
          <GuideImage src={destinationFormImage} highlight="token" description={t('Paste your private code in Auth token.')} />
        </li>
        <li>{t('In HealthySync, tap Save and Test. When it succeeds, tap Continue if it appears. Then come back to VANT.')}
          <GuideImage src={destinationFormImage} highlight="save-test" description={t('Tap Save and Test after pasting both values.')} />
          <p>{t('If you see this red connection error on Where should your health data go?, tap Save and Test again.')}</p>
          <GuideImage src={connectionErrorImage} highlight="retry-error" description={t('Example of a connection error. Tap Save and Test again.')} />
          <p>{t('When the green message says the test was accepted, tap Continue. If the error persists, check your connection, address and private code, then try again.')}</p>
          <GuideImage src={connectionSuccessImage} highlight="retry-success" description={t('Example of a successful test. Tap Continue.')} />
        </li>
      </ol>
      <Button variant="primary" onClick={() => setStep(3)}>{t('Continue to first sync')}</Button>
    </>}
    {setupStep === 3 && <>
      <h4>{t('Run your first sync')}</h4>
      {!(checkedSync && syncReceived) && <ol className="healthsync-steps">
        <li>{t('In HealthySync, on Choose Health data, tap Fitness if you chose recovery, or Core if you only want workouts. For breathing rate, also open Respiratory under Or pick by category, turn on Respiratory Rate and go back.')}
          <GuideImage src={fitnessImage} highlight="fitness" description={t('Choose Fitness for workouts and recovery, then tap Allow Health Access.')} />
        </li>
        <li>{t('Tap Allow Health Access. On the iPhone permission screen, turn on Workouts, Heart Rate, Active Energy and the distance types you use. For recovery, also allow Sleep, Heart Rate Variability and Resting Heart Rate. Follow the button on your screen to continue.')}
          <GuideImage src={healthAccessImage} highlight="continue-access" description={t('Turn on your chosen Health data, then tap Continue. Your list may look different.')} />
        </li>
        <li>{t('If your iPhone asks how much history to share, choose Past 30 Days and Future Data for 30 days, or All Recorded Data and Future Data for older workouts. Then tap Allow.')}
          <GuideImage src={historyPermissionImage} highlight="history-options" description={t('Choose how much history to share and tap Allow.')} />
        </li>
        <li>{t('In the HealthySync main screen, scroll to Sync and tap Sync Last 24 Hours. Wait for it to finish, then come back to VANT.')}
          <GuideImage src={dashboardImage} highlight="sync" description={t('Example: tap Sync Last 24 Hours in HealthySync.')} />
        </li>
      </ol>}
      {!(checkedSync && syncReceived) && <details>
        <summary>{t('I already set up HealthySync before')}</summary>
        <p>{t('If HealthySync was already set up, open Settings → Health Data. Tap the categories to turn on the same data, then tap Save selection. Approve the requested access on your iPhone.')}</p>
      </details>}
      {!(checkedSync && syncReceived) && <Button variant="primary" onClick={() => { setCheckedSync(true); verify() }}>{t('Check first sync')}</Button>}
      {checkedSync && <p role="status">{syncReceived ? t('First sync received') : t('Waiting for first sync')}</p>}
      {checkedSync && !syncReceived && <p>{t('Still waiting? Check that HealthySync finished sending. Then come back and tap Check first sync again.')}</p>}
      {checkedSync && syncReceived && <>
        <p>{t('Setup is done. HealthySync will try to send new data in the background when your iPhone allows it.')}</p>
        <details>
          <summary>{t('Check automatic sync')}</summary>
          <p>{t('In HealthySync, open Settings → Sync Controls → Background Sync. Leave Hourly best-effort selected. If it was set to Manual only, choose Hourly best-effort and tap Apply frequency.')}</p>
        </details>
        <Button variant="primary" onClick={() => setHistory(true)}>{t('Bring past workouts')}</Button>
        <Button variant="ghost" onClick={done}>{t('Done')}</Button>
      </>}
    </>}
    {setupStep > 1 && <Button variant="ghost" onClick={() => setStep(setupStep - 1)}>{t('Back')}</Button>}
    {!setupStep && <>
      {data?.connected && data?.lastSync && <>
        <Button variant="primary" onClick={() => setHistory(true)}>{t('Bring past workouts')}</Button>
        <Button variant="ghost" onClick={() => setStep(1)}>{t('Review setup guide')}</Button>
      </>}
      <Button onClick={verify} disabled={busy}>{t('Refresh received data')}</Button>
      <p className="small muted">{t('To read new data from Apple Health, sync in HealthySync. iOS controls when background sync runs.')}</p>
    </>}
    {(!setupStep || setupStep === 1) && <>
      {data?.connected && <Button disabled={busy} onClick={() => run(async () => {
        await request('/disconnect', 'POST')
        setCredential(null)
      })}>{t('Disconnect')}</Button>}
      {(data?.connected || data?.disconnected || data?.lastSync) && <Button disabled={busy} variant="ghost" onClick={() => setDeleteCheck(true)}>{t('Delete imported health data')}</Button>}
      {deleteCheck && <div role="group" aria-label={t('Delete imported health data')}>
        <p>{t('This removes the Apple Health data in VANT and revokes the token.')}</p>
        <Button disabled={busy} onClick={() => run(async () => {
          await request('', 'DELETE')
          setDeleteCheck(false)
          setCredential(null)
          refreshHealthWorkouts()
        })}>{t('Delete')}</Button>
        <Button disabled={busy} variant="ghost" onClick={() => setDeleteCheck(false)}>{t('Cancel')}</Button>
      </div>}
    </>}
    {error && <p role="alert">{t('Could not complete the request. Try again.')}</p>}
    <Button variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

const openConnection = onConnect => launch(close => <Connection close={close} onConnect={onConnect} />)

export function HealthSyncWelcome() {
  const enabled = useHealthSyncEnabled()
  const userId = useStore(s => s.user?.id)
  const [dismissedFor, setDismissedFor] = useState(null)
  const [offeredTo, setOfferedTo] = useState(null)
  const storageKey = 'vant.healthsync.welcome.' + userId
  const eligible = enabled && !!userId && !MOBILE && /iPhone/i.test(globalThis.navigator?.userAgent || '') && installedApp()
  useEffect(() => {
    if (!eligible || dismissedFor === userId) return
    try { if (localStorage.getItem(storageKey) === '1') return } catch { /* storage may be unavailable */ }
    const controller = new AbortController()
    api(ROOT + '?setup=1', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setOfferedTo(data?.connected === false ? userId : null)
    }).catch(() => {})
    return () => controller.abort()
  }, [eligible, userId, dismissedFor, storageKey])
  if (!eligible || offeredTo !== userId || dismissedFor === userId) return null
  function dismiss() {
    setDismissedFor(userId)
    try { localStorage.setItem(storageKey, '1') } catch { /* still dismissed for this view */ }
  }
  return <div className="card">
    <h3>{t('Apple Health')}</h3>
    <p className="small muted">{t('Set up HealthySync once to bring your Apple Watch workouts into VANT.')}</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <Button variant="tinted" onClick={() => openConnection(dismiss)}>{t('Connect Apple Health')}</Button>
      <Button variant="ghost" onClick={dismiss}>{t('Set up later')}</Button>
    </div>
  </div>
}

export function HealthSyncIntegration() {
  const on = useHealthSyncEnabled()
  if (!on) return null
  return <Section title="VANT Connect">
    <Row icon="heart" title={t('Apple Health')} subtitle="HealthySync" accessory="chevron"
      onClick={() => openConnection()} />
  </Section>
}

function Recovery({ close }) {
  const [days, setDays] = useState(30)
  const [refresh, setRefresh] = useState(0)
  const state = useHealthSync(true, days, 1, refresh)
  const data = state?.data
  const daily = data?.daily || []
  const lastSleep = daily.findLast(row => row.sleep != null)
  const periodWorkouts = (data?.workouts || []).filter(w => Date.parse(todayISO()) - Date.parse(w.d) < days * 86400e3)
  const readouts = [
    ['hrv', t('HRV (SDNN)'), 'ms', 1], ['restingHr', t('Resting heart rate'), 'bpm', 1], ['sleep', t('Sleep'), 'h', 3600],
  ]
  return <>
    <h3>{t('Health and recovery')}</h3>
    <p role="status">{connectionState(data, state?.error)}</p>
    <Segmented value={days} options={rangeOptions.map(value => ({ value, label: t('{0} days', value) }))} onChange={setDays} />
    {readouts.map(([key, title, unit, divisor]) => {
      const points = daily.filter(row => row[key] != null).map(row => ({ t: Date.parse(row.d + 'T12:00:00'), d: row.d, y: row[key] / divisor }))
      const latest = points.at(-1)
      return <div key={key} className="card">
        <h4>{title}</h4>
        <p>{latest ? fmtNum(Math.round(latest.y * 10) / 10) + ' ' + unit + ' · ' + fmtDate(latest.d, true) : t('No data available')}</p>
        {points.length > 1 && <LineChart points={points} unit={unit} />}
      </div>
    })}
    {lastSleep?.phases && <div className="card">
      <h4>{t('Sleep stages')}</h4>
      <p>{when(lastSleep.sleepStart)} – {when(lastSleep.sleepEnd)}</p>
      <ul>{Object.entries(lastSleep.phases).map(([key, value]) =>
        <li key={key}>{phases[key]?.()} · {fmtDur(value * 1000)}</li>)}</ul>
    </div>}
    {periodWorkouts.length > 0 && <div className="card">
      <h4>{t('Recent workouts')}</h4>
      <p>{t('Recorded training time')} · {fmtDur(periodWorkouts.reduce((sum, row) => sum + row.seconds * 1000, 0))}</p>
      {periodWorkouts.slice(0, 3).map(row => <HealthSyncWorkoutRow key={row.id} row={row} reload={() => setRefresh(value => value + 1)} />)}
    </div>}
    {data?.truncated && <p className="small">{t('Some older samples are outside this view.')}</p>}
    <Button onClick={() => setRefresh(value => value + 1)}>{t('Refresh received data')}</Button>
    <Button variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

export function HealthSyncRecoveryLink() {
  const on = useHealthSyncEnabled()
  return on ? <Row icon="heart" title={t('Health and recovery')} accessory="chevron"
    onClick={() => launch(close => <Recovery close={close} />)} /> : null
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
  const share = () => launch(done => <ShareWorkout close={done} w={{ id: row.id, d: row.d, entries: [] }}
    importedModel={{ title: workoutTitle(row), date: fmtDate(row.d, true), stats, lifts: [], records: [], streak: 0, levels: null }} />)
  return <>
    <h3>{workoutTitle(row)}</h3>
    <p>{when(row.start)} · {t('From Apple Health')}{row.sourceName ? ' · ' + row.sourceName : ''}</p>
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
    subtitle={[fmtDate(row.d), fmtSec(Math.round(row.seconds)), t('From Apple Health'), ...(candidates ? [t('Choose matching workout')] : [])].join(' · ')}
    onClick={() => launch(close => <ImportedWorkout row={row} reload={reload} close={close} candidates={candidates} />)} accessory="chevron" />
}
