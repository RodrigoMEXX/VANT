import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { api } from './api.js'
import { workoutDay } from './history.js'
import { dayOffset, HEALTHSYNC_UPDATED, readHealthWorkouts } from './use-healthsync-workouts.js'
import { exactStudioWatch, studioWatchCandidates } from './healthsync-workouts.js'
import { connectedForPilot, measuredWatch, PILOT_HOST } from './connect-sync-pilot.js'

export const STUDIO_WAIT_MS = 180_000
export const STUDIO_RESCUE_DELAY_MS = 6_000
export const studioPollDelay = elapsed => elapsed >= STUDIO_WAIT_MS ? null
  : Math.min(elapsed < 30_000 ? 3000 : elapsed < 90_000 ? 10000 : 15000, STUDIO_WAIT_MS - elapsed)
// Actually's active grant already attests explicit workout consent. A first
// receipt may arrive after save, so allow bounded reads while waiting; only
// an exact measured workout below can change the preview to ready.
export const studioConnection = status => connectedForPilot(status) || status?.actuallyConnected === true

const projected = watch => watch ? { id: watch.id, kcal: watch.kcal, avgHr: watch.avgHr, maxHr: watch.maxHr, meters: watch.meters, seconds: watch.seconds } : undefined
const equalWatch = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Read-only, scoped to the saved session and account. No credential, upload,
// shortcut, navigation or workout mutation. Keep a bounded observation in view;
// resuming/focusing after expiration checks once, not an endless timer.
export function useStudioWatch(workout, enabled) {
  const owner = useStore(s => enabled && (s.config?.healthsync_history || s.config?.healthsync || s.config?.actually_healthsync) ? s.user?.id : null)
  const day = workoutDay(workout)
  const id = workout?.id
  const start = workout?.start
  const end = workout?.end
  const key = owner && day && id ? JSON.stringify([owner, day, id, start, end]) : null
  const [view, setView] = useState(null)
  const [attempt, setAttempt] = useState(null)
  const [rescueKey, setRescueKey] = useState(null)
  const [connection, setConnection] = useState(null)
  const [chosen, setChosen] = useState(null)

  useEffect(() => {
    if (!key) return
    let stopped = false, running = false, connected = false, actually = false, timer, rescueTimer, controller, matched = false
    const started = Date.now() - (attempt?.key === key && !attempt.restart ? STUDIO_WAIT_MS : 0)
    const live = () => !stopped && useStore.getState().user?.id === owner
    const update = (watch, status, candidates = []) => {
      if (!live()) return
      setView(previous => {
        const old = previous?.key === key ? previous.watch : undefined
        const next = equalWatch(old, watch) ? old : watch
        const oldCandidates = previous?.key === key ? previous.candidates : undefined
        const nextCandidates = equalWatch(oldCandidates,candidates) ? oldCandidates : candidates
        return previous?.key === key && previous.status === status && next === old && nextCandidates === oldCandidates
          ? previous : { key, watch: next, status, candidates:nextCandidates }
      })
    }
    const schedule = () => {
      clearTimeout(timer)
      if (!live() || !connected || matched) return
      const delay = studioPollDelay(Date.now() - started)
      if (delay !== null) timer = setTimeout(poll, delay)
    }
    const poll = async () => {
      clearTimeout(timer)
      if (!live() || running || document.hidden) return
      running = true
      controller = new AbortController()
      const signal = controller.signal
      try {
        const rows = await readHealthWorkouts({ from: dayOffset(day, -2), through: dayOffset(day, 2), signal })
        if (!live() || signal.aborted) return
        const state = useStore.getState().S
        const receipt = exactStudioWatch(state.workouts, { id, start, end }, rows)
        const watch = projected(receipt)
        const candidates=studioWatchCandidates(state.workouts,{id,start,end},rows).filter(measuredWatch).map(row=>({ ...projected(row),start:row.start,end:row.end,sport:row.sport }))
        matched = measuredWatch(watch)
        update(watch, matched ? 'ready' : candidates.length ? 'choose' : !connected ? 'idle' : studioPollDelay(Date.now() - started) === null ? 'waiting' : 'pending',candidates)
      } catch {
        if (live() && !signal.aborted && connected) {
          // A failed network read must not erase a previously verified preview.
          setView(previous => previous?.key === key && (previous.watch || previous.candidates?.length) ? previous : { key, status: studioPollDelay(Date.now() - started) === null ? 'waiting' : 'pending' })
        }
      } finally { running = false; schedule() }
    }
    const resume = () => { if (!document.hidden) poll() }
    window.addEventListener(HEALTHSYNC_UPDATED, resume)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    const statusController = new AbortController()
    const initialize = async () => {
      try {
        const status = await api('/api/healthsync?status=1', { signal: statusController.signal })
        connected = studioConnection(status)
        actually = status?.actuallyConnected === true && globalThis.location?.hostname === PILOT_HOST && Number.isFinite(start) && Number.isFinite(end) && end > start
        if (live()) {
          setConnection({key,legacy:connectedForPilot(status) && status?.actuallyConnected!==true})
          if (actually) rescueTimer = setTimeout(() => { if (live() && !matched) setRescueKey(key) }, Math.max(0, STUDIO_RESCUE_DELAY_MS - (Date.now() - started)))
          else setRescueKey(previous => previous === key ? null : previous)
        }
      } catch { if(live())setConnection({key,legacy:false}) /* No background polling authorized. */ }
      if (live()) poll()
    }
    initialize()
    return () => {
      stopped = true
      clearTimeout(timer)
      clearTimeout(rescueTimer)
      controller?.abort()
      statusController.abort()
      window.removeEventListener(HEALTHSYNC_UPDATED, resume)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [key, owner, day, id, start, end, attempt])

  const current = view?.key === key && key ? view : null
  const candidate = chosen?.key===key && current?.candidates?.find(row=>row.id===chosen.id)
  const manual = Boolean(candidate)
  const watch=useMemo(()=>manual?projected(candidate):current?.watch,[candidate,current?.watch,manual])
  return { watch, status: manual ? 'ready' : current?.status || 'idle',
    candidates:current?.candidates || [], manual,
    choose: candidateId=>{if(current?.candidates?.some(row=>row.id===candidateId))setChosen({key,id:candidateId})},
    clearChoice:()=>setChosen(null), legacyConnection:connection?.key===key ? connection.legacy : null,
    rescue: !manual && !!key && rescueKey === key && ['pending', 'waiting'].includes(current?.status),
    retry: () => setAttempt({ key, restart: false }),
    rescueRetry: () => setAttempt({ key, restart: true }),
  }
}
