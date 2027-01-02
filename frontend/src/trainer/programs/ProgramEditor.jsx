import { t, useLang } from '../../lib/i18n.js'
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
import { readScheduleDraft, writeScheduleDraft, discardScheduleDraft } from './schedule-drafts.js'
import WeekTabs from './WeekTabs.jsx'
import { useDirectSessionOrder, useUnsavedScheduleWarning, ScheduleDraftActions, applyTemplateOrder, templateSlotLabel, templateSlots } from './SessionOrderList.jsx'
import SessionCard from './SessionCard.jsx'
import AssignProgramSheet from './AssignProgramSheet.jsx'
import PublishUpdateSheet from './PublishUpdateSheet.jsx'
import AthletePreview from './AthletePreview.jsx'
import ProgramWorkspace from './ProgramWorkspace.jsx'
import DraftLabel from './DraftLabel.jsx'

const clone = value => JSON.parse(JSON.stringify(value))

// Store only destination-slot metadata, not exercise details. Rehydrate from
// the authenticated program currently in the store after returning to the route.
const slotSnapshot = sessions => sessions.map(({id,weekday,slot,slotLabel})=>({id,weekday,slot,slotLabel}))
const templateBaseline = (program,week)=>JSON.stringify([program.updatedAt,program.version,week.id,slotSnapshot(templateSlots(week.sessions))])
function recoverTemplate(program,cached){
  const week=program?.weeks?.find(item=>item.id===cached?.draft?.weekId)
  if(!week || program.status==='archived' || templateBaseline(program,week)!==cached?.baseline) return null
  const byId=new Map(week.sessions.map(session=>[session.id,session]))
  const restore=sessions=>sessions.map(({id,weekday,slot,slotLabel})=>{
    const row={...byId.get(id),weekday,slot}
    if(slotLabel===undefined)delete row.slotLabel
    else row.slotLabel=slotLabel
    return row
  })
  return {...cached.draft,sessions:restore(cached.draft.sessions),
    previous:cached.draft.previous.map(item=>({...item,sessions:restore(item.sessions)}))}
}

