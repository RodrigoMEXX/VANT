import { assignedProgramme, assignedSessionsOn, canStartSupervisedWorkout } from './supervised.js'
import { isoOf } from './format.js'

function dayOffset(day, offset) {
  const date = new Date(day + 'T12:00:00')
  date.setDate(date.getDate() + offset)
  return isoOf(date)
}

const includesRoutine = (workout, id) => (workout.routineIds || [workout.routineId]).includes(id)

export function assignedToday(S, today, { ready, sync }) {
  const sessions = assignedSessionsOn(S, today)
  const pending = sessions.filter(({ done }) => !done)
  const completed = (S.workouts || []).filter(workout => workout.d === today &&
    (workout.supervised === true || sessions.some(({ ids }) => includesRoutine(workout, ids[0]))))
  const active = S.active
  if (active?.editingWorkoutId || active?.backfill) return { kind: 'draft', draft: active, pending, completed }
  if (active) return { kind: 'active', active, pending, completed }
  const next = pending.find(({ ids }) => canStartSupervisedWorkout(S, ids, today, today))
  if (next) return { kind: 'pending', next, pending, completed }
  const result = completed.at(-1)
  if (result) return { kind: 'completed', result, pending, completed }
  if (pending.length) return { kind: 'unavailable', pending, completed }
  if (['offline', 'auth', 'error', 'held', 'pending'].includes(sync?.status)) return { kind: sync.status, pending, completed }
  if (!ready || !sync?.lastSynced) return { kind: 'loading', pending, completed }

  const programme = assignedProgramme(S, today)
  const start = programme?.run.startsOn || programme?.run.startedOn
  const first = start && start > today ? start : dayOffset(today, 1)
  const limit = programme ? dayOffset(programme.run.startedOn, programme.weeks * 7) : dayOffset(today, 7)
  for (let date = first; date <= limit; date = dayOffset(date, 1)) {
    const upcoming = assignedSessionsOn(S, date).find(session => !session.done && session.routines[0].ex?.length)
    if (upcoming) return { kind: 'rest', upcoming, date, pending }
  }
  return { kind: programme ? 'rest' : 'no-plan', pending }
}
