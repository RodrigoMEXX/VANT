import { workoutDay, workoutDuration } from './history.js'
import { healthActivitySources, matchStrengthWorkouts } from './healthsync-workouts.js'

export const SESSION_METRICS = ['seconds', 'meters', 'kcal', 'avgHr', 'maxHr']

function measured(value, minimum = 0) {
  return Number.isFinite(value) && value >= minimum ? value : null
}

function session({ d, sport, title, source, sourceName, sourceBundle, seconds, meters, kcal, avgHr, maxHr }) {
  return {
    d, sport, title, source, sourceName, sourceBundle,
    seconds: measured(seconds, 1), meters: measured(meters), kcal: measured(kcal),
    avgHr: measured(avgHr, 1), maxHr: measured(maxHr, 1),
  }
}

export function reportSessions(state, workouts, rows, { from, to }) {
  const { health, activities } = healthActivitySources(state, rows)
  const { byWorkout, separate, candidates } = matchStrengthWorkouts(state.workouts, health)
  const sessions = [
    ...workouts.map(workout => {
      const watch = byWorkout.get(workout.id)
      return session({
        ...watch, d: workoutDay(workout), sport: 'vant', title: workout.name,
        seconds: watch?.seconds ?? workoutDuration(workout) / 1000,
        source: watch ? 'linked' : 'vant',
      })
    }),
    ...activities.filter(a => a.d >= from && a.d <= to).map(a => session({
      ...a, seconds: a.min * 60, meters: a.km == null ? null : a.km * 1000, source: a.src,
    })),
    ...separate.filter(row => row.d >= from && row.d <= to).map(row => session({ ...row, source: 'healthsync' })),
  ].sort((a, b) => b.d.localeCompare(a.d))
  const coverage = Object.fromEntries(SESSION_METRICS.map(key => [key, sessions.filter(row => row[key] !== null).length]))
  return {
    sessions, coverage,
    pending: health.filter(row => candidates.has(row.id) && row.d >= from && row.d <= to).length,
  }
}
