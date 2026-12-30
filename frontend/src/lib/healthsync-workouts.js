import { doneUnits, modeOf } from './history.js'
import { activitiesOf } from './activities.js'
import { hashId } from './weigh-ins.js'
import { cardioSport, SPORT } from './fit-export.js'
import { EXIDX } from './exercises.js'
import { modeForSet } from './workout-model.js'

const DAY = 86400e3
const START_TOLERANCE = 15 * 60000

const matchesActivity = (left, right) =>
  left.sport === right.sport && left.sport !== 'other' && Math.abs(left.start - right.start) <= 90000 &&
  Math.abs(left.seconds - right.seconds) <= 120 &&
  (left.meters == null || right.meters == null || Math.abs(left.meters - right.meters) <= Math.max(100, left.meters * 0.04))

const measuredFields = row => ['meters', 'kcal', 'avgHr', 'maxHr'].filter(key => Number.isFinite(row[key])).length

export function healthActivitySources(state, rows = []) {
  const allActivities = activitiesOf(state)
  const summary = item => ({ sport: item.sport, start: item.at, seconds: item.min * 60, meters: item.km == null ? null : item.km * 1000 })
  // Only reconcile unambiguous XML/native copies with the same recorded start, sport and duration.
  // Never delete stored activities or collapse manually entered records or ambiguous matches.
  const native = allActivities.filter(item => item.src === 'ah' || item.src === 'hc')
  const isXml = item => item.src === 'import' && !item.title && !item.note &&
    item.id === 'i' + hashId(`${item.at}|${item.sport}|${item.min}`)
  const imports = allActivities.filter(isXml)
  const exactCopy = (a, b) => a.d === b.d && a.at > 0 && b.at > 0 &&
    Math.abs(a.at - b.at) <= 1000 && a.min === b.min && matchesActivity(summary(a), summary(b))
  const activities = allActivities.filter(item => {
    if (!isXml(item)) return true
    const copies = native.filter(row => exactCopy(item, row))
    return copies.length !== 1 || imports.filter(row => exactCopy(row, copies[0])).length !== 1
  })
  const manual = activities.filter(item => item.src === 'manual').map(summary)
  const health = []
  const ids = new Set()
  const copies = new Map()
  for (const row of rows) {
    if (ids.has(row.id)) continue
    ids.add(row.id)
    const identity = [row.sport, row.activity, row.start, row.end, row.seconds].join('|')
    const previous = copies.get(identity)
    const linked = Boolean(row.completedWorkoutId)
    const previouslyLinked = Boolean(previous?.completedWorkoutId)
    if (!previous || (linked && !previouslyLinked) ||
        (linked === previouslyLinked && measuredFields(row) > measuredFields(previous))) {
      copies.set(identity, row)
    }
  }
  for (const row of copies.values()) {
    // Distinct strength sessions can compete for the same logged session. Keep both for review.
    if (row.sport !== 'strength' && health.some(existing => matchesActivity(existing, row))) continue
    if (manual.some(item => matchesActivity(item, row))) continue
    health.push(row)
  }
  return {
    health,
    activities: health.length ? activities.filter(item => item.src === 'manual' || !health.some(row => matchesActivity(summary(item), row))) : activities,
  }
}

const recordedStrength = workout => workout.id && workout.entries?.some(entry =>
  modeOf({ id: entry.id, ...entry.target }) === 'reps' && entry.sets?.some(set => doneUnits(set) > 0))

function epoch(value) {
  if (value == null || value === '') return NaN
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : Date.parse(value)
}

