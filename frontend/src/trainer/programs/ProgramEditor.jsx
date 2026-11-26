import { useEffect, useMemo, useState } from 'react'
import { allExercises } from '../../lib/exercises.js'
import { uid } from '../../lib/format.js'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { getMembers, trainerError } from '../../lib/trainer-api.js'
import { customExSheet } from '../../sheets.jsx'
import { trainerProgrammeRow } from '../library/model.js'
import { createBlankTrainerWeek, duplicateTrainerWeek, MAX_PROGRAM_WEEKS } from './model.js'
import { saveTrainerProgram } from './store.js'
import WeekTabs from './WeekTabs.jsx'
import SessionCard from './SessionCard.jsx'
import AssignProgramSheet from './AssignProgramSheet.jsx'
import PublishUpdateSheet from './PublishUpdateSheet.jsx'
import AthletePreview from './AthletePreview.jsx'

const clone = value => JSON.parse(JSON.stringify(value))

export default function ProgramEditor({ programId }) {
  const program = useStore(state => state.S.trainerPrograms?.[programId] || null)
  const customEx = useStore(state => state.S.customEx)
  const exMerged = useStore(state => state.S.exMerged)
  const catalogue = useMemo(() => allExercises({ customEx, exMerged }), [customEx, exMerged])
  const [selectedWeekId, setSelectedWeekId] = useState(program?.weeks?.[0]?.id || '')
  const selectedWeek = program?.weeks?.find(week => week.id === selectedWeekId) || program?.weeks?.[0]
  const [expandedSessionId, setExpandedSessionId] = useState(selectedWeek?.sessions?.[0]?.id || '')
  const previewSession = selectedWeek?.sessions?.find(session => session.id === expandedSessionId) || selectedWeek?.sessions?.[0] || null
  const [previewOpen, setPreviewOpen] = useState(false)
  const [assignBusy, setAssignBusy] = useState(false)

  useEffect(() => {
    if (!program?.weeks?.some(week => week.id === selectedWeekId)) setSelectedWeekId(program?.weeks?.[0]?.id || '')
  }, [program, selectedWeekId])
  useEffect(() => {
    if (!selectedWeek?.sessions?.some(session => session.id === expandedSessionId)) setExpandedSessionId(selectedWeek?.sessions?.[0]?.id || '')
  }, [selectedWeek, expandedSessionId])

  if (!program) return <main className="tr-program-editor"><p>Programa no encontrado.</p></main>

  const persist = mutator => {
    const next = clone(program)
    mutator(next)
    next.updatedAt = Date.now()
    saveTrainerProgram(next)
  }
  const duplicateWeek = () => {
    if (program.weeks.length >= MAX_PROGRAM_WEEKS) return
    const newWeekId = uid()
    const next = duplicateTrainerWeek(program, selectedWeek.id, { id: newWeekId, childId: () => uid() })
    next.updatedAt = Date.now()
    saveTrainerProgram(next)
  }
  const addWeek = () => {
    if (program.weeks.length >= MAX_PROGRAM_WEEKS) return
    const weekId = uid()
    const sessionId = uid()
    persist(next => next.weeks.push(createBlankTrainerWeek({ weekId, sessionId })))
    setSelectedWeekId(weekId)
    setExpandedSessionId(sessionId)
  }
  const deleteWeek = () => {
    if (!selectedWeek || program.weeks.length <= 1) return
    const at = program.weeks.findIndex(week => week.id === selectedWeek.id)
    if (!window.confirm(`¿Eliminar la Semana ${at + 1} y todas sus sesiones?`)) return
    const survivors = program.weeks.filter(week => week.id !== selectedWeek.id)
    const fallback = survivors[Math.min(at, survivors.length - 1)]
    persist(next => { next.weeks = next.weeks.filter(week => week.id !== selectedWeek.id) })
    setSelectedWeekId(fallback.id)
    setExpandedSessionId(fallback.sessions?.[0]?.id || '')
  }
  const updateSession = changed => persist(next => {
    const week = next.weeks.find(item => item.id === selectedWeek.id)
    const at = week.sessions.findIndex(session => session.id === changed.id)
    if (at >= 0) week.sessions[at] = changed
  })
  const addSession = () => {
    const id = uid()
    persist(next => {
      const week = next.weeks.find(item => item.id === selectedWeek.id)
      const weekday = Math.min(6, Math.max(1, week.sessions.length + 1))
      week.sessions.push({ id, weekday, slot: 'AM', name: `Día ${weekday} AM`, exercises: [] })
    })
    setExpandedSessionId(id)
  }
  const deleteSession = session => {
    if (!selectedWeek || !window.confirm(`¿Eliminar la sesión “${session.name}” y sus ejercicios?`)) return
    const at = selectedWeek.sessions.findIndex(item => item.id === session.id)
    const survivors = selectedWeek.sessions.filter(item => item.id !== session.id)
    const fallback = survivors[Math.min(at, survivors.length - 1)]
    persist(next => {
      const week = next.weeks.find(item => item.id === selectedWeek.id)
      week.sessions = week.sessions.filter(item => item.id !== session.id)
    })
    if (expandedSessionId === session.id) setExpandedSessionId(fallback?.id || '')
  }
  const createReusableExercise = (name, onCreated) => customExSheet(null, exercise => {
    onCreated(trainerProgrammeRow(exercise, uid()))
  }, name)
  const openAssignment = async () => {
    if (!program.published || assignBusy) return
    setAssignBusy(true)
    try {
      const overview = await getMembers()
      const published = { id: program.id, name: program.published.name, version: program.published.version, weeks: program.published.weeks }
      useUI.getState().openSheet(close => <AssignProgramSheet program={published} members={overview.members || []} close={close} />)
    } catch (error) {
      useUI.getState().toast(trainerError(error))
    } finally { setAssignBusy(false) }
  }
  const openPublication = async () => {
    if (assignBusy) return
    setAssignBusy(true)
    try {
      const overview = await getMembers()
      const assignments = Object.values(useStore.getState().S.trainerProgramAssignments || {}).filter(item => item.programId === program.id)
      useUI.getState().openSheet(close => <PublishUpdateSheet program={program} members={overview.members || []} assignments={assignments} close={close} />)
    } catch (error) { useUI.getState().toast(trainerError(error)) }
    finally { setAssignBusy(false) }
  }

  return (
    <main className="tr-program-editor">
      <header className="tr-program-heading">
        <div><p className="trainer-eyebrow">Constructor de programa</p><h1>{program.name}</h1></div>
        <div className="tr-program-actions">
          <span className="tr-save-state">Guardado automático</span>
          <button type="button" data-action="toggle-preview" aria-expanded={previewOpen} onClick={() => setPreviewOpen(open => !open)}>Vista del cliente</button>
          <button type="button" data-action="publish-program" disabled={assignBusy} onClick={openPublication}>{program.published ? 'Publicar cambios' : 'Publicar'}</button>
          <button type="button" data-action="open-assignment" disabled={!program.published || assignBusy} onClick={openAssignment} title={!program.published ? 'Publica una versión antes de asignarla' : ''}>
            {assignBusy ? 'Cargando…' : 'Asignar'}
          </button>
        </div>
      </header>
      <WeekTabs
        weeks={program.weeks}
        selectedId={selectedWeek?.id}
        onSelect={id => { setSelectedWeekId(id); setExpandedSessionId(program.weeks.find(week => week.id === id)?.sessions?.[0]?.id || '') }}
        onAdd={addWeek}
        onDuplicate={duplicateWeek}
        onDelete={deleteWeek}
        addDisabled={program.weeks.length >= MAX_PROGRAM_WEEKS}
        duplicateDisabled={program.weeks.length >= MAX_PROGRAM_WEEKS}
        deleteDisabled={program.weeks.length <= 1}
      />
      <div className="tr-program-workspace">
        <section className="tr-session-stack" aria-label="Sesiones de la semana">
          {(selectedWeek?.sessions || []).map(session => (
            <SessionCard
              key={session.id}
              session={session}
              expanded={session.id === expandedSessionId}
              catalogue={catalogue}
              onToggle={() => setExpandedSessionId(current => current === session.id ? '' : session.id)}
              onChange={updateSession}
              onDelete={() => deleteSession(session)}
              onCreateReusable={createReusableExercise}
            />
          ))}
          <button type="button" className="tr-add-session" onClick={addSession}>+ Añadir sesión</button>
        </section>
      </div>
      {previewOpen && <div className="tr-preview-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPreviewOpen(false) }}>
        <AthletePreview weekNumber={Math.max(1, program.weeks.findIndex(week => week.id === selectedWeek?.id) + 1)} session={previewSession} onClose={() => setPreviewOpen(false)} />
      </div>}
    </main>
  )
}
