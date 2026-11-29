import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { uid } from '../../lib/format.js'
import { sameTrainerProgramConflictRevision, sameTrainerProgramContent } from '../../lib/trainer-program-lineage.js'
import { useStore } from '../../store/useStore.js'
import { createBlankTrainerWeek, createTrainerProgram } from './model.js'
import { saveTrainerProgram } from './store.js'

function isRecoverableCopy(program, programs, assigned) {
  const sourceId = /^(.*)-conflict-[a-z0-9]+(?:-[a-z0-9]+-[a-z0-9]+)?$/.exec(program.id)?.[1]
  const source = sourceId && programs[sourceId]
  if (!source || assigned.has(program.id) || program.status !== 'draft' || program.version !== 0 ||
      program.published || program.createdAt !== source.createdAt || !program.name?.endsWith(' (conflict)')) return false
  if (sameTrainerProgramConflictRevision(program, source, sourceId)) return true

  const [week] = program.weeks || []
  if (program.name !== 'Nuevo programa (conflict)' || program.weeks?.length !== 1 || !week?.id) return false
  const [session] = week.sessions || []
  if (!Array.isArray(week.sessions) || week.sessions.length > 1 || (week.sessions.length === 1 && !session?.id)) return false
  const blank = createTrainerProgram({
    id: program.id, name: program.name, now: program.createdAt,
    weeks: [session ? createBlankTrainerWeek({ weekId: week.id, sessionId: session.id }) : { id: week.id, sessions: [] }],
  })
  return sameTrainerProgramContent(program, blank)
}

export default function ProgramList() {
  const navigate = useNavigate()
  const programMap = useStore(state => state.S.trainerPrograms)
  const assignmentMap = useStore(state => state.S.trainerProgramAssignments)
  const { programs, recovery } = useMemo(() => {
    const assigned = new Set(Object.values(assignmentMap || {}).map(ref => ref?.programId))
    const programs = [], recovery = []
    const sorted = Object.values(programMap || {}).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    for (const program of sorted) {
      if (isRecoverableCopy(program, programMap, assigned)) recovery.push(program)
      else programs.push(program)
    }
    return { programs, recovery }
  }, [programMap, assignmentMap])
  const create = () => {
    const id = uid()
    saveTrainerProgram(createTrainerProgram({
      id,
      name: 'Nuevo programa',
      weeks: [createBlankTrainerWeek({ weekId: uid(), sessionId: uid() })],
    }))
    navigate(`/trainer/programs/${id}`)
  }
  const card = program => <button type="button" className="trainer-home-card tr-program-card" key={program.id} onClick={() => navigate(`/trainer/programs/${program.id}`)}><strong>{program.name || 'Sin nombre'}</strong><span>{program.weeks.length} semanas · Versión {program.version}</span></button>
  return (
    <main className="trainer-home tr-program-list">
      <header className="tr-program-heading"><div><p className="trainer-eyebrow">Programas</p><h1>Constructor de planes</h1></div><button type="button" className="primary" onClick={create}>Nuevo programa</button></header>
      <div className="trainer-home-grid">
        {programs.map(card)}
      </div>
      {recovery.length > 0 && <details className="tr-conflict-recovery">
        <summary>Copias de conflicto recuperables ({recovery.length})</summary>
        <p className="muted">Borradores vacíos o idénticos al original. Puedes abrirlos para revisarlos.</p>
        <div className="trainer-home-grid">{recovery.map(card)}</div>
      </details>}
      {!programs.length && <p className="muted">Todavía no has creado programas.</p>}
    </main>
  )
}
