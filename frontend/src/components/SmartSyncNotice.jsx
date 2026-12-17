import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AUTOSYNC_ENGINE_INSTALL, AUTOSYNC_INSTALL, AUTOSYNC_RUN, FINISH_GRACE_MS, morningTarget, useSmartSync, useSmartSyncScope } from '../lib/smart-sync.js'
import { HEALTHYSYNC_STORE_URL } from '../lib/healthsync-freshness.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { dayOffset, readHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { workoutDay } from '../lib/history.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import './SmartSyncNotice.css'

const WORKOUT_SAVED = 'vant:smart-sync-workout-saved'
const DIALOG_CHANGED = 'vant:smart-sync-dialog-changed'
const OFFER_WINDOW_MS = 120_000
const measured = row => ['avgHr', 'maxHr', 'kcal', 'meters'].some(key => Number.isFinite(row[key]) && row[key] > 0)

export function queueSmartSyncWorkout(workout, savedAt, sheetId) {
  window.dispatchEvent(new CustomEvent(WORKOUT_SAVED, { detail: { workout, savedAt, sheetId } }))
}

export function workoutTarget(state, workout, rows) {
  const linked = rows.find(row => row.completedWorkoutId === workout.id)
  const { health } = healthActivitySources(state, rows)
  const matches = matchStrengthWorkouts(state.workouts, health)
  const match = linked ?? matches.byWorkout.get(workout.id)
  if (match) {
    if (measured(match)) return 'confirmed'
    return health.some(row => row.end < match.start && row.sport === match.sport && measured(row)) ? 'missing' : 'ignore'
  }
  if ([...matches.candidates.values()].some(options => options.some(option => option.id === workout.id))) return 'review'
  return 'missing'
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

const content = {
  sleep: ['moon', 'Sync last night’s sleep?', 'Bring your sleep from Apple Health into VANT to update today’s rest.'],
  recovery: ['heart', 'Sync your recovery data?', 'Today’s heart rate variability or resting heart rate may be ready in Apple Health.'],
  workout: ['dumbbell', 'Sync your workout stats?', 'Bring in available heart rate, energy or distance for the session you just saved.'],
}

function subscribeDialog(listener) {
  window.addEventListener(DIALOG_CHANGED, listener)
  return () => window.removeEventListener(DIALOG_CHANGED, listener)
}

export function useSmartSyncDialogOpen() {
  return useSyncExternalStore(subscribeDialog,
    () => !!document.querySelector('.smart-sync-dialog[open]'), () => false)
}

function SmartSyncDialog({ kind, onSync, onSkip, overSummary }) {
  const modal = useRef(null)
  const title = useId(), description = useId()
  const [icon, heading, detail] = content[kind]
  useLayoutEffect(() => {
    const dialog = modal.current
    if (typeof dialog.showModal !== 'function') return
    const announce = () => window.dispatchEvent(new Event(DIALOG_CHANGED))
    const open = () => {
      if (dialog.open || document.hidden) return
      const other = [...document.querySelectorAll('[aria-modal="true"], [role="alertdialog"]')]
        .some(node => node !== dialog && !(node.tagName === 'DIALOG' && !node.open) &&
          !(overSummary && node.closest('#modal-root')))
      if (other) return
      dialog.showModal()
      observer.disconnect()
      announce()
    }
    const observer = new MutationObserver(open)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal'] })
    document.addEventListener('visibilitychange', open)
    open()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', open)
      if (dialog.open) {
        dialog.close()
        announce()
      }
    }
  }, [overSummary])

  return <dialog ref={modal} className="smart-sync-dialog" data-kind={kind} aria-modal="true"
    aria-labelledby={title} aria-describedby={description} onCancel={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.key === 'Escape') event.preventDefault()
      if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation()
    }}>
    <div className="smart-sync-symbol"><Icon name={icon} /></div>
    <h2 id={title}>{t(heading)}</h2>
    <p id={description}>{t(detail)}</p>
    <div className="smart-sync-choices">
      <a href={AUTOSYNC_RUN} className="btn primary" onClick={onSync}>{t('Sync now')}</a>
      <button type="button" className="btn plain" onClick={onSkip}>{t('Not now')}</button>
    </div>
  </dialog>
}

function wasOffered(key) {
  try { return localStorage.getItem(key) === '1' } catch { return true }
}

function ContextPrompt({ sync, kind, identity, overSummary, onDone, received }) {
  const [choice, setChoice] = useState(null)
  const interacted = useRef(false)
  const notified = useRef(false)
  const toast = useUI(s => s.toast)

  useEffect(() => {
    if (choice !== 'sync' || notified.current || (!received && sync.pending)) return
    notified.current = true
    toast(t(received ? {
      sleep: 'Sleep received', recovery: 'Recovery data received', workout: 'Watch data received',
    }[kind] : 'No matching data yet. You can continue.'))
    onDone?.()
  }, [choice, kind, received, sync.pending, toast, onDone])

  if (choice || wasOffered(identity)) return null
  function choose(next) {
    try { localStorage.setItem(identity, '1') } catch { /* the current prompt can still close */ }
    setChoice(next)
  }
  return <SmartSyncDialog kind={kind} overSummary={overSummary}
    onSync={event => {
      if (interacted.current) { event.preventDefault(); return }
      interacted.current = true
      if (sync.launch(event)) choose('sync')
      else {
        choose('skipped')
        sync.check()
        toast(t('Sync is unavailable or a recent attempt is being checked.'))
        onDone?.()
      }
    }}
    onSkip={() => {
      if (interacted.current) return
      interacted.current = true
      choose('skipped')
      onDone?.()
    }} />
}

