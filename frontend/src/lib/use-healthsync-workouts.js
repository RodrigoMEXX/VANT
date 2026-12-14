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

export function useHealthWorkouts({ from, through, enabled = true } = {}) {
  const owner = useStore(s => enabled && s.config?.healthsync ? s.user?.id : null)
  const smartMerge = useStore(s => s.config?.smartMerge === true)
  const [result, setResult] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const key = owner ? JSON.stringify([owner, from, through, smartMerge]) : null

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
    const query = new URLSearchParams()
    if (from) query.set('from', from)
    if (through) query.set('through', through)
    async function load() {
      let workouts = []
      let partial = false
      const cursors = new Set()
      do {
        const page = await api('/api/healthsync/workouts?' + query, { signal: controller.signal })
        if (controller.signal.aborted) return
        workouts.push(...page.workouts)
        if (!page.next) break
        if (cursors.has(page.next)) throw new Error('Repeated workout cursor')
        cursors.add(page.next)
        query.set('after', page.next)
      } while (!controller.signal.aborted)
      if (smartMerge) {
        const finish = through || isoOf(new Date())
        const begin = from || dayOffset(finish, -30)
        const days = Math.round((Date.parse(finish) - Date.parse(begin)) / 86400e3)
        if (days >= 0 && days <= 370) {
          const canonical = new Map()
          const handled = new Set()
          for (let start = begin; start <= finish; start = dayOffset(start, 35)) {
            const last = dayOffset(start, 34)
            const range = new URLSearchParams({ from: start, through: last < finish ? last : finish })
            const merged = await api('/api/healthsync/smart-merge?' + range, { signal: controller.signal }).catch(() => null)
            if (controller.signal.aborted) return
            if (!merged) { partial = true; continue }
            for (const row of merged.workouts) {
              for (const alias of row.canonicalCopies) handled.add(alias)
              handled.add(row.id)
              if ((row.d >= begin && row.d <= finish) || (row.smartMerge?.date >= begin && row.smartMerge.date <= finish)) {
                canonical.set(row.id, row)
              }
            }
          }
          workouts = [...workouts.filter(row => !handled.has(row.id)), ...[...canonical.values()]]
        } else partial = true
      }
      workouts.sort((a, b) => b.start - a.start)
      if (!controller.signal.aborted) setResult({ key, workouts, error: partial })
    }
    load().catch(() => {
      if (!controller.signal.aborted) setResult(previous => ({ key, workouts: previous?.key === key ? previous.workouts : EMPTY, error: true }))
    })
    return () => controller.abort()
  }, [key, from, through, refresh, smartMerge])

  return key && result?.key === key ? result : null
}

export function useWorkoutWatch(workout, state, enabled = true) {
  const day = workoutDay(workout)
  const result = useHealthWorkouts({
    enabled: enabled && !!day && !!workout?.id,
    // The same workout can have a different calendar date in the phone and in VANT.
    from: day ? dayOffset(day, -2) : undefined,
    through: day ? dayOffset(day, 2) : undefined,
  })
  return useMemo(() => {
    if (!result?.workouts.length) return undefined
    const { health } = healthActivitySources(state, result?.workouts)
    return matchStrengthWorkouts(state.workouts, health).byWorkout.get(workout?.id)
  }, [state, result, workout?.id])
}
