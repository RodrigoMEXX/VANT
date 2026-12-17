import { hasCompletedWork } from './workout-model.js'
import { complementaryOf, supervisedOf } from './supervised.js'

export const SKIP_NOTE_MAX = 300

export const isSupervisedWorkout = (store, workout) => workout?.supervised === true ||
  (supervisedOf(store) && !(complementaryOf(store) && workout?.executionKind === 'additional' && !workout?.occurrence))

export const entryHasWork = entry => !entry?.skipped && !entry?.skippedNote && !!entry?.sets?.some(set => !set.done && !set.skippedNote)

export const exerciseResolved = entry => entry?.skipped === true || !!entry?.skippedNote || (!!entry?.sets?.length && !entryHasWork(entry))

export function approvedAlternatives(entry) {
  if (!entry || entry.skipped || entry.skippedNote || entry.sets?.some(hasCompletedWork)) return []
  const choices = entry.target?.approvedAlternatives
  const available = [...(entry.prescribedId ? [entry.prescribedId] : []), ...(Array.isArray(choices) ? choices : [])]
  return [...new Set(available)].filter(id => typeof id === 'string' && id && id !== entry.id)
}

export function substitutePrescribedExercise(entry, id) {
  if (!approvedAlternatives(entry).includes(id)) return false
  const prescribedId = entry.prescribedId || entry.id
  entry.id = id
  if (id === prescribedId) delete entry.prescribedId
  else entry.prescribedId = prescribedId
  return true
}

export const cleanSkipNote = note => typeof note === 'string' ? note.trim().slice(0, SKIP_NOTE_MAX) : ''

export function updateSkipNote(entry, note) {
  if (!entry) return false
  if (note === null && (entry.skipped || entry.skippedNote)) {
    delete entry.skipped
    delete entry.skippedNote
    return true
  }
  const text = cleanSkipNote(note)
  if (!text || (!entry.skippedNote && !entryHasWork(entry))) return false
  entry.skipped = true
  entry.skippedNote = text
  return true
}
