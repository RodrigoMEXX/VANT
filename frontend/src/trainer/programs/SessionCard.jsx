import ExerciseGrid from './ExerciseGrid.jsx'

export default function SessionCard({ session, expanded, catalogue, onToggle, onChange }) {
  return (
    <article className={'tr-session-card' + (expanded ? ' expanded' : '')} data-session-id={session.id}>
      <button type="button" className="tr-session-header" aria-expanded={expanded} onClick={onToggle}>
        <span className="tr-session-title">{session.name || `Día ${session.weekday} ${session.slot}`}</span>
        <span>{expanded ? '−' : '+'}</span>
      </button>
      {expanded && <ExerciseGrid exercises={session.exercises || []} catalogue={catalogue} onChange={rows => onChange({ ...session, exercises: rows })} />}
    </article>
  )
}
