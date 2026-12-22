import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FINISH_GRACE_MS, morningTarget, useSmartSync, useSmartSyncScope } from '../lib/smart-sync.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { dayOffset, readHealthWorkouts, refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { workoutDay } from '../lib/history.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import './SmartSyncNotice.css'

const WORKOUT_SAVED = 'vant:smart-sync-workout-saved'
const DIALOG_CHANGED = 'vant:smart-sync-dialog-changed'
const OFFER_WINDOW_MS = 120_000
const PENDING_TTL_MS = 24 * 60 * 60 * 1000
const measured = row => ['avgHr', 'maxHr', 'kcal', 'meters'].some(key => Number.isFinite(row[key]) && row[key] > 0)

export function queueSmartSyncWorkout(workout, savedAt, sheetId) {
  window.dispatchEvent(new CustomEvent(WORKOUT_SAVED, { detail: { workout, savedAt, sheetId } }))
}

export function workoutTarget(state, workout, rows) {
  const { health } = healthActivitySources(state, rows)
  const linked = health.find(row => row.completedWorkoutId === workout.id)
  const matches = matchStrengthWorkouts(state.workouts, health, { reserveExplicitLinks: true })
  const match = linked ?? matches.byWorkout.get(workout.id)
  if (match) {
    if (measured(match)) return 'confirmed'
    return health.some(row => row.end < match.start && row.sport === match.sport && measured(row)) ? 'missing' : 'ignore'
  }
  if ([...matches.candidates.values()].some(options => options.some(option => option.id === workout.id))) return 'review'
  return 'missing'
}

export function SmartSyncNow() {
  const sync = useSmartSync({ enabled: true, lookup: readStatus, targetKey: 'today-manual' })
  if (!sync.scope || !sync.result || sync.result.state === 'ignore') return null
  return <div className="smart-sync-notice">
    <button type="button" className="btn plain sm" onClick={() => { sync.check(); refreshHealthWorkouts() }}>
      {t('Check received data')}
    </button>
  </div>
}

const readStatus = () => 'observed'

const content = {
  sleep: ['moon', 'Check last night’s sleep?', 'VANT can check for sleep data already sent by HealthySync.'],
  recovery: ['heart', 'Check your recovery data?', 'VANT can check for recovery data already sent by HealthySync.'],
  workout: ['dumbbell', 'Check your workout stats?', 'VANT can check heart rate, energy or distance already sent by HealthySync.'],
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
    if (typeof dialog.show !== 'function') return
    const announce = () => window.dispatchEvent(new Event(DIALOG_CHANGED))
    const open = () => {
      if (dialog.open || document.hidden) return
      const other = [...document.querySelectorAll('[aria-modal="true"], [role="alertdialog"]')]
        .some(node => node !== dialog && !(node.tagName === 'DIALOG' && !node.open) &&
          !(overSummary && node.closest('#modal-root')))
      if (other) return
      dialog.show()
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

  return <><dialog ref={modal} className="smart-sync-dialog" data-kind={kind}
    aria-labelledby={title} aria-describedby={description}>
    <div className="smart-sync-symbol"><Icon name={icon} /></div>
    <h2 id={title}>{t(heading)}</h2>
    <p id={description}>{t(detail)}</p>
    <div className="smart-sync-choices">
      <button type="button" className="btn primary" onClick={onSync}>{t('Check received data')}</button>
      <button type="button" className="btn plain" onClick={onSkip}>{t('Not now')}</button>
    </div>
  </dialog><div className="smart-sync-shade" aria-hidden="true" /></>
}

function wasOffered(key) {
  try { return localStorage.getItem(key) === '1' } catch { return true }
}

function ContextPrompt({ kind, identity, overSummary, onDone, queue }) {
  const interacted = useRef(false)
  const [closed, setClosed] = useState(false)
  if (closed || wasOffered(identity)) return null
  function choose(importData) {
    if (interacted.current) return
    interacted.current = true
    try { localStorage.setItem(identity, '1') } catch { /* dismissal still works in memory */ }
    setClosed(true)
    if (importData) queue?.()
    onDone?.()
  }
  return <SmartSyncDialog kind={kind} overSummary={overSummary} onSync={() => choose(true)} onSkip={() => choose(false)} />
}

const importKey = goal => JSON.stringify([goal.kind, goal.day, goal.workoutId])
function livePending(goal, now = Date.now()) {
  if (!['sleep', 'recovery', 'workout'].includes(goal?.kind) || !/^\d{4}-\d{2}-\d{2}$/.test(goal.day) ||
      (goal.kind === 'workout' && typeof goal.workoutId !== 'string')) return false
  const createdAt = goal.createdAt
  return Number.isFinite(createdAt) && createdAt <= now && now - createdAt < PENDING_TTL_MS
}

function usePendingImports(scope) {
  const storageKey = 'vant.smart-sync.pending:' + scope
  const [pending, setPending] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      // Legacy entries lack a timestamp; goal.day is the activity date, not the request time.
      // Give them one bounded migration window and persist the stamp (never refresh it on remount).
      const now = Date.now()
      return Array.isArray(saved) ? saved.map(goal => goal?.createdAt == null ? { ...goal, createdAt: now } : goal)
        .filter(goal => livePending(goal, now)) : []
    } catch { return [] }
  })
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(pending)) } catch { /* keep pending in memory */ }
  }, [pending, storageKey])
  useEffect(() => {
    const prune = () => setPending(goals => {
      const next = goals.filter(goal => livePending(goal))
      return next.length === goals.length ? goals : next
    })
    const timer = setInterval(prune, 60_000)
    window.addEventListener('focus', prune)
    document.addEventListener('visibilitychange', prune)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', prune)
      document.removeEventListener('visibilitychange', prune)
    }
  }, [])
  const queue = useCallback(goal => setPending(goals => {
    const next = goals.filter(item => livePending(item))
    return next.some(item => importKey(item) === importKey(goal)) ? next : [...next, { ...goal, createdAt: Date.now() }]
  }), [])
  const resolve = useCallback(goal => setPending(goals => goals.filter(item => importKey(item) !== importKey(goal))), [])
  return { pending, queue, resolve }
}

