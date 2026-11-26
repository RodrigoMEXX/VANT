import ExerciseGrid from './ExerciseGrid.jsx'

export default function SessionCard({ session, expanded, catalogue, onToggle, onChange, onDelete, onCreateReusable }) {
  return (
    <article className={'tr-session-card' + (expanded ? ' expanded' : '')} data-session-id={session.id}>
      <header className="tr-session-header">
        <button type="button" className="tr-session-toggle" aria-expanded={expanded} onClick={onToggle}>
          <span className="tr-session-title">{session.name || `Día ${session.weekday} ${session.slot}`}</span>
          <span>{expanded ? '−' : '+'}</span>
        </button>
        <button type="button" className="tr-session-delete" data-action="delete-session" aria-label={`Eliminar sesión ${session.name}`} onClick={onDelete}>
          Eliminar
        </button>
      </header>
      {expanded && <ExerciseGrid exercises={session.exercises || []} catalogue={catalogue} onChange={rows => onChange({ ...session, exercises: rows })} onCreateReusable={onCreateReusable} />}
    </article>
  )
}
