import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { api } from './api.js'
import { workoutDay } from './history.js'
import { dayOffset, HEALTHSYNC_UPDATED, readHealthWorkouts } from './use-healthsync-workouts.js'
import { exactStudioWatch } from './healthsync-workouts.js'
import { connectedForPilot, measuredWatch, PILOT_HOST } from './connect-sync-pilot.js'

export const STUDIO_WAIT_MS = 180_000
export const STUDIO_RESCUE_DELAY_MS = 12_000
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

  useEffect(() => {
    if (!key) return
    let stopped = false, running = false, connected = false, actually = false, timer, rescueTimer, controller, matched = false
    const started = Date.now() - (attempt?.key === key && !attempt.restart ? STUDIO_WAIT_MS : 0)
    const live = () => !stopped && useStore.getState().user?.id === owner
    const update = (watch, status) => {
      if (!live()) return
      setView(previous => {
        const old = previous?.key === key ? previous.watch : undefined
        const next = equalWatch(old, watch) ? old : watch
        return previous?.key === key && previous.status === status && next === old
          ? previous : { key, watch: next, status }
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
        matched = measuredWatch(watch)
        update(watch, matched ? 'ready' : !connected ? 'idle' : studioPollDelay(Date.now() - started) === null ? 'waiting' : 'pending')
      } catch {
        if (live() && !signal.aborted && connected) {
          // A failed network read must not erase a previously verified preview.
          setView(previous => previous?.key === key && previous.watch ? previous : { key, status: studioPollDelay(Date.now() - started) === null ? 'waiting' : 'pending' })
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
        actually = status?.actuallyConnected === true && globalThis.location?.hostname === PILOT_HOST
        if (live()) {
          if (actually) rescueTimer = setTimeout(() => { if (live() && !matched) setRescueKey(key) }, Math.max(0, STUDIO_RESCUE_DELAY_MS - (Date.now() - started)))
          else setRescueKey(previous => previous === key ? null : previous)
        }
      } catch { /* A failed/disconnected status does not authorize background polling. */ }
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
  return { watch: current?.watch, status: current?.status || 'idle',
    rescue: !!key && rescueKey === key && ['pending', 'waiting'].includes(current?.status),
    retry: () => setAttempt({ key, restart: false }),
    rescueRetry: () => setAttempt({ key, restart: true }),
  }
}
