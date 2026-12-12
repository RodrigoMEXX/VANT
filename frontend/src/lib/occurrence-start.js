// Freeze the server-issued reference on the local draft before any edits or offline sync.
export function trackedOccurrenceAt(state, routineId, date) {
  const installed = state.programme
  const program = state.programmes?.[installed?.id]
  const candidates = Object.values(state.trainingOccurrences?.items || {}).filter(item =>
    !item.retired && item.date === date && item.routineId === routineId &&
    item.trainerId === program?.src?.trainerId && item.programId === program?.src?.programId &&
    (!installed?.occurrenceRun || installed.occurrenceRun === item.run))
  return candidates.length === 1 ? candidates[0] : null
}

export function referenceForPlannedStart(state, ids, date) {
  if (!Array.isArray(ids) || ids.length !== 1) return null
  const routine = (state.routines || []).find(item => item.id === ids[0])
  const item = trackedOccurrenceAt(state, ids[0], date)
  if (!routine || !item || item.workoutId) return null
  const revision = item.revisions?.at(-1)
  if (!revision || revision.until || revision.date !== date || revision.sourceStamp !== (routine._ts ?? null)) return null
  return { id: item.id, revision: revision.id }
}