export function matchStrengthWorkouts(workouts = [], rows = [], { reserveExplicitLinks = false } = {}) {
  const locals = new Map()
  const starts = new Map()
  for (const workout of workouts) {
    if (!recordedStrength(workout)) continue
    const start = epoch(workout.start), end = epoch(workout.end)
    if (!Number.isFinite(start) || !(end > start)) continue
    const interval = { workout, start, end }
    locals.set(workout.id, interval)
    const day = Math.floor(start / DAY)
    if (!starts.has(day)) starts.set(day, [])
    starts.get(day).push(interval)
  }

  const byWorkout = new Map()
  const used = new Set()
  for (const row of rows) {
    if (row.sport !== 'strength' || !locals.has(row.completedWorkoutId) || byWorkout.has(row.completedWorkoutId)) continue
    byWorkout.set(row.completedWorkoutId, row)
    used.add(row.id)
  }

  const possible = new Map()
  const occurrences = new Map()
  for (const row of rows) {
    if (row.sport !== 'strength' || used.has(row.id) || (reserveExplicitLinks && row.completedWorkoutId)) continue
    const day = Math.floor(row.start / DAY)
    const nearby = [day - 1, day, day + 1].flatMap(key => starts.get(key) || [])
    const options = nearby.filter(({ workout, start, end }) =>
      !byWorkout.has(workout.id) && Math.abs(start - row.start) <= START_TOLERANCE &&
      Math.min(end, row.end) - Math.max(start, row.start) >= Math.max(end - start, row.end - row.start) / 2
    ).map(({ workout }) => workout)
    if (!options.length) continue
    possible.set(row.id, options)
    for (const workout of options) occurrences.set(workout.id, (occurrences.get(workout.id) || 0) + 1)
  }

  const candidates = new Map()
  for (const row of rows) {
    const options = possible.get(row.id)
    if (!options) continue
    if (options.length === 1 && occurrences.get(options[0].id) === 1) {
      byWorkout.set(options[0].id, row)
      used.add(row.id)
    } else {
      candidates.set(row.id, options)
    }
  }
  return {
    byWorkout, candidates, used,
    separate: rows.filter(row => !used.has(row.id) && !candidates.has(row.id)),
  }
}

// Canonical sport is inferred only from completed work. Never use the planned
// title, or an arbitrary generic cardio workout, as evidence of a matching sport.
export function studioSport(workout) {
  const sports = new Set()
  let reps = false, other = false, cardio = false
  for (const entry of workout?.entries || []) {
    for (const set of entry.sets || []) {
      if (!doneUnits(set)) continue
      const mode = modeForSet(set, entry.target)
      if (mode === 'reps') reps = true
      else if (mode === 'cardio') {
        cardio = true
        sports.add(cardioSport(EXIDX[entry.id] || entry)[0])
      } else other = true
    }
  }
  if (cardio && (reps || other || sports.size > 1)) return 'hybrid'
  if (!cardio) return reps ? 'strength' : null
  return ({ [SPORT.running]: 'run', [SPORT.cycling]: 'ride', [SPORT.rowing]: 'row', [SPORT.walking]: 'walk' })[[...sports][0]] || null
}

const interval = row => { const start = epoch(row.start), end = epoch(row.end); return Number.isFinite(start) && end > start ? { start, end } : null }
const overlaps = (a, b) => a && b && Math.abs(a.start - b.start) <= START_TOLERANCE &&
  Math.min(a.end, b.end) - Math.max(a.start, b.start) >= Math.max(a.end-a.start, b.end-b.start)/2
const exactInterval = (a, b) => a && b && Math.abs(a.start-b.start) <= 1000 && Math.abs(a.end-b.end) <= 1000

// Sharing cannot use merely overlapping intervals. Require a unique explicit link
// or exact start/end plus compatible sport and no competing nearby candidates.
export function exactStudioWatch(workouts = [], workout, rows = []) {
  const current = workouts.find(row => row.id === workout?.id)
  if (!current || epoch(current.start) !== epoch(workout.start) || epoch(current.end) !== epoch(workout.end)) return undefined
  const period = interval(current), sport = studioSport(current)
  if (!period) return undefined
  const linked = rows.filter(row => row.completedWorkoutId === current.id)
  if (linked.length) return linked.length === 1 && (!sport || linked[0].sport === sport) ? linked[0] : undefined
  if (!sport) return undefined
  const possible = rows.filter(row => !row.completedWorkoutId && row.sport === sport && overlaps(period, interval(row)))
  if (possible.length !== 1 || !exactInterval(period, interval(possible[0]))) return undefined
  const candidate = possible[0]
  const competing = workouts.some(row => row.id !== current.id && studioSport(row) === sport && overlaps(interval(row), interval(candidate)) &&
    !rows.some(receipt => receipt.completedWorkoutId === row.id && receipt.sport === sport))
  return competing ? undefined : candidate
}