function PendingImport({ goal, resolve }) {
  const { kind, day, workoutId } = goal
  const currentWorkout = useStore(s => s.S.workouts.find(row => row.id === workoutId))
  const lookup = useCallback(async (status, signal) => {
    if (!livePending(goal)) return 'ignore'
    if (kind !== 'workout') {
      const target = morningTarget(status, day)
      return target === 'ignore' ? 'ignore' : target[kind] ? 'confirmed' : 'missing'
    }
    if (!status.scopes?.includes('workouts') || !currentWorkout) return 'ignore'
    const rows = await readHealthWorkouts({ from: dayOffset(day, -2), through: dayOffset(day, 2), signal })
    return workoutTarget(useStore.getState().S, currentWorkout, rows)
  }, [kind, day, currentWorkout, goal])
  const sync = useSmartSync({ enabled: kind !== 'workout' || !!currentWorkout, lookup, targetKey: importKey(goal),
    statusQuery: kind === 'workout' ? '?status=1' : '?days=14&through=' + day })
  const toast = useUI(s => s.toast)
  const completed = useRef(false)
  useEffect(() => {
    const state = !livePending(goal) || (kind === 'workout' && !currentWorkout) ? 'ignore' : sync.result?.state
    if (completed.current || !['confirmed', 'ignore', 'review'].includes(state)) return
    completed.current = true
    if (state === 'confirmed') {
      refreshHealthWorkouts()
      toast(t({ sleep: 'Sleep received', recovery: 'Recovery data received', workout: 'Watch data received' }[kind]))
    } else if (state === 'review') {
      refreshHealthWorkouts()
      toast(t('Matching activity needs review in History.'))
    }
    resolve(goal)
  }, [goal, kind, currentWorkout, resolve, sync.result?.state, toast])
  return null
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

export function SmartMorningNotice({ day, zone, blocked, queue }) {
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
  if (!offered || !sync.scope || blocked || sync.result?.[offered] || state === 'confirmed' || state === 'ignore') return null
  return <ContextPrompt kind={offered} identity={identity} queue={() => {
    queue?.({ kind: offered, day })
    sync.check()
  }} />
}

export function SmartFinishNotice({ workout, savedAt, blocked, overSummary, onDone, queue }) {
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
    if (!stillOwned || wasOffered(identity) || (ready && ['confirmed', 'review', 'ignore'].includes(state))) {
      onDone?.()
      return
    }
    const timer = setTimeout(() => onDone?.(), Math.max(0, savedAt + OFFER_WINDOW_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [identity, onDone, ready, savedAt, state, stillOwned])
  if (!sync.scope || blocked || !ready || state !== 'missing') return null
  return <ContextPrompt kind="workout" identity={identity} overSummary={overSummary} onDone={onDone}
    queue={() => {
      queue?.({ kind: 'workout', day, workoutId: workout.id })
      sync.check()
    }} />
}

function SmartSyncSession({ enabled, scope }) {
  const { pending, queue: addPending, resolve } = usePendingImports(scope)
  const toast = useUI(s => s.toast)
  const queue = useCallback(goal => {
    addPending(goal)
    toast(t('Waiting for HealthySync to send data. You can continue.'))
  }, [addPending, toast])
  const inspected = useRef(null)
  const discover = useCallback(async (status, signal) => {
    if (!status.scopes.includes('workouts') || inspected.current === status.lastSync) return 'observed'
    const rows = await readHealthWorkouts({ from: dayOffset(workoutDay({ start: Date.now() }), -2), signal })
    if (signal.aborted) return 'ignore'
    inspected.current = status.lastSync
    if (rows.length) refreshHealthWorkouts()
    return 'observed'
  }, [])
  const status = useSmartSync({ enabled, lookup: discover, targetKey: 'incoming-workouts' })
  const poll = useRef(status.poll)
  poll.current = status.poll
  useEffect(() => {
    if (!enabled) return
    const timer = setInterval(() => {
      if (!document.hidden) poll.current()
    }, 60_000)
    return () => clearInterval(timer)
  }, [enabled])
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
  if (!enabled) return null
  return <>
    {pending.map(goal => <PendingImport key={importKey(goal)} goal={goal} resolve={resolve} />)}
    <SmartMorningNotice key={day} day={day} zone={zone} queue={queue} blocked={blocked || sheets.length > 0 || !!finish} />
    {finish && <SmartFinishNotice key={finish.workout.id} {...finish} overSummary={overSummary} queue={queue}
      blocked={blocked || (sheets.length > 0 && !overSummary)} onDone={finishDone} />}
  </>
}

export function SmartSyncPrompts({ enabled }) {
  const enabledForOwner = useStore(s => s.config?.contextualSmartSync === true)
  const scope = useSmartSyncScope(enabledForOwner)
  return scope ? <SmartSyncSession key={scope} scope={scope} enabled={enabled} /> : null
}
