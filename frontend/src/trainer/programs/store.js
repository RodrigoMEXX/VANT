import { useStore } from '../../store/useStore.js'
import { normalizeTrainerProgram } from './model.js'

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)

export function putTrainerProgram(state, program) {
  const clean = normalizeTrainerProgram(program)
  if (!clean) return null
  const programs = isObject(state.trainerPrograms) ? state.trainerPrograms : {}
  const previous = programs[clean.id]
  if (previous) {
    if (clean._baseVersion == null) clean._baseVersion = previous._baseVersion ?? previous.version ?? 0
    if (clean._baseUpdatedAt == null) clean._baseUpdatedAt = previous._baseUpdatedAt ?? previous.updatedAt ?? 0
  }
  state.trainerPrograms = { ...programs, [clean.id]: clean }
  return clean
}

export function saveTrainerProgram(program) {
  let saved = null
  useStore.getState().update(state => { saved = putTrainerProgram(state, program) })
  return saved
}

const assignmentRef = raw => {
  if (!isObject(raw) || !String(raw.id || '').trim() || !String(raw.programId || '').trim()) return null
  const fields = ['id', 'programId', 'version', 'memberId', 'assignedAt', 'status', 'startDate', 'initialWeek', 'outcome']
  return Object.fromEntries(fields.filter(key => raw[key] != null).map(key => [key, raw[key]]))
}

export function saveTrainerProgramAssignment(raw) {
  const clean = assignmentRef(raw)
  if (!clean) return null
  useStore.getState().update(state => {
    const assignments = isObject(state.trainerProgramAssignments) ? state.trainerProgramAssignments : {}
    state.trainerProgramAssignments = { ...assignments, [clean.id]: clean }
  })
  return clean
}
