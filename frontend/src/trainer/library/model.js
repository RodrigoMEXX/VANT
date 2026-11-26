import { isCustomEx } from '../../lib/exercises.js'

const nameOf = exercise => exercise?.n || exercise?.name || ''
const mediaOf = exercise => exercise?.url || exercise?.gif || exercise?.video || ''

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
