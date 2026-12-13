import ReadinessCard from './ReadinessCard.jsx'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { openConnection, openHealthHistory, usePendingHealthGuide, useHealthSync, useHealthSyncEnabled } from './HealthSync.jsx'
import { canStartSupervisedWorkout } from '../lib/supervised.js'
import Icon from './Icon.jsx'
import { formOf, isRough } from '../lib/daily-form.js'
import { assignedToday } from '../lib/assigned-today.js'
import { modeOf, workoutDuration } from '../lib/history.js'
import { dayOffset } from '../lib/use-healthsync-workouts.js'
import { fmtDate, fmtDur, fmtNum, todayISO } from '../lib/format.js'
import { t, tn } from '../lib/i18n.js'
import { startFlow, workoutDetailSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'
import HealthSyncFreshnessNotice from './HealthSyncFreshnessNotice.jsx'
import VantStatus from './VantStatus.jsx'
import './AssignedToday.css'

const status = {
  offline: 'Offline. The latest plan could not be checked.',
  error: 'The latest plan could not be checked.',
  auth: 'Sign in again to check your plan.',
  held: 'Waiting for your profile to finish syncing.',
  pending: 'Waiting for your profile to finish syncing.',
  loading: 'Loading your plan…',
  unavailable: 'Today’s assignment cannot be started yet.',
  rest: 'No session today',
  'no-plan': 'Your coach has not assigned a programme yet.',
}

function prescription(entries = []) {
  const strength = entries.filter(entry => modeOf(entry.target || entry) === 'reps').length
  const timed = entries.length - strength
  return [
    strength ? tn('{0} strength exercise', '{0} strength exercises', strength) : null,
    timed ? tn('{0} timed or distance exercise', '{0} timed or distance exercises', timed) : null,
  ].filter(Boolean).join(' · ')
}

function readinessSummary(state, today, health, enabled) {
  const form = formOf(state, today)
  if (isRough(form)) return t('Your check-in points to a tougher day.')
  if (form?.energy != null && form.energy <= 2) return t('You reported low energy today.')
  if (form?.energy != null && form.energy >= 4) return t('You reported good energy today.')
  if (form) return t('Your check-in is recorded. Review today’s readings below.')
  if (enabled && !health) return t('Loading today’s readings…')
  if (health?.error) return t('Could not reach your server')
  const current = health?.data?.daily?.find(row => row.d === today)
  return current && (Number.isFinite(current.sleep) || Number.isFinite(current.hrv))
    ? t('Today’s readings are available. Add your check-in to complete the picture.')
    : t('Not enough data to summarize today.')
}

function SleepHistory({ daily, today, canImport }) {
  const values = new Map(daily.map(row => [row.d, row.sleep]))
  const days = Array.from({ length: 7 }, (_, i) => dayOffset(today, i - 6))
  const recorded = days.map(day => values.get(day) || 0)
  const max = Math.max(0, ...recorded)
  return <figure className="assigned-sleep-chart">
    <figcaption><span>{t('Sleep')}</span><small>{t('Last 7 days')}</small></figcaption>
    {max > 0 ? <div className="assigned-sleep-bars" role="img" aria-label={days.map(day =>
      fmtDate(day) + ': ' + (values.get(day) > 0 ? fmtDur(values.get(day) * 1000) : t('No data available'))).join(' · ')}>
      {days.map(day => {
        const seconds = values.get(day)
        return <span key={day} data-missing={seconds > 0 ? undefined : true}
          style={seconds > 0 ? { height: seconds / max * 100 + '%' } : undefined} />
      })}
    </div> : <p className="small muted">{t('No sleep history yet.')}</p>}
    {canImport && recorded.some(seconds => seconds <= 0) &&
      <Button variant="ghost" onClick={openHealthHistory}>{t('Import earlier sleep')}</Button>}
  </figure>
}

function Recovery({ state, today, readinessBlocked }) {
  const user = useStore(s => s.user)
  const server = useStore(s => s.sync?.server)
  const enabled = useHealthSyncEnabled()
  const pending = usePendingHealthGuide()
  const health = useHealthSync(enabled, 7, 1, today)
  const daily = health?.data?.daily || []
  const sleep = daily.findLast(row => Number.isFinite(row.sleep))
  const hrv = daily.findLast(row => Number.isFinite(row.hrv))
  const from = dayOffset(today, -6)
  const logged = state.workouts.filter(w => w.d >= from && w.d <= today)
    .map(workoutDuration).filter(ms => ms > 0)
  const trainingMs = logged.reduce((sum, ms) => sum + ms, 0)
  const missing = enabled && !health ? t('Loading…') : t('No data available')
  const sleepStatus = enabled && !health ? 'loading' : health?.error ? 'error' : 'missing'
  // HealthSync supplies sleep duration, and the check-in supplies a qualitative
  // assessment. Neither supplies a percentage score. Keep their readings below.
  const metrics = {
    sleep: { status: sleepStatus },
    readiness: { status: 'missing' },
    // Preserve the existing seven-day duration calculation. It has no defined maximum.
    demand: logged.length ? { value: trainingMs / 60000, unit: 'min' } : { status: 'missing' },
  }
  const values = [
    ['sleep', 'moon', 'Sleep', sleep ? fmtDur(sleep.sleep * 1000) : '—', sleep ? fmtDate(sleep.d) : missing],
    ['hrv', 'heart', 'HRV (SDNN)', hrv ? fmtNum(hrv.hrv) + ' ms' : '—', hrv ? fmtDate(hrv.d) : missing],
  ]
  return <>
    {user && (!user.managedAccess || user.managedAccess.role === 'athlete')
      ? <ReadinessCard blocked={readinessBlocked} key={(server || '') + '|' + user.id}
          renderStatus={readiness => <VantStatus metrics={{ ...metrics, readiness }} />} />
      : <VantStatus metrics={metrics} />}
    {logged.length > 0 && <p className="vs-demand-context small muted">{t('Time logged in VANT · 7 days')}</p>}
    <section className="card assigned-today-recovery">
    <div className="assigned-readiness-summary">
      <h3>{t('Daily assessment')}</h3>
      <p role="status">{readinessSummary(state, today, health, enabled)}</p>
    </div>
    {enabled && (pending || !health?.data?.connected) && <Button variant="tinted" onClick={() => openConnection()}>{pending ? "Continuar con la conexión" : "Conecta tu reloj o dispositivo"}</Button>}
    <HealthSyncFreshnessNotice health={health} />
    <SleepHistory daily={daily} today={today} canImport={health?.data?.connected && health.data.scopes?.includes('recovery')} />
    <dl>{values.map(([key, icon, label, value, note]) => <div key={key} className={'assigned-metric assigned-metric-' + key}>
      <dt><Icon name={icon} />{t(label)}</dt><dd>{value}<small>{note}</small></dd>
    </div>)}</dl>
    </section>
  </>
}

export default function AssignedToday({ readinessBlocked = false }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const ready = useStore(s => s.ready)
  const sync = useStore(s => s.sync)
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const refresh = () => setToday(todayISO())
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = window.setTimeout(refresh, midnight.getTime() - Date.now())
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [today])
  const view = assignedToday(S, today, { ready, sync })
  const routine = view.next?.routines[0]
  const record = view.active || view.result
  const primary = {
    pending: ['Start session', 'play', () => startFlow(view.next.ids)],
    active: ['Continue session', 'play', () => nav('/workout')],
    completed: ['View result', 'checkCircle', () => workoutDetailSheet(view.result)],
  }[view.kind]
  const other = view.pending.filter(session => session !== view.next &&
    !((view.active?.routineIds || [view.active?.routineId]).includes(session.ids[0])))
  const earlierResults = (view.completed || []).filter(workout => workout !== view.result).reverse()
  const cardCount = (primary ? 1 : 0) + other.length + earlierResults.length
  return <>
    <section className="card assigned-today" data-today-state={view.kind}>
      <div className="assigned-session-header">
        <h2>{t('Today')}</h2>
        {cardCount > 1 && <span className="small muted">{t('{0} sessions', cardCount)}</span>}
      </div>
      {!primary && <>
        <p role="status">{t(status[view.kind])}</p>
        {view.upcoming && <p className="small muted">{t('Next: {0} · {1}', fmtDate(view.date, true), view.upcoming.routines[0].name)}</p>}
      </>}
      {cardCount > 0 && <ul className={'assigned-session-track' + (cardCount === 1 ? ' single' : '')} aria-label={t('Today’s sessions')}>
        {primary && <li className="assigned-session-card">
          <div className="assigned-today-status">{t({ pending: 'Session pending', active: 'In progress', completed: 'Completed' }[view.kind])}</div>
          <h3>{routine?.name || record?.name || t('Workout')}</h3>
          <p className="muted small">{prescription(routine?.ex || record?.entries)}</p>
          {view.kind === 'completed' && sync?.status && sync.status !== 'ok' &&
            <p className="small muted" role="status">{t('Recorded on this device. Sync is pending.')}</p>}
          <Button type="button" variant="primary" icon={primary[1]} onClick={primary[2]}>{t(primary[0])}</Button>
        </li>}
        {other.map(({ ids, routines }) => <li key={ids[0]} className="assigned-session-card">
          <div className="assigned-today-status">{t('Session pending')}</div>
          <h3>{routines[0].name}</h3>
          <p className="small muted">{prescription(routines[0].ex)}</p>
          {canStartSupervisedWorkout(S, ids, today) && <Button type="button" variant="tinted" icon="play"
            aria-label={t('Start session') + ' · ' + routines[0].name} onClick={() => startFlow(ids)}>{t('Start')}</Button>}
        </li>)}
        {earlierResults.map(workout => <li key={workout.id} className="assigned-session-card">
          <div className="assigned-today-status">{t('Completed')}</div>
          <h3>{S.routines.find(routine => (workout.routineIds || [workout.routineId]).includes(routine.id))?.name || workout.name || t('Workout')}</h3>
          <p className="small muted">{prescription(workout.entries)}</p>
          <Button type="button" variant="tinted" icon="checkCircle" onClick={() => workoutDetailSheet(workout)}>{t('View result')}</Button>
        </li>)}
      </ul>}
    </section>
    <Recovery state={S} today={today} readinessBlocked={readinessBlocked} />
  </>
}
