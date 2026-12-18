import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { api } from './api.js'
import { isoOf } from './format.js'
import { workoutDay } from './history.js'
import { healthActivitySources, matchStrengthWorkouts } from './healthsync-workouts.js'

export const HEALTHSYNC_UPDATED = 'vant:healthsync-workouts'
const EMPTY = []

export function refreshHealthWorkouts() {
  window.dispatchEvent(new Event(HEALTHSYNC_UPDATED))
}

export function dayOffset(day, offset) {
  const date = new Date(day + 'T12:00:00')
  date.setDate(date.getDate() + offset)
  return isoOf(date)
}

export async function readHealthWorkouts({ from, through, signal }) {
  const query = new URLSearchParams()
  if (from) query.set('from', from)
  if (through) query.set('through', through)
  const workouts = []
  const cursors = new Set()
  do {
    const page = await api('/api/healthsync/workouts?' + query, { signal })
    if (signal.aborted) return []
    workouts.push(...page.workouts)
    if (!page.next) break
    if (cursors.has(page.next)) throw new Error('Repeated workout cursor')
    cursors.add(page.next)
    query.set('after', page.next)
  } while (!signal.aborted)
  return workouts.sort((a, b) => b.start - a.start)
}

export function useHealthWorkouts({ from, through, enabled = true } = {}) {
  const owner = useStore(s => enabled && (s.config?.healthsync_history || s.config?.healthsync) ? s.user?.id : null)
  const [result, setResult] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const key = owner ? JSON.stringify([owner, from, through]) : null

  useEffect(() => {
    if (!key) return
    const refreshVisible = () => { if (!document.hidden) setRefresh(value => value + 1) }
    window.addEventListener(HEALTHSYNC_UPDATED, refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      window.removeEventListener(HEALTHSYNC_UPDATED, refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [key])

  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    readHealthWorkouts({ from, through, signal: controller.signal }).then(workouts => {
      if (!controller.signal.aborted) setResult({ key, workouts })
    }).catch(() => {
      if (!controller.signal.aborted) setResult(previous => ({ key, workouts: previous?.key === key ? previous.workouts : EMPTY, error: true }))
    })
    return () => controller.abort()
  }, [key, from, through, refresh])

  return key && result?.key === key ? result : null
}

export function useWorkoutWatch(workout, state, enabled = true) {
  const day = workoutDay(workout)
  const reserveExplicitLinks = useStore(s => s.config?.contextualSmartSync === true)
  const result = useHealthWorkouts({
    enabled: enabled && !!day && !!workout?.id,
    // The same workout can have a different calendar date in the phone and in VANT.
    from: day ? dayOffset(day, -2) : undefined,
    through: day ? dayOffset(day, 2) : undefined,
  })
  return useMemo(() => {
    if (!result?.workouts.length) return undefined
    const { health } = healthActivitySources(state, result?.workouts)
    return matchStrengthWorkouts(state.workouts, health, { reserveExplicitLinks }).byWorkout.get(workout?.id)
  }, [state, result, workout?.id, reserveExplicitLinks])
}
