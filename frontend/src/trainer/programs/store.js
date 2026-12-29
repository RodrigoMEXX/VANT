import { useStore } from '../../store/useStore.js'
import { uid } from '../../lib/format.js'
import { advanceTrainerProgramLineage } from '../../lib/trainer-program-lineage.js'
import { createBlankTrainerWeek, createTrainerProgram, normalizeTrainerProgram } from './model.js'

export function createTrainerDraft() {
  return saveTrainerProgram(createTrainerProgram({
    id: uid(), name: 'Nuevo programa',
    weeks: [createBlankTrainerWeek({ weekId: uid(), sessionId: uid() })],
  }))
}

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)

export function putTrainerProgram(state, program) {
  const clean = normalizeTrainerProgram(program)
  if (!clean) return null
  const programs = isObject(state.trainerPrograms) ? state.trainerPrograms : {}
  const previous = programs[clean.id]
  if (previous) {
    if (clean._baseVersion == null) clean._baseVersion = previous._baseVersion ?? previous.version ?? 0
    if (clean._baseUpdatedAt == null) clean._baseUpdatedAt = previous._baseUpdatedAt ?? previous.updatedAt ?? 0
    advanceTrainerProgramLineage(previous, clean)
  }
  state.trainerPrograms = { ...programs, [clean.id]: clean }
  return clean
}

export function saveTrainerProgram(program, { requirePrimary = false } = {}) {
  let saved = null
  const persisted = useStore.getState().update(state => { saved = putTrainerProgram(state, program) }, true, requirePrimary)
  // Batch editors keep their own draft until the primary device copy is durable.
  // Preserve the legacy best-effort behavior for ordinary autosave callers.
  return requirePrimary && !persisted ? null : saved
}

// Assignment and updates read the immutable published copy from the server.
export async function syncPublishedProgram() {
  const store = useStore.getState()
  if (!store.user) return
  await store.pushState()
  const { user, sync } = useStore.getState()
  if (user?.id !== store.user.id || sync.offline || sync.auth || sync.pending || sync.held || sync.lastError) {
    throw new Error('El programa sigue guardado en este dispositivo. Vuelve a sincronizar antes de enviarlo.')
  }
}

const assignmentRef = raw => {
  if (!isObject(raw) || !String(raw.id || '').trim() || !String(raw.programId || '').trim()) return null
  const fields = ['id', 'programId', 'version', 'memberId', 'assignedAt', 'status', 'startDate', 'initialWeek', 'startMode', 'startDayOffset', 'outcome']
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
