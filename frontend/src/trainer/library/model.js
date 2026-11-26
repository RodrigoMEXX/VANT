import { allExercises, isCustomEx, searchExercises } from '../../lib/exercises.js'

const validExercise = exercise => exercise && typeof exercise === 'object' && exercise.id != null
const nameOf = exercise => exercise?.n || exercise?.name || ''
const mediaOf = exercise => exercise?.url || exercise?.gif || exercise?.video || ''

const filtered = (list, { query = '', bodyPart = '', equipment = '' }) => {
  let result = list
  if (bodyPart) result = result.filter(exercise => exercise.bp === bodyPart)
  if (equipment) result = result.filter(exercise => exercise.eq === equipment)
  return searchExercises(result, query || '')
}

export function trainerLibraryResults(state, filters = {}, limit = 40) {
  const customEx = Array.isArray(state?.customEx) ? state.customEx.filter(validExercise) : []
  const ownIds = new Set(customEx.map(exercise => exercise.id))
  const exercises = allExercises({ ...(state || {}), customEx }).filter(validExercise)
  const source = filters.source || 'all'
  const ownAll = source === 'catalogue' ? [] : filtered(exercises.filter(exercise => ownIds.has(exercise.id)), filters)
  const catalogueAll = source === 'own' ? [] : filtered(exercises.filter(exercise => !ownIds.has(exercise.id)), filters)
  const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 40

  return {
    own: ownAll,
    catalogue: catalogueAll.slice(0, cap),
    total: ownAll.length + catalogueAll.length,
  }
}

export function trainerProgrammeRow(exercise, id) {
  const row = {
    id,
    exerciseId: exercise?.id,
    name: nameOf(exercise),
  }
  const personal = isCustomEx(exercise) || exercise?.custom === true
  if (personal) {
    row.personal = true
    if (exercise?.bp) row.muscle = exercise.bp
    if (exercise?.eq) row.equipment = exercise.eq
  }
  const video = mediaOf(exercise)
  if (video) row.video = video
  return row
}
