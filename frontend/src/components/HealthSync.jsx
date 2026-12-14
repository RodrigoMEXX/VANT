import HealthSyncWizard from './HealthSyncWizard.jsx'
import { readGuide } from '../lib/healthsync-guide-state.js'
import HealthSyncFreshnessNotice from './HealthSyncFreshnessNotice.jsx'
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { api } from '../lib/api.js'
import { dayOffset, HEALTHSYNC_UPDATED, refreshHealthWorkouts, useHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { t } from '../lib/i18n.js'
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

export function useHealthSync(enabled, days = 30, page = 1, refresh = 0, statusOnly = false) {
  const userId = useStore(s => s.user?.id)
  const [result, setResult] = useState(null)
  const [resume, setResume] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const reload = () => { if (!document.hidden) setResume(value => value + 1) }
    window.addEventListener('focus', reload)
    document.addEventListener('visibilitychange', reload)
    window.addEventListener(HEALTHSYNC_UPDATED, reload)
    return () => {
      window.removeEventListener('focus', reload)
      document.removeEventListener('visibilitychange', reload)
      window.removeEventListener(HEALTHSYNC_UPDATED, reload)
    }
  }, [enabled])
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    api(ROOT + (statusOnly ? '?status=1' : '?days=' + days + '&page=' + page + '&through=' + todayISO()), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ userId, data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ userId, error: true }) })
    return () => controller.abort()
  }, [enabled, userId, days, page, refresh, statusOnly, resume])
  return enabled && result?.userId === userId ? result : null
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

function Connection({ close, onConnect, showHistory }) {
  return <HealthSyncWizard close={close} onConnect={onConnect} showHistory={showHistory} useHealthSync={useHealthSync} request={request} />
}

export function usePendingHealthGuide() {
  const owner = useStore(s => s.user?.id)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const check = () => { try { setPending(!!readGuide(localStorage, owner)) } catch { setPending(false) } }
    check()
    window.addEventListener('focus', check)
    window.addEventListener('vant-health-guide-change', check)
    document.addEventListener('visibilitychange', check)
    return () => { window.removeEventListener('focus', check); window.removeEventListener('vant-health-guide-change', check); document.removeEventListener('visibilitychange', check) }
  }, [owner])
  return pending
}

export const openHealthHistory = () => launch(close => <Connection close={close} showHistory />)
export const openConnection = onConnect => launch(close => <Connection close={close} onConnect={onConnect} />)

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
      <h4>{t('Apple Health workouts')}</h4>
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
  const pending = usePendingHealthGuide()
  const state = useHealthSync(true, 30)
  const daily = state?.data?.daily || []
  const values = [
    ['hrv', t('HRV (SDNN)'), 'ms', 1],
    ['restingHr', t('Resting heart rate'), 'bpm', 1],
    ['sleep', t('Sleep'), 'h', 3600],
  ]
  return <div className="card">
    <h2>{t('Health and recovery')}</h2>
    <p role="status" className="small muted">{connectionState(state?.data, state?.error)}</p>
    <HealthSyncFreshnessNotice health={state} />
    {pending && <Button variant="tinted" onClick={() => openConnection()}>Continuar con la conexión</Button>}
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

export function SmartMergeControls({ row, reload, close }) {
  const match = row.smartMerge
  const suggestions = match?.candidates || []
  const [chosen, setChosen] = useState(suggestions.length === 1 ? suggestions[0].occurrenceId : '')
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const selected = suggestions.find(option => option.occurrenceId === chosen)
  const linked = match?.status === 'linked' || match?.status === 'review'
  async function decide(action, option) {
    setPending(true)
    setFailed(false)
    try {
      await api('/api/healthsync/smart-merge', { method: 'POST', body: JSON.stringify({
        id: row.id, action, occurrenceId: option?.occurrenceId, revisionId: option?.revisionId,
      }) })
      reload?.()
      refreshHealthWorkouts()
      close?.()
    } catch { setFailed(true) }
    finally { setPending(false) }
  }
  if (!match || (!suggestions.length && !linked)) return null
  return <>
    {linked && <p>{match.status === 'review' ? t('Review watch link') : t('Watch statistics linked')}{match.name && ' · ' + match.name}</p>}
    {!!suggestions.length && <>
      {suggestions.length === 1
        ? <p>{suggestions[0].name} · {fmtDate(suggestions[0].date, true)}{(suggestions[0].localTime || suggestions[0].slot) && ' · ' + (suggestions[0].localTime || suggestions[0].slot)}</p>
        : <label>{t('Choose the scheduled session')}
          <select className="input" value={chosen} onChange={event => setChosen(event.target.value)}>
            <option value="">{t('Choose the workout')}</option>
            {suggestions.map(option => <option key={option.occurrenceId} value={option.occurrenceId}>
              {option.name} · {fmtDate(option.date, true)} {option.localTime || option.slot || ''}
            </option>)}
          </select>
        </label>}
      <Button disabled={!selected || pending} onClick={() => decide('confirm', selected)}>{t('Link session')}</Button>
      {!linked && <Button disabled={!selected || pending} onClick={() => decide('reject', selected)}>{t('This is another activity')}</Button>}
    </>}
    {linked && <Button disabled={pending} onClick={() => decide('unlink')}>{t('Unlink session')}</Button>}
    {failed && <p role="alert">{t('Could not complete the request. Try again.')}</p>}
  </>
}

function ImportedWorkout({ row, reload, close, candidates }) {
  const profile = useStore(s => s.S)
  const [choice, setChoice] = useState(row.routineId || '')
  const [completed, setCompleted] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const routines = effectiveRoutines(profile, row.d)
  const stats = workoutStats(row.pace == null && row.elapsedPaceSecondsPerKm != null
    ? { ...row, pace: row.elapsedPaceSecondsPerKm } : row, profile)
  const source = row.provider === 'health-connect' ? 'Health Connect' : t('From Apple Health')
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
    <p>{when(row.start)} · {source}{row.sourceName ? ' · ' + row.sourceName : ''}</p>
    <dl>{stats.map(item => <div key={item.id}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    <SmartMergeControls row={row} reload={reload} close={close} />
    {(!row.smartMerge || (row.smartMerge.status === 'independent' && (candidates || row.routineId || row.completedWorkoutId))) &&
      (candidates ? <>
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
    </>)}
    {error && <p role="alert">{t('Could not complete the request. Try again.')}</p>}
    <Button onClick={share}>{t('Share as image')}</Button>
  </>
}

export function HealthSyncWorkoutRow({ row, reload, candidates }) {
  return <Row icon={SPORT_ICON[row.sport] || 'heart'} title={row.smartMerge?.status === 'linked' ? row.smartMerge.name || workoutTitle(row) : workoutTitle(row)}
    subtitle={[fmtDate(row.d), fmtSec(Math.round(row.seconds)), row.provider === 'health-connect' ? 'Health Connect' : t('From Apple Health'),
      ...(row.smartMerge?.status === 'linked' ? [t('Watch statistics linked')] : []), ...(candidates ? [t('Choose matching workout')] : [])].join(' · ')}
    onClick={() => launch(close => <ImportedWorkout row={row} reload={reload} close={close} candidates={candidates} />)} accessory="chevron" />
}
