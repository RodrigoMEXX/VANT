import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMembers } from '../lib/trainer-api.js'
import { todayISO } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { trainerAgenda, trainerSummary, visibleAttentionFlags } from './dashboard/selectors.js'

const EMPTY_MAP = Object.freeze({})

const concernText = flag => ({
  missed: `${flag.n || 1} sesiones pendientes`,
  inactive: `${flag.days || 0} días sin entrenar`,
  pending: `${flag.n || 1} sugerencias por responder`,
  weight: 'Cambio de peso reciente',
}[flag.kind] || flag.kind)

export default function TrainerHome() {
  const programmeMap = useStore(state => state.S.trainerPrograms)
  const assignmentMap = useStore(state => state.S.trainerProgramAssignments)
  const programmes = programmeMap || EMPTY_MAP
  const assignments = useMemo(() => Object.values(assignmentMap || EMPTY_MAP), [assignmentMap])
  const [view, setView] = useState({ status: 'loading', members: [], today: todayISO() })

  useEffect(() => {
    let live = true
    setView(current => ({ ...current, status: 'loading' }))
    getMembers().then(response => {
      if (live) setView({ status: 'ready', members: response.members || [], today: response.today || todayISO() })
    }).catch(() => { if (live) setView(current => ({ ...current, status: 'error' })) })
    return () => { live = false }
  }, [])

  const people = useMemo(() => new Map(view.members.map(item => [item.member.id, item])), [view.members])
  const agenda = useMemo(() => trainerAgenda(assignments, programmes, view.today, 1).filter(item => people.has(item.memberId)), [assignments, programmes, view.today, people])
  const summary = useMemo(() => trainerSummary(view.members, assignments, view.today, programmes), [view.members, assignments, view.today, programmes])
  const attention = view.members.filter(member => !member.paused && visibleAttentionFlags(member).length)

  if (view.status === 'loading') return <main className="trainer-home" data-state="loading"><p className="muted">Cargando panel…</p></main>
  if (view.status === 'error') return <main className="trainer-home" data-state="error"><h1>No pudimos cargar el panel</h1><p className="muted">Revisa tu conexión e inténtalo de nuevo.</p></main>
  if (!view.members.length) return <main className="trainer-home" data-state="empty"><header className="trainer-heading"><p className="trainer-eyebrow">Espacio de entrenador</p><h1>Resumen</h1></header><section className="trainer-empty"><h2>Todavía no tienes clientes conectados</h2><p>Cuando un cliente acepte tu invitación, aparecerá aquí.</p></section></main>

  const cards = [
    ['active', 'Clientes activos', summary.active],
    ['adherence', 'Adherencia semanal', `${summary.adherence}%`],
    ['attention', 'Requieren atención', summary.attention],
    ['today', 'Sesiones hoy', agenda.length],
  ]

  return <main className="trainer-home" data-state="ready">
    <header className="trainer-heading"><p className="trainer-eyebrow">Espacio de entrenador</p><h1>Resumen</h1><p>Lo importante de tus clientes y sus planes, en un solo lugar.</p></header>
    <section className="trainer-summary-grid" aria-label="Resumen del día">
      {cards.map(([id, label, value]) => <article key={id} data-summary={id}><span>{label}</span><strong>{value}</strong></article>)}
    </section>
    <div className="trainer-dashboard-columns">
      <section className="trainer-panel"><div className="trainer-panel-heading"><h2>Requieren atención</h2><Link to="/trainer/athletes">Ver clientes</Link></div>
        {attention.length ? <div className="trainer-attention-list">{attention.map(item => <Link key={item.member.id} to={`/trainer/athletes/${encodeURIComponent(item.member.id)}`}>
          <strong>{item.member.name}</strong><span>{visibleAttentionFlags(item).map(concernText).join(' · ')}</span>
        </Link>)}</div> : <p className="muted">No hay alertas pendientes.</p>}
      </section>
      <section className="trainer-panel"><div className="trainer-panel-heading"><h2>Sesiones de hoy</h2><Link to="/trainer/calendar">Abrir calendario</Link></div>
        {agenda.length ? <div className="trainer-agenda-list">{agenda.map(item => <Link key={item.id} data-agenda-item to={`/trainer/athletes/${encodeURIComponent(item.memberId)}`}>
          <span className="trainer-slot">{item.slotLabel || item.slot}</span><span><strong>{item.name}</strong><small>{people.get(item.memberId)?.member.name}</small></span>
        </Link>)}</div> : <p className="muted">No hay sesiones programadas para hoy.</p>}
      </section>
    </div>
  </main>
}

export function TrainerSection({ title, text }) {
  return <main className="trainer-home"><header className="trainer-heading"><p className="trainer-eyebrow">Espacio de entrenador</p><h1>{title}</h1>{text && <p>{text}</p>}</header></main>
}
