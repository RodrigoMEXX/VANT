import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useHealthSync, useHealthSyncEnabled } from './HealthSync.jsx'
import { assignedToday } from '../lib/assigned-today.js'
import { fmtSec, modeOf, workoutDuration } from '../lib/history.js'
import { dayOffset } from '../lib/use-healthsync-workouts.js'
import { fmtDate, fmtDur, fmtNum, todayISO } from '../lib/format.js'
import { t, tn } from '../lib/i18n.js'
import { startFlow, workoutDetailSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'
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

function Recovery({ state, today }) {
  const enabled = useHealthSyncEnabled()
  const health = useHealthSync(enabled, 7)
  const daily = health?.data?.daily || []
  const sleep = daily.findLast(row => Number.isFinite(row.sleep))
  const hrv = daily.findLast(row => Number.isFinite(row.hrv))
  const from = dayOffset(today, -6)
  const logged = state.workouts.filter(w => w.d >= from && w.d <= today)
    .map(workoutDuration).filter(ms => ms > 0)
  const trainingMs = logged.reduce((sum, ms) => sum + ms, 0)
  const missing = enabled && !health ? t('Loading…') : t('No data available')
  const values = [
    ['Sleep', sleep ? fmtDur(sleep.sleep * 1000) : '—', sleep ? fmtDate(sleep.d) : missing],
    ['HRV (SDNN)', hrv ? fmtNum(hrv.hrv) + ' ms' : '—', hrv ? fmtDate(hrv.d) : missing],
    ['Load', trainingMs >= 60000 ? fmtDur(trainingMs) : trainingMs > 0 ? fmtSec(Math.ceil(trainingMs / 1000)) : '—', t('Time logged in VANT · 7 days')],
  ]
  return <section className="card assigned-today-recovery">
    <h2>{t('Recovery')}</h2>
    {health?.error && <p className="small muted" role="status">{t('Could not reach your server')}</p>}
    <dl>{values.map(([label, value, note]) => <div key={label}>
      <dt>{t(label)}</dt><dd>{value}</dd><span>{note}</span>
    </div>)}</dl>
  </section>
}

export default function AssignedToday() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const ready = useStore(s => s.ready)
  const sync = useStore(s => s.sync)
  const today = todayISO()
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
  return <>
    <section className="card assigned-today" data-today-state={view.kind}>
      <h2>{t('Today')}</h2>
      {primary ? <>
        <div className="assigned-today-status">{t({ pending: 'Session pending', active: 'In progress', completed: 'Completed' }[view.kind])}</div>
        <h3>{routine?.name || record?.name || t('Workout')}</h3>
        <p className="muted small">{prescription(routine?.ex || record?.entries)}</p>
        {view.kind === 'completed' && sync?.status && sync.status !== 'ok' &&
          <p className="small muted" role="status">{t('Recorded on this device. Sync is pending.')}</p>}
        <Button type="button" variant="primary" icon={primary[1]} onClick={primary[2]}>{t(primary[0])}</Button>
      </> : <>
        <p role="status">{t(status[view.kind])}</p>
        {view.upcoming && <p className="small muted">{t('Next: {0} · {1}', fmtDate(view.date, true), view.upcoming.routines[0].name)}</p>}
      </>}
      {other.length > 0 && <ul aria-label={t('Pending sessions')}>
        {other.map(({ ids, routines }) => <li key={ids[0]}><strong>{routines[0].name}</strong>
          <span className="small muted">{prescription(routines[0].ex)}</span></li>)}
      </ul>}
    </section>
    <Recovery state={S} today={today} />
  </>
}
