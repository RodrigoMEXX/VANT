import { describeDose, exerciseKind } from './dosage.js'

const videoOf = exercise => exercise?.video || exercise?.gif || exercise?.url || ''

const groupLetter = index => {
  let value = index + 1
  let label = ''
  while (value > 0) {
    value -= 1
    label = String.fromCharCode(65 + (value % 26)) + label
    value = Math.floor(value / 26)
  }
  return label
}

export function exerciseGroupLabels(exercises = []) {
  const counts = new Map()
  for (const exercise of exercises) if (exercise?.group) counts.set(exercise.group, (counts.get(exercise.group) || 0) + 1)
  const groups = new Map()
  const positions = new Map()
  const labels = new Map()
  const circuits = new Map()
  for (const exercise of exercises) {
    if (!exercise?.group || counts.get(exercise.group) < 2) continue
    if (exercise.groupKind === 'circuit') {
      if (!circuits.has(exercise.group)) circuits.set(exercise.group, circuits.size + 1)
      labels.set(exercise.id, `Circuito ${circuits.get(exercise.group)}`)
      continue
    }
    if (!groups.has(exercise.group)) groups.set(exercise.group, groupLetter(groups.size))
    const position = (positions.get(exercise.group) || 0) + 1
    positions.set(exercise.group, position)
    labels.set(exercise.id, `${groups.get(exercise.group)}${position}`)
  }
  return labels
}

function prescription(exercise) {
  const parts = []
  if (exercise.sets != null || exercise.reps != null) parts.push(`${exercise.sets ?? '–'} × ${exercise.reps ?? '–'}`)
  if (exercise.load != null && exercise.load !== '') parts.push(`${exercise.load} kg`)
  if (exercise.rir != null && exercise.rir !== '') parts.push(`RIR ${exercise.rir}`)
  if (exercise.restSec != null && exercise.restSec !== '') parts.push(`${exercise.restSec} s descanso`)
  return parts.join(' · ') || 'El cliente registra sus series durante la sesión'
}

export default function AthletePreview({ weekNumber, session, onClose }) {
  const exercises = session?.exercises || []
  const groupLabels = exerciseGroupLabels(exercises)
  return (
    <aside className="tr-athlete-preview" aria-label="Vista previa del cliente" role="dialog">
      <div className="tr-preview-label"><span>Vista del cliente</span>{onClose && <button type="button" data-action="close-preview" aria-label="Cerrar vista del cliente" onClick={onClose}>×</button>}</div>
      <div className="tr-preview-phone">
        <header className="tr-preview-header">
          <span className="tr-preview-kicker">TU ENTRENAMIENTO</span>
          <h2>{session?.name || 'Selecciona una sesión'}</h2>
          {session && <p>Semana {weekNumber} · Día {session.weekday} · {session.slot === 'custom' ? (session.slotLabel || 'Sesión') : session.slot}</p>}
        </header>
        <div className="tr-preview-body">
          {exercises.length ? exercises.map((exercise, index) => {
            const adaptive = exerciseKind(exercise) !== 'strength' || !!exercise.variableSets
            return (
            <article className="tr-preview-exercise" key={exercise.id || `${exercise.name}-${index}`}>
              <header>
                {exercise.groupKind !== 'circuit' && <span className="tr-preview-number">{index + 1}</span>}
                {groupLabels.has(exercise.id) && <span className="tr-preview-group">{exercise.circuitName || groupLabels.get(exercise.id)}</span>}
                <h3>{exercise.name || 'Ejercicio'}</h3>
                {videoOf(exercise) && <button type="button" className="tr-preview-play" aria-label={`Reproducir ${exercise.name}`} disabled>▶</button>}
              </header>
              <p className="tr-preview-prescription">{exercise.variableSets ? `${exercise.variableSets.length} series variables` : adaptive ? describeDose(exercise) : prescription(exercise)}</p>
              {exercise.circuitRounds != null && <p className="tr-preview-prescription">
                {exercise.circuitRounds} vueltas{exercise.circuitRestSec > 0 ? ` · ${exercise.circuitRestSec} s entre vueltas` : ''}
              </p>}
              {exercise.note && <p className="tr-preview-note">{exercise.note}</p>}
              {adaptive ? exercise.variableSets?.map((set, setIndex) => (
                <div className="tr-preview-set tr-preview-dose" key={setIndex}><span>{setIndex + 1}</span><span>{describeDose(exercise, set) || '–'}</span></div>
              )) : <><div className="tr-preview-set-head"><span>Serie</span><span>Reps</span><span>Carga</span></div>
              {Array.from({ length: Math.min(Math.max(Number(exercise.sets) || 1, 1), 6) }, (_, setIndex) => (
                <div className="tr-preview-set" key={setIndex}>
                  <span>{setIndex + 1}</span><span>{exercise.reps ?? '–'}</span><span>{exercise.load ?? '–'}</span>
                </div>
              ))}</>}
            </article>
          )}) : <div className="tr-preview-empty">
            <span aria-hidden="true">＋</span>
            <strong>Aún no hay ejercicios en esta sesión</strong>
            <p>Cuando los añadas a la cuadrícula aparecerán aquí, tal como los verá el cliente.</p>
          </div>}
        </div>
      </div>
    </aside>
  )
}
