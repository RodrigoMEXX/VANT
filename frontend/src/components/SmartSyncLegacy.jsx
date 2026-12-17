import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTOSYNC_ENGINE_INSTALL, AUTOSYNC_INSTALL, AUTOSYNC_RUN, FINISH_GRACE_MS, sleepTarget, useSmartSync } from '../lib/smart-sync-legacy.js'
import { HEALTHYSYNC_STORE_URL } from '../lib/healthsync-freshness.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { dayOffset, readHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { workoutDay } from '../lib/history.js'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import './SmartSyncNotice.css'

const DAY = 86_400_000
function remembered(key) {
  try { return Number(sessionStorage.getItem(key)) > Date.now() } catch { return false }
}
function remember(key, ttl) {
  try { sessionStorage.setItem(key, String(Date.now() + ttl)) } catch { /* storage unavailable */ }
}

export function workoutTarget(state, workout, rows) {
  if (rows.some(row => row.completedWorkoutId === workout.id)) return 'confirmed'
  const { health } = healthActivitySources(state, rows)
  const matches = matchStrengthWorkouts(state.workouts, health)
  if (matches.byWorkout.has(workout.id)) return 'confirmed'
  if ([...matches.candidates.values()].some(options => options.some(option => option.id === workout.id))) return 'review'
  return 'missing'
}

function Controls({ sync, label, dismiss }) {
  return <div className="smart-sync-actions">
    {sync.pending ? <span className="small muted" role="status">{t('Checking for new records…')}</span>
      : <a className="btn plain sm" href={AUTOSYNC_RUN} onClick={sync.launch}>{t(label)}</a>}
    <button type="button" className="btn plain sm" onClick={dismiss}>{t('Not now')}</button>
  </div>
}

function Feedback({ sync, waiting }) {
  if (sync.result?.state === 'error') return <div role="status">
    <p>{t('Couldn’t check received data.')}</p>
    <button type="button" className="btn plain sm" onClick={sync.check}>{t('Check again')}</button>
  </div>
  if (!sync.tried || sync.pending) return null
  return <div role="status">
    <p>{t(waiting)}</p>
    <button type="button" className="btn plain sm" onClick={sync.check}>{t('Check again')}</button>
    {' '}<a href={AUTOSYNC_ENGINE_INSTALL} target="_blank" rel="noreferrer">{t('Install AutoSync Engine')}</a>
    {' · '}<a href={AUTOSYNC_INSTALL} target="_blank" rel="noreferrer">{t('Set up AutoSync')}</a>
    {' · '}<a href={HEALTHYSYNC_STORE_URL} target="_blank" rel="noreferrer">HealthySync</a>
  </div>
}

const manualTarget = () => 'missing'
export function SmartSyncNow() {
  const sync = useSmartSync({ enabled: true, lookup: manualTarget, targetKey: 'today-manual' })
  if (!sync.scope || !sync.result || sync.result.state === 'ignore') return null
  return <div className="smart-sync-notice">
    {sync.pending
      ? <span className="small muted" role="status">{t('Checking for new records…')}</span>
      : <a className="btn plain sm" href={AUTOSYNC_RUN} onClick={sync.launch}>{t('Sync Apple Health')}</a>}
    <Feedback sync={sync} waiting="Check your health history for new records." />
  </div>
}

export function SmartSleepNotice({ day, zone, blocked, manual }) {
  const [dismissed, setDismissed] = useState(null)
  const shown = useRef(null)
  const lookup = useCallback(data => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format())
    return sleepTarget(data, day, hour, manual)
  }, [day, zone, manual])
  const sync = useSmartSync({
    enabled: !!day && !!zone && !blocked && !manual,
    lookup, targetKey: day, statusQuery: '?days=14&through=' + day,
  })
  const key = 'vant.smart-sync.sleep:' + sync.scope + ':' + day
  const state = sync.result?.state
  const previouslyShown = shown.current === key
  useEffect(() => { if (state === 'missing') shown.current = key }, [state, key])
  if (!sync.scope || dismissed === key || remembered(key)) return null
  if (state === 'confirmed' && sync.tried) return <p className="smart-sync-notice" role="status">{t('Sleep received')}</p>
  if (state !== 'missing' && !(state === 'error' && previouslyShown)) return null
  return <div className="smart-sync-notice">
    <p>{t('Today’s sleep hasn’t arrived yet.')}</p>
    {state === 'missing' && <Controls sync={sync} label="Sync Apple Health" dismiss={() => {
      remember(key, DAY)
      setDismissed(key)
    }} />}
    <Feedback sync={sync} waiting="No matching data yet. You can continue." />
  </div>
}

export function SmartFinishNotice({ workout, savedAt, review }) {
  const [dismissed, setDismissed] = useState(false)
  const [invited, setInvited] = useState(null)
  const stillOwned = useStore(s => s.S.workouts.some(row => row.id === workout.id))
  const day = workoutDay(workout)
  const lookup = useCallback(async (status, signal) => {
    if (!status.scopes.includes('workouts')) return 'ignore'
    const rows = await readHealthWorkouts({ from: dayOffset(day, -2), through: dayOffset(day, 2), signal })
    return workoutTarget(useStore.getState().S, workout, rows)
  }, [day, workout])
  const sync = useSmartSync({ enabled: !!savedAt && !!day && !!workout.id && stillOwned && !dismissed, targetKey: workout.id, lookup })
  const key = 'vant.smart-sync.workout:' + sync.scope + ':' + workout.id
  const state = sync.result?.state
  const ready = sync.result?.checkedAt >= savedAt + FINISH_GRACE_MS
  useEffect(() => {
    if (!sync.scope || !ready || !['missing', 'review'].includes(state) || remembered(key)) return
    remember(key, 7 * DAY)
    setInvited(key)
  }, [sync.scope, key, ready, state])
  if (!sync.scope || dismissed || invited !== key || state === 'ignore') return null
  if (state === 'confirmed') return <p className="smart-sync-notice" role="status">{t('Watch data received')}</p>
  if (state === 'review') return <div className="smart-sync-notice" role="status">
    <p>{t('We found activities that could match this workout.')}</p>
    <button className="btn plain sm" type="button" onClick={review}>{t('Review activity')}</button>
    <button className="btn plain sm" type="button" onClick={() => setDismissed(true)}>{t('Not now')}</button>
  </div>
  return <div className="smart-sync-notice">
    <p>{t('Did you record this session on your watch?')}</p>
    {state === 'missing' && <Controls sync={sync} label="Sync now" dismiss={() => setDismissed(true)} />}
    <Feedback sync={sync} waiting="No matching data yet. You can continue." />
  </div>
}