function morningDay(zone) {
  const now = Date.now()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const part = name => parts.find(value => value.type === name).value
  return Number(part('hour')) >= 6 && Number(part('hour')) < 12
    ? [part('year'), part('month'), part('day')].join('-') : null
}

function useMorningDay(zone) {
  const [day, setDay] = useState(null)
  useEffect(() => {
    const check = () => {
      if (document.hidden) return
      try { setDay(morningDay(zone)) } catch { setDay(morningDay(undefined)) }
    }
    check()
    const timer = setInterval(check, 60_000)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [zone])
  return day
}

export function SmartMorningNotice({ day, zone, blocked }) {
  const identity = 'vant.smart-sync.morning:' + useSmartSyncScope() + ':' + day
  const lookup = useCallback(async (data, _signal, read) => {
    const target = morningTarget(data, day)
    if (target.state !== 'sleep') return target
    try {
      const readiness = await read('/api/readiness?timezone=' + encodeURIComponent(zone))
      const manual = readiness.current?.local_date === day && readiness.current?.physiology?.sleep?.source === 'manual'
      return manual ? morningTarget(data, day, true) : target
    } catch (error) {
      if (error.status === 404) return target
      throw error
    }
  }, [day, zone])
  const sync = useSmartSync({ enabled: !!day, lookup, targetKey: day, statusQuery: '?days=14&through=' + day })
  const state = sync.result?.state
  const [offered, setOffered] = useState(null)
  useEffect(() => {
    if (!blocked && !offered && sync.scope && ['sleep', 'recovery'].includes(state) && !wasOffered(identity)) {
      setOffered(state)
    }
  }, [blocked, identity, offered, state, sync.scope])
  if (!offered || !sync.scope || (blocked && !sync.tried)) return null
  const received = sync.result?.[offered] === true
  if (!sync.tried && (received || state === 'confirmed' || state === 'ignore')) return null
  return <ContextPrompt sync={sync} kind={offered} identity={identity} received={received} />
}

export function SmartFinishNotice({ workout, savedAt, blocked, overSummary, onDone }) {
  const day = workoutDay(workout)
  const stillOwned = useStore(s => s.S.workouts.some(row => row.id === workout.id))
  const lookup = useCallback(async (status, signal) => {
    if (!status.scopes.includes('workouts')) return 'ignore'
    const rows = await readHealthWorkouts({ from: dayOffset(day, -2), through: dayOffset(day, 2), signal })
    return workoutTarget(useStore.getState().S, workout, rows)
  }, [day, workout])
  const sync = useSmartSync({ enabled: !!day && stillOwned, targetKey: workout.id, lookup })
  const identity = 'vant.smart-sync.workout:' + sync.scope + ':' + workout.id
  const state = sync.result?.state
  const ready = sync.result?.checkedAt >= savedAt + FINISH_GRACE_MS
  useEffect(() => {
    if (sync.tried) return
    if (!stillOwned || wasOffered(identity) || (ready && ['confirmed', 'review', 'ignore'].includes(state))) {
      onDone?.()
      return
    }
    const timer = setTimeout(() => onDone?.(), Math.max(0, savedAt + OFFER_WINDOW_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [identity, onDone, ready, savedAt, state, stillOwned, sync.tried])
  if (!sync.scope || (!sync.tried && (blocked || !ready || state !== 'missing'))) return null
  return <ContextPrompt sync={sync} kind="workout" identity={identity} overSummary={overSummary}
    received={state === 'confirmed'} onDone={onDone} />
}

function SmartSyncSession({ enabled }) {
  const sheets = useUI(s => s.sheets)
  const active = useStore(s => !!s.S.active)
  const preferredZone = useStore(s => s.S.reminder?.tz || s.S.checkinReminder?.tz)
  const zone = preferredZone || Intl.DateTimeFormat().resolvedOptions().timeZone
  const day = useMorningDay(zone)
  const [finish, setFinish] = useState(null)
  useEffect(() => {
    const receive = event => setFinish(event.detail)
    window.addEventListener(WORKOUT_SAVED, receive)
    return () => window.removeEventListener(WORKOUT_SAVED, receive)
  }, [])
  const finishDone = useCallback(() => setFinish(null), [])
  const overSummary = !!finish?.sheetId && sheets.length > 0 && sheets.at(-1).id === finish.sheetId
  const blocked = !enabled || active
  return <>
    <SmartMorningNotice key={day} day={day} zone={zone} blocked={blocked || sheets.length > 0 || !!finish} />
    {finish && <SmartFinishNotice key={finish.workout.id} {...finish} overSummary={overSummary}
      blocked={blocked || (sheets.length > 0 && !overSummary)} onDone={finishDone} />}
  </>
}

export function SmartSyncPrompts({ enabled }) {
  const enabledForOwner = useStore(s => s.config?.contextualSmartSync === true)
  const scope = useSmartSyncScope(enabledForOwner)
  return scope ? <SmartSyncSession key={scope} enabled={enabled} /> : null
}
