import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { uid } from '../../lib/format.js'
import { useStore } from '../../store/useStore.js'
import { createBlankTrainerWeek, createTrainerProgram } from './model.js'
import { saveTrainerProgram } from './store.js'

export default function ProgramList() {
  const navigate = useNavigate()
  const programMap = useStore(state => state.S.trainerPrograms)
  const programs = useMemo(() => Object.values(programMap || {}).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)), [programMap])
  const create = () => {
    const id = uid()
    saveTrainerProgram(createTrainerProgram({
      id,
      name: 'Nuevo programa',
      weeks: [createBlankTrainerWeek({ weekId: uid(), sessionId: uid() })],
    }))
    navigate(`/trainer/programs/${id}`)
  }
  return (
    <main className="trainer-home tr-program-list">
      <header className="tr-program-heading"><div><p className="trainer-eyebrow">Programas</p><h1>Constructor de planes</h1></div><button type="button" className="primary" onClick={create}>Nuevo programa</button></header>
      <div className="trainer-home-grid">
        {programs.map(program => <button type="button" className="trainer-home-card tr-program-card" key={program.id} onClick={() => navigate(`/trainer/programs/${program.id}`)}><strong>{program.name || 'Sin nombre'}</strong><span>{program.weeks.length} semanas · Versión {program.version}</span></button>)}
      </div>
      {!programs.length && <p className="muted">Todavía no has creado programas.</p>}
    </main>
  )
}
