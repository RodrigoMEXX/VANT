export const TRAINER_PROGRAM_SCHEMA = 1
export const MAX_PROGRAM_WEEKS = 16

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value))
const text = (value, max) => String(value ?? '').trim().slice(0, max)
const integer = (value, min, max, fallback = min) => {
  const number = Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback
  return Math.max(min, Math.min(max, number))
}
const time = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0

export function createBlankTrainerWeek({ weekId, sessionId }) {
  return {
    id: text(weekId, 120),
    sessions: [{ id: text(sessionId, 120), weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [] }],
  }
}

function serializeExercise(row) {
  if (!isObject(row)) return null
  const exerciseId = text(row.exerciseId, 120)
  const name = text(row.name, 120)
  if (!exerciseId && !name) return null
  const out = { ...clone(row), id: text(row.id, 120), exerciseId, name }
  if (row.sets != null) out.sets = integer(row.sets, 1, 20, 1)
  if (row.reps != null) out.reps = integer(row.reps, 0, 999, 0)
  if (row.rir != null) out.rir = integer(row.rir, 0, 10, 0)
  if (row.rpe != null) out.rpe = Math.max(1, Math.min(10, Number(row.rpe) || 1))
  if (row.restSec != null) out.restSec = integer(row.restSec, 0, 3600, 0)
  if (row.note != null) out.note = String(row.note).slice(0, 500)
  return out
}

export function serializeSession(session) {
  if (!isObject(session) || !text(session.id, 120)) return null
  const slot = ['AM', 'PM', 'custom'].includes(session.slot) ? session.slot : 'custom'
  const out = {
    ...clone(session),
    id: text(session.id, 120),
    weekday: integer(session.weekday, 0, 6, 0),
    slot,
    name: text(session.name, 80),
    exercises: (Array.isArray(session.exercises) ? session.exercises : []).map(serializeExercise).filter(Boolean).slice(0, 100),
  }
  if (slot === 'custom') out.slotLabel = text(session.slotLabel, 40)
  else delete out.slotLabel
  return out
}

function serializeWeek(week) {
  if (!isObject(week) || !text(week.id, 120)) return null
  return {
    ...clone(week),
    id: text(week.id, 120),
    sessions: (Array.isArray(week.sessions) ? week.sessions : []).map(serializeSession).filter(Boolean),
  }
}

export function normalizeTrainerProgram(raw) {
  if (!isObject(raw) || !text(raw.id, 120)) return null
  const weeks = (Array.isArray(raw.weeks) ? raw.weeks : []).map(serializeWeek).filter(Boolean).slice(0, MAX_PROGRAM_WEEKS)
  if (!weeks.length) return null
  const status = ['draft', 'published', 'archived'].includes(raw.status) ? raw.status : 'draft'
  return {
    ...clone(raw),
    id: text(raw.id, 120),
    schema: TRAINER_PROGRAM_SCHEMA,
    name: text(raw.name, 120),
    version: integer(raw.version, 0, Number.MAX_SAFE_INTEGER, 0),
    status,
    createdAt: time(raw.createdAt),
    updatedAt: time(raw.updatedAt),
    weeks,
  }
}

export function createTrainerProgram({ name, weeks = 1, now = Date.now(), id }) {
  const count = Array.isArray(weeks) ? null : integer(weeks, 1, MAX_PROGRAM_WEEKS, 1)
  const list = Array.isArray(weeks) && weeks.length
    ? weeks
    : Array.from({ length: count ?? 1 }, (_, index) => ({ id: `${id}-week-${index + 1}`, sessions: [] }))
  return normalizeTrainerProgram({
    id,
    schema: TRAINER_PROGRAM_SCHEMA,
    name,
    version: 0,
    status: 'draft',
    createdAt: time(now),
    updatedAt: time(now),
    weeks: list,
  })
}

export function duplicateTrainerWeek(program, weekId, { id, childId } = {}) {
  const source = normalizeTrainerProgram(program)
  if (!source || source.weeks.length >= MAX_PROGRAM_WEEKS) return source
  const at = source.weeks.findIndex(week => week.id === weekId)
  if (at < 0 || !text(id, 120)) return source
  const makeChildId = (oldId, kind, index) => typeof childId === 'function'
    ? childId(oldId, kind, index)
    : `${text(childId || id, 80)}-${kind}-${index + 1}`
  const week = clone(source.weeks[at])
  week.id = text(id, 120)
  week.sessions = week.sessions.map((session, sessionIndex) => ({
    ...session,
    id: text(makeChildId(session.id, 'session', sessionIndex), 120),
    exercises: session.exercises.map((exercise, exerciseIndex) => ({
      ...exercise,
      id: text(makeChildId(exercise.id, 'exercise', exerciseIndex), 120),
    })),
  }))
  const out = clone(source)
  out.weeks.splice(at + 1, 0, week)
  out.status = 'draft'
  return out
}

const deepFreeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  for (const child of Object.values(value)) deepFreeze(child)
  return Object.freeze(value)
}

export function publishTrainerProgram(program, now = Date.now()) {
  const clean = normalizeTrainerProgram(program)
  if (!clean) return null
  const version = integer(clean.version, 0, Number.MAX_SAFE_INTEGER - 1, 0) + 1
  const versions = isObject(clean.versions) ? clone(clean.versions) : {}
  if (clean.published && clean.version > 0) versions[clean.version] = clone(clean.published)
  const published = deepFreeze({
    schema: TRAINER_PROGRAM_SCHEMA,
    version,
    publishedAt: time(now),
    name: clean.name,
    weeks: clone(clean.weeks),
  })
  return { ...clean, version, status: 'published', updatedAt: time(now), versions, published }
}