export default function ProgramEditor(props) {
  const ownerId=useStore(state=>state.user?.id ?? null)
  return <ProgramEditorInstance key={JSON.stringify([ownerId,props.programId])} {...props} ownerId={ownerId} />
}
function ProgramEditorInstance({ programId, athleteId, ownerId }) {
  useLang()
  const program = useStore(state => state.S.trainerPrograms?.[programId] || null)
  const customEx = useStore(state => state.S.customEx)
  const exMerged = useStore(state => state.S.exMerged)
  const sync = useStore(state => state.sync)
  const catalogue = useMemo(() => allExercises({ customEx, exMerged }), [customEx, exMerged])
  const [recovered] = useState(()=>recoverTemplate(program,readScheduleDraft(ownerId,'template',programId)))
  const discardCached=()=>discardScheduleDraft(ownerId,'template',programId)
  const [selectedWeekId, setSelectedWeekId] = useState(recovered?.weekId || program?.weeks?.[0]?.id || '')
  const selectedWeek = program?.weeks?.find(week => week.id === selectedWeekId) || program?.weeks?.[0]
  const [expandedSessionId, setExpandedSessionId] = useState(selectedWeek?.sessions?.[0]?.id || '')
  const previewSession = selectedWeek?.sessions?.find(session => session.id === expandedSessionId) || selectedWeek?.sessions?.[0] || null
  const [previewOpen, setPreviewOpen] = useState(false)
  const [assignBusy, setAssignBusy] = useState(false)
  const [orderDraft, setOrderDraft] = useState(recovered)
  const [orderSaveFailed, setOrderSaveFailed] = useState(false)
  const orderedSlots = templateSlots(selectedWeek?.sessions || [])
  const keys = orderedSlots.map(session=>session.id)
  const weekdays = [1,2,3,4,5,6,0]
  const dayNames = [t('Sunday'),t('Monday'),t('Tuesday'),t('Wednesday'),t('Thursday'),t('Friday'),t('Saturday')]
  const templateDraft = orderDraft?.sessions || orderedSlots
  const emptyKeys = weekdays.filter(day=>!templateDraft.some(session=>session.weekday===day)).map(String)
  const sameSlots = next=>JSON.stringify(next.map(s=>[s.id,s.weekday,s.slot,s.slotLabel]))===JSON.stringify(orderedSlots.map(s=>[s.id,s.weekday,s.slot,s.slotLabel]))
  const keepDraft = next=>{
    setOrderDraft(next)
    if(next && program && selectedWeek){
      const draft={...next,sessions:slotSnapshot(next.sessions),
        previous:next.previous.map(item=>({...item,sessions:slotSnapshot(item.sessions)}))}
      writeScheduleDraft(ownerId,'template',programId,{baseline:templateBaseline(program,selectedWeek),draft})
    }else discardCached()
  }
  const stage = (next,focusKey)=>{
    if (!orderDraft || sameSlots(next)) setOrderSaveFailed(false)
    keepDraft(sameSlots(next)?null:{weekId:selectedWeek.id,originalKeys:keys,
      slots:orderedSlots.map(session=>({key:session.id,label:templateSlotLabel(session)})),sessions:next,
      previous:[...(orderDraft?.previous||[]),{sessions:templateDraft,focusKey}]})
  }
  const undo = ()=>{
    if (!orderDraft) return
    const previous=orderDraft.previous.at(-1)
    direct.restoreFocus(previous?.focusKey)
    if (!previous || sameSlots(previous.sessions)) setOrderSaveFailed(false)
    keepDraft(!previous || sameSlots(previous.sessions)?null:{...orderDraft,sessions:previous.sessions,previous:orderDraft.previous.slice(0,-1)})
  }
  const direct = useDirectSessionOrder(templateDraft.map(session=>session.id), (order,source)=>stage(applyTemplateOrder(templateDraft,order),source),
    assignBusy || previewOpen, {
      emptyKeys,
      onEmptyDrop:(id,target)=>{
        if (!keys.includes(id) || !emptyKeys.includes(target)) return
        stage(templateSlots(templateDraft.map(session=>session.id===id?{...session,weekday:Number(target)}:session)),id)
      },
  })
  useUnsavedScheduleWarning(!!orderDraft,discardCached)
  useEffect(()=>{
    if(!recovered && readScheduleDraft(ownerId,'template',programId)) discardCached()
  },[ownerId,programId])
  useEffect(() => {
    if (!program?.weeks?.some(week => week.id === selectedWeekId)) setSelectedWeekId(program?.weeks?.[0]?.id || '')
  }, [program, selectedWeekId])
  useEffect(() => {
    if (!selectedWeek?.sessions?.some(session => session.id === expandedSessionId)) setExpandedSessionId(selectedWeek?.sessions?.[0]?.id || '')
  }, [selectedWeek, expandedSessionId])

  if (!program || program.status === 'archived') return <main className="tr-program-editor"><p>{t('Programme not found.')}</p></main>

  const persist = (mutator, options) => {
    const next = clone(program)
    mutator(next)
    next.updatedAt = Date.now()
    return saveTrainerProgram(next, options)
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
    if (!window.confirm(t('Delete Week {0} and all its sessions?', at + 1))) return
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
    if (!selectedWeek || !window.confirm(t('Delete session “{0}” and its exercises?', session.name))) return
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
  const saveState = orderDraft ? (orderSaveFailed ? t('Changes could not be saved · try again') : t('Unsaved changes'))
    : sync?.offline ? t('Offline · saved here')
    : sync?.lastError || sync?.auth || sync?.held ? t('Saved here · sync pending')
    : sync?.pending ? t('Saving…') : t('Saved')
  const applyOrder = () => {
    if (!orderDraft || orderDraft.weekId !== selectedWeek.id ||
        orderDraft.originalKeys.some((id,index)=>orderedSlots[index]?.id !== id) ||
        orderDraft.originalKeys.length !== orderedSlots.length ||
        orderDraft.slots.some((slot,index)=>slot.label !== templateSlotLabel(orderedSlots[index]))) {
      useUI.getState().toast(t('The week changed. Undo the draft or reopen it.')); return
    }
    let saved
    const failed = () => {
      setOrderSaveFailed(true)
      useUI.getState().toast(t('Changes could not be saved. Your draft is kept.'));
    }
    try { saved=persist(next => {
      const week=next.weeks.find(item=>item.id===selectedWeek.id)
      const byId=new Map(week.sessions.map(session=>[session.id,session]))
      week.sessions=orderDraft.sessions.map(({id,weekday,slot,slotLabel})=>{
        const row={...byId.get(id),weekday,slot}
        if (slotLabel===undefined) delete row.slotLabel
        else row.slotLabel=slotLabel
        return row
      })
    }, { requirePrimary: true }) } catch { failed(); return }
    if (!saved) { failed(); return }
    setOrderSaveFailed(false)
    keepDraft(null)
  }
  const versionState = !program.published ? t('Draft') : changed ? t('Unpublished changes') : t('Published · version {0}', program.version)
  return (
    <ProgramWorkspace title={<DraftLabel wrap className="tr-program-name" aria-label={t('Programme name')} value={program.name} maxLength={120}
            onSave={name => persist(next => { next.name = name })} />}
        status={<p className="tr-save-state" role="status">{versionState} · {saveState}</p>} actions={<>
          <button type="button" data-action="toggle-preview" disabled={!!orderDraft} aria-expanded={previewOpen} onClick={() => setPreviewOpen(open => !open)}>{t('Client view')}</button>
          <button type="button" data-action="publish-program" className={!program.published ? "primary" : undefined} disabled={assignBusy || !!orderDraft} onClick={openPublication}>{program.published ? t('Publish changes') : t('Publish')}</button>
          <button type="button" data-action="open-assignment" className={program.published && !sync?.offline ? "primary" : undefined} disabled={!program.published || assignBusy || sync?.offline || !!orderDraft} onClick={openAssignment} title={!program.published ? t('Publish a version before assigning it') : ''}>
            {assignBusy ? t('Loading…') : t('Assign')}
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
        <section ref={direct.root} className="tr-session-stack" aria-label={t('Sessions this week')}>
          {weekdays.flatMap(day=>{
            const sessions = templateDraft.filter(session=>session.weekday===day)
            if (!sessions.length) return [<div key={'empty:'+day} className="tr-template-empty-day" {...direct.emptyProps(String(day))}>
              <strong>{dayNames[day]}</strong><span>{t('No sessions')}</span></div>]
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
          {orderDraft && <ScheduleDraftActions onUndo={undo} onSave={applyOrder} />}
          <button type="button" className="tr-add-session" onClick={addSession} disabled={!!orderDraft || (selectedWeek?.sessions.length || 0) >= 40}>{t('+ Add session')}</button>
        </section>
      </div>
      {previewOpen && <div className="tr-preview-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPreviewOpen(false) }}>
        <AthletePreview weekNumber={Math.max(1, program.weeks.findIndex(week => week.id === selectedWeek?.id) + 1)} session={previewSession} onClose={() => setPreviewOpen(false)} />
      </div>}
    </ProgramWorkspace>
  )
}
