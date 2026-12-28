import { useEffect, useMemo, useState } from 'react'
import { allExercises } from '../../lib/exercises.js'
import { uid } from '../../lib/format.js'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { getMembers, trainerError } from '../../lib/trainer-api.js'
import { customExSheet, exerciseDetailSheet } from '../../sheets.jsx'
import { trainerProgrammeRow } from '../library/model.js'
import { createBlankTrainerWeek, duplicateTrainerWeek, MAX_PROGRAM_WEEKS } from './model.js'
import { saveTrainerProgram } from './store.js'
import WeekTabs from './WeekTabs.jsx'
import { useDirectSessionOrder, useMovedSessionFocus, applyTemplateOrder, templateSlotLabel, templateSlots } from './SessionOrderList.jsx'
import SessionCard from './SessionCard.jsx'
import AssignProgramSheet from './AssignProgramSheet.jsx'
import PublishUpdateSheet from './PublishUpdateSheet.jsx'
import AthletePreview from './AthletePreview.jsx'
import ProgramWorkspace from './ProgramWorkspace.jsx'
import DraftLabel from './DraftLabel.jsx'

const clone = value => JSON.parse(JSON.stringify(value))

export default function ProgramEditor({ programId, athleteId }) {
  const program = useStore(state => state.S.trainerPrograms?.[programId] || null)
  const customEx = useStore(state => state.S.customEx)
  const exMerged = useStore(state => state.S.exMerged)
  const sync = useStore(state => state.sync)
  const catalogue = useMemo(() => allExercises({ customEx, exMerged }), [customEx, exMerged])
  const [selectedWeekId, setSelectedWeekId] = useState(program?.weeks?.[0]?.id || '')
  const selectedWeek = program?.weeks?.find(week => week.id === selectedWeekId) || program?.weeks?.[0]
  const [expandedSessionId, setExpandedSessionId] = useState(selectedWeek?.sessions?.[0]?.id || '')
  const previewSession = selectedWeek?.sessions?.find(session => session.id === expandedSessionId) || selectedWeek?.sessions?.[0] || null
  const [previewOpen, setPreviewOpen] = useState(false)
  const [assignBusy, setAssignBusy] = useState(false)
  const [orderDraft, setOrderDraft] = useState(null)
  const orderedSlots = templateSlots(selectedWeek?.sessions || [])
  const keys = orderedSlots.map(session=>session.id)
  const weekdays = [1,2,3,4,5,6,0]
  const dayNames = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado']
  const emptyKeys = weekdays.filter(day=>!orderedSlots.some(session=>session.weekday===day)).map(String)
  const templateDraft = orderDraft?.move ? orderedSlots.map(session=>session.id===orderDraft.move.id ? {...session,weekday:orderDraft.move.weekday} : session)
    : orderDraft ? applyTemplateOrder(orderedSlots,orderDraft.order) : orderedSlots
  const direct = useDirectSessionOrder(orderDraft?.order || keys, order=>{
    setOrderDraft(keys.every((key,index)=>key===order[index]) ? null :
      {weekId:selectedWeek.id,originalKeys:keys,order,
        slots:orderedSlots.map(session=>({key:session.id,name:session.name,label:templateSlotLabel(session)}))})
  }, assignBusy || previewOpen || !!orderDraft?.move, {
    emptyKeys:orderDraft ? [] : emptyKeys,
    onEmptyDrop:(id,target)=>{
      if (orderDraft || !keys.includes(id) || !emptyKeys.includes(target)) return
      setOrderDraft({weekId:selectedWeek.id,originalKeys:keys,order:keys,
        slots:orderedSlots.map(session=>({key:session.id,name:session.name,label:templateSlotLabel(session)})),
        move:{id,weekday:Number(target)}})
    },
  })


  useMovedSessionFocus(direct.root,orderDraft?.move || null)
  useEffect(() => {
    if (!program?.weeks?.some(week => week.id === selectedWeekId)) setSelectedWeekId(program?.weeks?.[0]?.id || '')
  }, [program, selectedWeekId])
  useEffect(() => {
    if (!selectedWeek?.sessions?.some(session => session.id === expandedSessionId)) setExpandedSessionId(selectedWeek?.sessions?.[0]?.id || '')
  }, [selectedWeek, expandedSessionId])

  if (!program || program.status === 'archived') return <main className="tr-program-editor"><p>Programa no encontrado.</p></main>

  const persist = mutator => {
    const next = clone(program)
    mutator(next)
    next.updatedAt = Date.now()
    saveTrainerProgram(next)
  }
  const moveWeek = offset => persist(next => {
    const at = next.weeks.findIndex(week => week.id === selectedWeek.id)
    const to = at + offset
    if (at >= 0 && to >= 0 && to < next.weeks.length) next.weeks.splice(to, 0, ...next.weeks.splice(at, 1))
  })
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
  const updateSession = changed => !orderDraft && persist(next => {
    const week = next.weeks.find(item => item.id === selectedWeek.id)
    const at = week.sessions.findIndex(session => session.id === changed.id)
    if (at >= 0) week.sessions[at] = changed
  })
  const addSession = () => {
    const id = uid()
    persist(next => {
      const week = next.weeks.find(item => item.id === selectedWeek.id)
      const weekday = (week.sessions.length + 1) % 7
      week.sessions.push({ id, weekday, slot: 'AM', name: `Día ${weekday} AM`, exercises: [] })
    })
    setExpandedSessionId(id)
  }
  const duplicateSession = session => {
    const id = uid()
    persist(next => {
      const week = next.weeks.find(item => item.id === selectedWeek.id)
      const at = week.sessions.findIndex(item => item.id === session.id)
      const exercises = clone(session.exercises).map(exercise => ({ ...exercise, id: uid() }))
      week.sessions.splice(at + 1, 0, { ...session, id, exercises })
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
      const members = (overview.members || []).filter(item => !athleteId || item.member.id === athleteId)
      const published = { id: program.id, name: program.published.name, version: program.published.version, weeks: program.published.weeks }
      useUI.getState().openSheet(close => <AssignProgramSheet program={published} members={members} close={close}
        done={() => { void useStore.getState().pullState() }} />)
    } catch (error) {
      useUI.getState().toast(trainerError(error))
    } finally { setAssignBusy(false) }
  }
  const openPublication = async () => {
    if (assignBusy) return
    setAssignBusy(true)
    try {
      const assignments = Object.values(useStore.getState().S.trainerProgramAssignments || {}).filter(item => item.programId === program.id)
      const overview = assignments.length && !sync?.offline ? await getMembers() : {}
      useUI.getState().openSheet(close => <PublishUpdateSheet program={program} members={overview.members || []} assignments={assignments} close={close}
        done={() => { void useStore.getState().pullState() }} />)
    } catch (error) { useUI.getState().toast(trainerError(error)) }
    finally { setAssignBusy(false) }
  }

  const weekIndex = program.weeks.findIndex(week => week.id === selectedWeek?.id)
  const changed = program.published && (program.published.name !== program.name || JSON.stringify(program.published.weeks) !== JSON.stringify(program.weeks))
  const saveState = sync?.offline ? 'Sin conexión · guardado aquí'
    : sync?.lastError || sync?.auth || sync?.held ? 'Guardado aquí · sincronización pendiente'
    : sync?.pending ? 'Guardando…' : 'Guardado'
  const applyOrder = () => {
    if (!orderDraft || orderDraft.weekId !== selectedWeek.id ||
        orderDraft.originalKeys.some((id,index)=>orderedSlots[index]?.id !== id) ||
        orderDraft.originalKeys.length !== orderedSlots.length ||
        orderDraft.slots.some((slot,index)=>slot.label !== templateSlotLabel(orderedSlots[index]))) {
      setOrderDraft(null); useUI.getState().toast('La semana cambió. Vuelve a abrir el orden de sesiones.'); return
    }
    if (!orderDraft.move && orderDraft.originalKeys.every((id,index)=>id === orderDraft.order[index])) { setOrderDraft(null); return }
    persist(next => {
      const week = next.weeks.find(item => item.id === selectedWeek.id)
      week.sessions = orderDraft.move ? templateSlots(week.sessions.map(session=>session.id===orderDraft.move.id
        ? {...session,weekday:orderDraft.move.weekday} : session)) : applyTemplateOrder(week.sessions, orderDraft.order)
    })
    setOrderDraft(null)
  }
  const versionState = !program.published ? 'Borrador' : changed ? 'Cambios sin publicar' : `Publicado · versión ${program.version}`
  return (
    <ProgramWorkspace title={<DraftLabel wrap className="tr-program-name" aria-label="Nombre del programa" value={program.name} maxLength={120}
            onSave={name => persist(next => { next.name = name })} />}
        status={<p className="tr-save-state" role="status">{versionState} · {saveState}</p>} actions={<>
          <button type="button" data-action="toggle-preview" disabled={!!orderDraft} aria-expanded={previewOpen} onClick={() => setPreviewOpen(open => !open)}>Vista del cliente</button>
          <button type="button" data-action="publish-program" className={!program.published ? "primary" : undefined} disabled={assignBusy || !!orderDraft} onClick={openPublication}>{program.published ? 'Publicar cambios' : 'Publicar'}</button>
          <button type="button" data-action="open-assignment" className={program.published && !sync?.offline ? "primary" : undefined} disabled={!program.published || assignBusy || sync?.offline || !!orderDraft} onClick={openAssignment} title={!program.published ? 'Publica una versión antes de asignarla' : ''}>
            {assignBusy ? 'Cargando…' : 'Asignar'}
          </button>
        </>}>
      {!orderDraft && <WeekTabs
        weeks={program.weeks}
        selectedId={selectedWeek?.id}
        onSelect={id => { setSelectedWeekId(id); setExpandedSessionId(program.weeks.find(week => week.id === id)?.sessions?.[0]?.id || '') }}
        onAdd={addWeek}
        onDuplicate={duplicateWeek}
        onDelete={deleteWeek}
        onMove={moveWeek}
        canMoveBack={weekIndex > 0}
        canMoveForward={weekIndex >= 0 && weekIndex < program.weeks.length - 1}
        addDisabled={program.weeks.length >= MAX_PROGRAM_WEEKS}
        duplicateDisabled={program.weeks.length >= MAX_PROGRAM_WEEKS}
        deleteDisabled={program.weeks.length <= 1}
      />}
      <div className="tr-program-workspace">
        <section ref={direct.root} className="tr-session-stack" aria-label="Sesiones de la semana">
          {orderDraft && <>
            <button type="button" onClick={applyOrder}>Aplicar al borrador</button>
            <button type="button" onClick={()=>setOrderDraft(null)}>Cancelar orden</button>
          </>}
          {weekdays.flatMap(day=>{
            const sessions = templateDraft.filter(session=>session.weekday===day)
            if (!sessions.length) return [<div key={'empty:'+day} className="tr-template-empty-day" {...direct.emptyProps(String(day))}>
              <strong>{dayNames[day]}</strong><span>Sin sesiones</span></div>]
            return sessions.map(session=>(
            <SessionCard
              key={session.id}
              session={session}
              expanded={session.id === expandedSessionId}
              catalogue={catalogue}
              onToggle={() => setExpandedSessionId(current => current === session.id ? '' : session.id)}
              onChange={updateSession}
              onDelete={() => deleteSession(session)}
              onDuplicate={selectedWeek.sessions.length < 40 ? () => duplicateSession(session) : undefined}
              {...direct.controls(session.id,session.name)}
              orderLocked={!!orderDraft}
              onCreateReusable={createReusableExercise}
              onOpenExercise={exerciseDetailSheet}
            />
          ))})}
          <button type="button" className="tr-add-session" onClick={addSession} disabled={!!orderDraft || (selectedWeek?.sessions.length || 0) >= 40}>+ Añadir sesión</button>
        </section>
      </div>
      {previewOpen && <div className="tr-preview-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPreviewOpen(false) }}>
        <AthletePreview weekNumber={Math.max(1, program.weeks.findIndex(week => week.id === selectedWeek?.id) + 1)} session={previewSession} onClose={() => setPreviewOpen(false)} />
      </div>}
    </ProgramWorkspace>
  )
}
