import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { copyText } from '../lib/clipboard.js'
import { t } from '../lib/i18n.js'
import { todayISO, fmtDate, fmtNum, fmtDur } from '../lib/format.js'
import { effectiveRoutines, fmtSec } from '../lib/history.js'
import { SPORT_LABEL, SPORT_ICON } from '../lib/activities.js'
import { Button, Row, Section, Segmented } from './ui.jsx'
import { distText } from './ActivitySheet.jsx'
import LineChart from './LineChart.jsx'
import ShareWorkout from './ShareWorkout.jsx'

const ROOT = '/api/healthsync'
const appStore = 'https://apps.apple.com/mx/app/healthysync/id6776575569'
const launch = render => {
  const owner = useStore.getState().user?.id
  useUI.getState().openSheet(close => <OwnerSheet owner={owner} render={render} close={close} />)
}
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

function Connection({ close }) {
  const [refresh, setRefresh] = useState(0)
  const state = useHealthSync(true, 7, 1, refresh)
  const data = state?.data
  const [scopes, setScopes] = useState(null)
  const [consent, setConsent] = useState(false)
  const [credential, setCredential] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [deleteCheck, setDeleteCheck] = useState(false)
  const selected = scopes ?? (data?.scopes?.length ? data.scopes : ['workouts', 'recovery'])
  const reload = () => setRefresh(x => x + 1)
  const run = async task => {
    setBusy(true)
    setError(false)
    try { await task(); reload() }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  const copy = async value => notify(t(await copyText(value) ? 'Copied' : 'Could not copy'))
  return <>
    <h3>VANT Connect · {t('Apple Health')}</h3>
    <p role="status">{connectionState(data, state?.error)}</p>
    {data?.lastSync != null && <p>{t('Last sync received')} · {when(data.lastSync)}</p>}
    {data?.lastData != null && <p>{t('Latest health data')} · {when(data.lastData)}</p>}
    {data?.workoutCount > 0 && <p>{t('{0} workouts imported', data.workoutCount)}</p>}
    {!!data?.metrics?.length && <p>{data.metrics.map(key => metricNames[key]?.() ?? key).join(' · ')}</p>}
    {!!data?.sources?.length && <p>{t('Sources')} · {data.sources.join(' · ')}</p>}
    <fieldset disabled={busy || !data}>
      <legend>{t('Data to import from Apple Health')}</legend>
      {Object.entries(scopeOptions).map(([key, label]) => <label key={key} style={{ display: 'block' }}>
        <input type="checkbox" checked={selected.includes(key)}
          onChange={event => setScopes(event.target.checked ? [...selected, key] : selected.filter(value => value !== key))} /> {label()}
      </label>)}
    </fieldset>
    <p className="small muted">{t('The selected health data is stored in your private VANT profile for training and recovery. You can disconnect and delete it here.')}</p>
    <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> {t('I consent to importing the selected health data into VANT.')}</label>
    <Button disabled={busy || !data || !consent || !selected.length}
      onClick={() => run(async () => setCredential(await request('/connect', 'POST', { consent: true, scopes: selected })))}>
      {data?.connected ? t('Regenerate token') : t('Generate token')}
    </Button>
    {credential && <>
      <Button onClick={() => copy(credential.url)}>{t('Copy server URL')}</Button>
      <input className="input" aria-label={t('Server URL')} value={credential.url} readOnly />
      <Button onClick={() => copy(credential.token)}>{t('Copy token')}</Button>
      <input className="input" type="password" aria-label={t('Sync token')} value={credential.token} readOnly />
    </>}
    <p className="small">{t('In HealthySync, choose Your Own Backend. Paste the server URL and token, tap Save and Test, then select the corresponding Apple Health permissions and run Sync Last 24 Hours.')}</p>
    <p><a href={appStore} target="_blank" rel="noreferrer">{t('Download HealthySync')}</a></p>
    <Button onClick={reload} disabled={busy}>{t('Refresh received data')}</Button>
    <p className="small muted">{t('To read new data from Apple Health, sync in HealthySync. iOS controls when background sync runs.')}</p>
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
      })}>{t('Delete')}</Button>
      <Button disabled={busy} variant="ghost" onClick={() => setDeleteCheck(false)}>{t('Cancel')}</Button>
    </div>}
    {error && <p role="alert">{t('Could not complete the request. Try again.')}</p>}
    <Button variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

export function HealthSyncIntegration() {
  const on = useHealthSyncEnabled()
  if (!on) return null
  return <Section title="VANT Connect">
    <Row icon="heart" title={t('Apple Health')} subtitle="HealthySync" accessory="chevron"
      onClick={() => launch(close => <Connection close={close} />)} />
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
    ...(row.kcal != null ? [{ id: 'energy', label: t('Active calories'), value: fmtNum(row.kcal) + ' kcal' }] : []),
    ...(row.avgHr != null ? [{ id: 'hr', label: t('Average heart rate'), value: t('{0} bpm', Math.round(row.avgHr)) }] : []),
    ...(row.maxHr != null ? [{ id: 'hrMax', label: t('Maximum heart rate'), value: t('{0} bpm', Math.round(row.maxHr)) }] : []),
  ]
}

function ImportedWorkout({ row, reload, close }) {
  const profile = useStore(s => s.S)
  const [choice, setChoice] = useState(row.routineId || '')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const routines = effectiveRoutines(profile, row.d)
  const stats = workoutStats(row, profile)
  const save = async () => {
    setBusy(true)
    setError(false)
    try { await request('/workout-link', 'POST', { id: row.id, routineId: choice || null }); reload(); close() }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  const share = () => launch(done => <ShareWorkout close={done} w={{ id: row.id, d: row.d, entries: [] }}
    importedModel={{ title: workoutTitle(row), date: fmtDate(row.d, true), stats, lifts: [], records: [], streak: 0, levels: null }} />)
  return <>
    <h3>{workoutTitle(row)}</h3>
    <p>{when(row.start)} · {t('From Apple Health')}{row.sourceName ? ' · ' + row.sourceName : ''}</p>
    <dl>{stats.map(item => <div key={item.id}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    {(routines.length > 0 || row.routineId) && <>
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

export function HealthSyncWorkoutRow({ row, reload }) {
  return <Row icon={SPORT_ICON[row.sport] || 'heart'} title={workoutTitle(row)}
    subtitle={[fmtDate(row.d), fmtSec(Math.round(row.seconds)), t('From Apple Health')].join(' · ')}
    onClick={() => launch(close => <ImportedWorkout row={row} reload={reload} close={close} />)} accessory="chevron" />
}
