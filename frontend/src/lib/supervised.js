import { trackedOccurrenceAt } from './occurrence-start.js'
import { todayISO, isoOf, weekStartOf, weekDayOffset } from './format.js'
import { programmeStatus } from './programmes.js'

export const isAssignedRoutine = routine => ['trainer', 'trainer-program'].includes(routine?.origin?.kind)
const accountBenefitsOf = store => store.user?.accountBenefits ?? store.config?.account_benefits
export const complementaryOf = store => accountBenefitsOf(store)?.complementary === true
export const usesPersonalRoutineDraft = store => store.user?.managedAccess?.role === 'athlete' &&
  !!(store.user.accountBenefits || store.config?.account_policy)
export const advancedOf = store => accountBenefitsOf(store)?.advanced !== false
export const statusAvailableOf = store => !!store.user && (!store.user.managedAccess || store.user.managedAccess.role==='athlete') &&
  (advancedOf(store) || store.config?.adaptive_status_v2===true)
export const preservesAssignedOf = store => accountBenefitsOf(store)?.preserve_assigned === true

export const isSupervised = config => config?.trainers?.roles?.supervised === true
const coachSource = origin => origin?.kind === 'trainer-program'
const workoutIds = workout => Array.isArray(workout?.routineIds) ? workout.routineIds : [workout?.routineId]

const trackedWorkout = (S, item) => (S.workouts || []).find(workout =>
  workout.occurrence?.id === item.id && (!item.workoutId || workout.id === item.workoutId))

export function assignedProgramme(S, iso = todayISO()) {
  const start = S?.programme?.startsOn || S?.programme?.startedOn
  const startDate = new Date(start + 'T12:00:00')
  if (Number.isFinite(+startDate)) startDate.setDate(startDate.getDate() - weekDayOffset(startDate.getDay(), S?.programme?.startMode === 'calendar' ? 1 : weekStartOf(S)))
  const firstDay = S?.programme?.startMode === 'exact' ? start : Number.isFinite(+startDate) ? isoOf(startDate) : start
  const status = programmeStatus(S, iso < start && iso >= firstDay ? start : iso)
  return coachSource(status?.programme?.src) ? status : null
}

export function assignedSessionsOn(S, iso = todayISO()) {
  const assigned = assignedProgramme(S, iso)
  const weekday = S?.programme?.startMode === 'exact' ? (1 + (Math.round((Date.parse(iso) - Date.parse(S.programme.startedOn)) / 86400000) + (S.programme.startDayOffset || 0)) % 7 + 7) % 7 : new Date(iso + 'T12:00:00').getDay()
  if (!assigned) {
    const override = S.dayPlan?.[iso]
    const legacyIds = [].concat(override ?? S.week?.[weekday] ?? []).filter(id => id !== 'rest')
    return [...new Set(legacyIds)].flatMap(id => {
      const routine = (S.routines || []).find(r => r.id === id && r.origin?.kind === 'trainer')
      const done = (S.workouts || []).some(workout => (workout.scheduledDate || workout.d) === iso && workoutIds(workout).includes(id))
      return routine ? [{ ids: [id], routines: [routine], done }] : []
    })
  }
  if (assigned.pending || assigned.done || assigned.paused) return []
  const rawWeek = S.programmes?.[assigned.run.id]?.weeks?.[assigned.week - 1]
  const scheduled = rawWeek?.days || assigned.current?.days || assigned.programme.days
  // Date-specific lists are written by the server after the coach approves a move.
  // The athlete's older day overrides and regular weekly plan do not affect assignments.
  const override = S.supervisedSchedule?.[iso]
  const ids = Array.isArray(override) ? override : scheduled?.[weekday] || []
  const source = assigned.programme.src
  const routines = new Map((S.routines || []).filter(routine => {
    const origin = routine.origin
    return coachSource(origin) && origin.programId === source.programId && origin.trainerId === source.trainerId
      && (!rawWeek?.id || origin.weekId === rawWeek.id || (Array.isArray(override) && override.includes(routine.id)))
  }).map(routine => [routine.id, routine]))
  const completed = new Set((S.workouts || []).filter(workout =>
    (workout.scheduledDate || workout.d) === iso || (Array.isArray(override) && workout.assignedPlanCarry === true)).flatMap(workoutIds))
  return [...new Set(ids)].flatMap(id => {
    const routine = routines.get(id)
    const tracked = trackedOccurrenceAt(S, id, iso)
    return routine ? [{ ids: [id], routines: [routine], done: tracked ? !!tracked.workoutId || !!trackedWorkout(S, tracked) : completed.has(id) }] : []
  })
}

export function withinAssignedWindow(iso, today = todayISO()) {
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
  return validDate(iso) && validDate(today) && Math.abs(Date.parse(iso) - Date.parse(today)) <= 7 * 86400000
}

export function canStartSupervisedWorkout(S, ids, iso = todayISO(), today = todayISO()) {
  if (!withinAssignedWindow(iso, today)) return false
  return !S.active && Array.isArray(ids) && ids.length === 1 && assignedSessionsOn(S, iso).some(session =>
    session.ids[0] === ids[0] && !session.done && session.routines[0].ex?.length > 0)
}

export function completedAssignedWorkout(S, ids, iso, today = todayISO()) {
  if (S.active || !withinAssignedWindow(iso, today) || !assignedSessionsOn(S, iso).some(session => session.done && session.ids[0] === ids?.[0])) return null
  const tracked = trackedOccurrenceAt(S, ids[0], iso)
  if (tracked) return trackedWorkout(S, tracked) || null
  return (S.workouts || []).find(workout => (workout.scheduledDate || workout.d) === iso && workoutIds(workout).includes(ids[0])) || null
}

export function isAssignedActive(S) {
  const active = S.active
  if (!active?.d || active.editingWorkoutId || active.backfill) return false
  const ids = workoutIds(active)
  const reference = active.occurrence
  const occurrence = reference && S.trainingOccurrences?.items?.[reference.id]
  if (occurrence && occurrence.routineId === ids[0] && occurrence.revisions?.some(revision => revision.id === reference.revision)) return true
  return ids.length === 1 && assignedSessionsOn(S, active.scheduledDate || active.d).some(session => session.ids[0] === ids[0])
}

const roleKey = (server, memberId) => 'gym_supervised:' + JSON.stringify([server, memberId])

export function cachedSupervised(server, memberId) {
  if (!memberId) return false
  try { return localStorage.getItem(roleKey(server, memberId)) === '1' } catch { return false }
}

export function rememberSupervised(server, memberId, enabled) {
  if (!memberId) return
  try {
    const key = roleKey(server, memberId)
    if (enabled) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch { /* local storage unavailable */ }
}

export function supervisedOf(state) {
  if (!state.user?.id) return false
  if (typeof state.supervisedLive === 'boolean') return state.supervisedLive
  if (isSupervised(state.config)) return true
  return (!state.config || state.config.signed_in === false) && state.supervisedCached === true
}
