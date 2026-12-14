import ExerciseGrid from './ExerciseGrid.jsx'
import DraftLabel from './DraftLabel.jsx'

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

export default function SessionCard({ session, expanded, catalogue, onToggle, onChange, onDelete, onCreateReusable, onOpenExercise, onDuplicate, onMove, canMoveUp, canMoveDown, scheduleFields }) {
  const edit = fields => onChange({ ...session, ...fields })
  return (
    <article className={'tr-session-card' + (expanded ? ' expanded' : '')} data-session-id={session.id}>
      <header className="tr-session-header">
        <button type="button" className="tr-session-toggle" aria-expanded={expanded} onClick={onToggle}>
          <span className="tr-session-title">{session.name || `Día ${session.weekday} ${session.slot}`}</span>
          <span>{expanded ? '−' : '+'}</span>
        </button>
        {onDelete && <button type="button" className="tr-session-delete" data-action="delete-session" aria-label={`Eliminar sesión ${session.name}`} onClick={onDelete}>
          {scheduleFields ? 'Eliminar sesión' : 'Eliminar'}
        </button>}
      </header>
      {expanded && <>
        <div className="tr-session-settings">
          <label>Nombre<DraftLabel data-field="session-name" value={session.name} maxLength={80} onSave={name => edit({ name })} /></label>
          {scheduleFields ?? <>
          <label>Día<select data-field="weekday" value={session.weekday} onChange={event => edit({ weekday: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 0].map(day => <option key={day} value={day}>{DAYS[day]}</option>)}
          </select></label>
          <label>Turno<select data-field="slot" value={session.slot} onChange={event => edit({ slot: event.target.value })}>
            <option value="AM">AM</option><option value="PM">PM</option><option value="custom">Personalizado</option>
          </select></label>
          <label>Hora local opcional<input type="time" value={session.localTime || ''}
            onChange={event => edit({ localTime: event.target.value })} /></label>
          <label>Duración total estimada (min)<input type="number" min="1" max="1440"
            value={session.totalSeconds ? session.totalSeconds / 60 : ''}
            onChange={event => edit({ totalSeconds: event.target.value ? Math.round(Number(event.target.value) * 60) : null })} /></label>
          <label>Distancia total estimada (m)<input type="number" min="1" max="1000000"
            value={session.totalMeters || ''}
            onChange={event => edit({ totalMeters: event.target.value ? Number(event.target.value) : null })} /></label>
          {session.slot === 'custom' && <label>Nombre del turno<DraftLabel value={session.slotLabel || ''} maxLength={40}
            onSave={slotLabel => edit({ slotLabel })} /></label>}
          </>}
          <div className="tr-session-tools">
            <button type="button" className="tr-readiness-toggle" aria-pressed={session.allowReadinessAdaptation === true}
              title="Si el chequeo indica fatiga, permite elegir una opción más ligera en esta sesión."
              onClick={() => edit({ allowReadinessAdaptation: !session.allowReadinessAdaptation })}>Ajuste por readiness: {session.allowReadinessAdaptation === true ? '✓ Activado' : 'Desactivado'}</button>
            {onDuplicate && <button type="button" onClick={onDuplicate}>Duplicar sesión</button>}
            {canMoveUp && <button type="button" onClick={() => onMove(-1)}>Subir sesión</button>}
            {canMoveDown && <button type="button" onClick={() => onMove(1)}>Bajar sesión</button>}
          </div>
        </div>
        <ExerciseGrid exercises={session.exercises || []} catalogue={catalogue} onChange={rows => edit({ exercises: rows })}
          onCreateReusable={onCreateReusable} onOpenExercise={onOpenExercise} />
      </>}
    </article>
  )
}
