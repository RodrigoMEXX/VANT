import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMembers } from '../../lib/trainer-api.js'
import { todayISO } from '../../lib/format.js'
import { useStore } from '../../store/useStore.js'
import { trainerAgenda } from '../dashboard/selectors.js'

const formatDate = iso => new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`))
const EMPTY_MAP = Object.freeze({})

export default function TrainerCalendar() {
  const programmeMap = useStore(state => state.S.trainerPrograms)
  const assignmentMap = useStore(state => state.S.trainerProgramAssignments)
  const programmes = programmeMap || EMPTY_MAP
  const assignments = useMemo(() => Object.values(assignmentMap || EMPTY_MAP), [assignmentMap])
  const [view, setView] = useState({ status: 'loading', members: [], today: todayISO() })

  useEffect(() => {
    let live = true
    getMembers().then(response => { if (live) setView({ status: 'ready', members: response.members || [], today: response.today || todayISO() }) })
      .catch(() => { if (live) setView(current => ({ ...current, status: 'error' })) })
    return () => { live = false }
  }, [])

  const people = useMemo(() => new Map(view.members.map(item => [item.member.id, item])), [view.members])
  const agenda = useMemo(() => trainerAgenda(assignments, programmes, view.today, 14).filter(item => people.has(item.memberId)), [assignments, programmes, view.today, people])
  const groups = useMemo(() => agenda.reduce((out, item) => { (out[item.date] ||= []).push(item); return out }, {}), [agenda])

  if (view.status === 'loading') return <main className="trainer-home" data-state="loading"><p className="muted">Cargando calendario…</p></main>
  if (view.status === 'error') return <main className="trainer-home" data-state="error"><h1>No pudimos cargar el calendario</h1><p className="muted">Revisa tu conexión e inténtalo de nuevo.</p></main>

  return <main className="trainer-home trainer-calendar" data-state={agenda.length ? 'ready' : 'empty'}>
    <header className="trainer-heading"><p className="trainer-eyebrow">Espacio de entrenador</p><h1>Calendario</h1><p>Próximas sesiones de tus clientes durante 14 días.</p></header>
    {!agenda.length ? <section className="trainer-empty"><h2>No hay sesiones programadas</h2><p>Asigna un programa para ver aquí las próximas sesiones.</p></section> :
      <section className="trainer-calendar-days">{Object.entries(groups).map(([date, items]) => <article key={date}>
        <h2>{formatDate(date)}</h2>
        <div className="trainer-agenda-list">{items.map(item => <Link key={item.id} data-agenda-item to={`/trainer/athletes/${encodeURIComponent(item.memberId)}`}>
          <span className="trainer-slot">{item.slotLabel || item.slot}</span><span><strong>{item.name}</strong><small>{people.get(item.memberId)?.member.name} · Semana {item.week}</small></span>
        </Link>)}</div>
      </article>)}</section>}
  </main>
}
