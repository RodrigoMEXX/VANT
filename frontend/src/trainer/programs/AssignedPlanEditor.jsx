import { t, tn } from '../../lib/i18n.js'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { readScheduleDraft, writeScheduleDraft, discardScheduleDraft } from './schedule-drafts.js'
import { PreviewSession } from '../../components/StartSheets.jsx'
import { allExercises } from '../../lib/exercises.js'
import { fmtDate, uid, weekStartOf } from '../../lib/format.js'
import { assignedSessionsOn } from '../../lib/supervised.js'
import { assignOutcome, editAssignedPlan, getAssignedPlan, trainerError } from '../../lib/trainer-api.js'
import { customExSheet, exerciseDetailSheet } from '../../sheets.jsx'
import { trainerProgrammeRow } from '../library/model.js'
import SessionCard from './SessionCard.jsx'
import ProgramWorkspace from './ProgramWorkspace.jsx'
import WeekTabs from './WeekTabs.jsx'
import { useDirectSessionOrder, useUnsavedScheduleWarning, ScheduleDraftActions } from './SessionOrderList.jsx'
import { assignedGridRows } from './assigned-grid.js'

const shift = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
const firstOfWeek = (date, plan) => {
  const { programme } = plan
  if (programme.startMode === 'exact') {
    const anchor = shift(programme.startedOn, -(programme.startDayOffset || 0))
    const days = Math.floor((Date.parse(date) - Date.parse(anchor)) / 86400000)
    return shift(anchor, Math.floor(days / 7) * 7)
  }
  const weekStart = programme.startMode === 'calendar' ? 1 : weekStartOf(plan)
  return shift(date, -((new Date(date).getUTCDay() - weekStart + 7) % 7))
}
const assignmentWeeks = plan => {
  const { programme, programmes } = plan
  const anchor = firstOfWeek(programme.startedOn, plan)
  const first = firstOfWeek(programme.startsOn || programme.startedOn, plan)
  const firstIndex = Math.round((Date.parse(first) - Date.parse(anchor)) / (7 * 86400000))
  return programmes[programme.id].weeks.slice(firstIndex).map((_, index) => ({
    id: shift(first, index * 7),
    number: firstIndex + index + 1,
  }))
}
// This signature includes completion state as well as the server's concurrency
// hash: a legacy workout can lock a date without changing the plan hash.
function scheduleBaseline(result, week) {
  const {plan,today,token}=result || {}
  if (!plan || !result.editable || result.active || plan.programme.pausedOn || !token ||
      !assignmentWeeks(plan).some(item=>item.id===week)) return null
  return JSON.stringify([token,today,week,Array.from({length:7},(_,i)=>{
    const date=shift(week,i)
    return [date,assignedSessionsOn(plan,date).map(session=>[session.ids[0],session.done])]
  })])
}
const activeError = "The athlete is training. You can review the draft and save when they finish."
const errors = {
  'active-session': activeError,
  'stale-plan': "The plan changed since you opened it. Reload before publishing.",
  'completed-session': "The athlete already completed this session. Their record was preserved.",
  'invalid-plan-date': "Choose a date within the assigned programme.",
  'target-past': "Choose today or a future date.",
  'bad-exercises': "Review the exercises, sets and reps.",
}

function SessionEditor({ routine, date, plan, catalogue, today, change, onChange, onReset, onCreateReusable, expanded, onToggle, onDelete, onDuplicate, maxDate, orderProps }) {
  const target = change?.target || date
  const rows = change?.exercises || assignedGridRows(routine, catalogue, plan.unit)
  const neighbors = assignedSessionsOn(plan, target).filter(s => s.ids[0] !== routine.id)
  return <SessionCard
    session={{
      id: routine.id,
      name: change?.name ?? routine.name,
      exercises: rows,
      allowReadinessAdaptation: change?.allowReadinessAdaptation ?? routine.origin?.allowReadinessAdaptation === true,
    }}
    {...orderProps}
    catalogue={catalogue}
    expanded={expanded}
    onToggle={onToggle}
    onDelete={onDelete}
    onDuplicate={onDuplicate}
    onChange={next => {
      const fields = {}
      if (next.name !== (change?.name ?? routine.name)) fields.name = next.name
      if (next.exercises !== rows) fields.exercises = next.exercises
      if (next.allowReadinessAdaptation !== (change?.allowReadinessAdaptation ?? routine.origin?.allowReadinessAdaptation === true))
        fields.allowReadinessAdaptation = next.allowReadinessAdaptation
      if (Object.keys(fields).length) onChange(fields)
    }}
    onCreateReusable={onCreateReusable}
    focusExerciseOnMount={!!change?.add && !rows.length}
    onOpenExercise={exerciseDetailSheet}
    scheduleFields={<>
      <label>{t("Target date")}<input type="date" value={target} min={today} max={maxDate}
        onInput={event => onChange({ target: event.currentTarget.value || date })} /></label>
      {(target !== date || neighbors.length > 0) && <>
        {!!neighbors.length && <p className="small">{t("That day already has {0}.", neighbors.map(s => s.routines[0].name).join(', '))}</p>}
        <label>{t("Order on target date")}<select value={change?.position || (target === date && !change?.add && !change?.restart ? '' : 'last')}
          onChange={event => onChange({ position: event.target.value || undefined })}>
          {target === date && !change?.add && !change?.restart && <option value="">{t("Keep current order")}</option>}
          <option value="first">{t("Before the other sessions")}</option>
          <option value="last">{t("After the other sessions")}</option>
        </select></label>
      </>}
      {change && <div className="tr-session-tools"><button type="button" onClick={onReset}>{t("Discard changes to this session")}</button></div>}
    </>}
  />
}

function SessionReadout({ ids, routine, date, completed, plan, expanded }) {
  const [open, setOpen] = useState(expanded)
  const snapshot = completed && plan.completedPrescriptions?.[JSON.stringify([date, routine.id])]
  const prescription = snapshot ? { ...plan, routines: [snapshot.routine], unit: snapshot.unit ?? plan.unit } : plan
  return <details className={completed ? 'tr-completed-prescription' : undefined} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><strong>{snapshot?.routine?.name || routine.name}</strong>{completed && t(" · Completed · Locked")}</summary>
    {open && <PreviewSession ids={ids} date={date} st={prescription} supervised readOnly prescriptionOnly done={completed} />}
  </details>
}

export default function AssignedPlanEditor(props) {
  const ownerId=useStore(state=>state.user?.id ?? null)
  return <AssignedPlanEditorInstance key={JSON.stringify([ownerId,props.athlete.member.id])} {...props} ownerId={ownerId} />
}
function AssignedPlanEditorInstance({ athlete, back, done, onAssign, initialDate, initialSession, restartOnOpen, ownerId }) {
  const [clientView, setClientView] = useState(false)
  const [current, setCurrent] = useState(null)
  const [week, setWeek] = useState('')
  const [expanded, setExpanded] = useState(initialSession || '')
  const [changes, setChanges] = useState({})
  const [scheduleDraft, setScheduleDraft] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const submitLock = useRef(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [reload, setReload] = useState(0)
  const id = athlete.member.id
  const discardCached = baseline=>discardScheduleDraft(ownerId,'assigned',id,baseline)
  const catalogue = allExercises({ customEx: current?.plan?.customEx || [] })
  const createReusableExercise = (name, onCreated) => customExSheet(null, exercise => {
    onCreated(trainerProgrammeRow(exercise, uid()))
  }, name)
  useEffect(() => {
    let cancelled = false
    getAssignedPlan(id).then(result => {
      if (cancelled || (useStore.getState().user?.id ?? null)!==ownerId) return
      setCurrent(result)
      if (result.plan) {
        const start = result.plan.programme.startsOn || result.plan.programme.startedOn
        const weeks = assignmentWeeks(result.plan)
        const end = shift(weeks.at(-1)?.id || start, 7)
        const requested = initialDate && initialDate >= firstOfWeek(start, result.plan) && initialDate < end
          && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && Number.isFinite(Date.parse(initialDate))
        let selected = firstOfWeek(requested ? initialDate : result.today < start || result.today >= end ? start : result.today, result.plan)
        const cached=readScheduleDraft(ownerId,'assigned',id)
        let recovered=false
        if(cached){
          if(scheduleBaseline(result,cached.week)===cached.baseline){
            recovered=true
            selected=cached.week
            setScheduleDraft(cached.draft)
            setSaved('Borrador recuperado. Guarda o deshaz los cambios.')
          }else{
            discardCached()
            setSaved(t("The plan changed. Previous moves could not be recovered."))
          }
        }
        setWeek(selected)
        if (!initialSession && result.editable) {
          const next = Array.from({ length: 7 }, (_, i) => shift(selected, i))
            .flatMap(date => assignedSessionsOn(result.plan, date)).find(session => !session.done)
          setExpanded(next?.ids[0] || '')
        }
        if (!recovered && restartOnOpen && requested && reload === 0 && result.editable &&
            assignedSessionsOn(result.plan, initialDate).some(session => session.done && session.ids[0] === initialSession)) {
          setChanges({ [initialSession]: { id: initialSession, date: initialDate, restart: true, target: result.today } })
        }
      } else discardCached()
    }).catch(e => {
      if (!cancelled && (useStore.getState().user?.id ?? null)===ownerId) {
        if ([401,403,404].includes(e?.status)) discardCached()
        setError(trainerError(e))
      }
    })
    return () => { cancelled = true }
  }, [id, ownerId, reload, initialDate, initialSession, restartOnOpen])

  const draft = Object.values(changes)
  const original = current?.plan
  const plan = preview?.plan || original
  const dates = week ? Array.from({ length: 7 }, (_, i) => shift(week, i)) : []
  const dirty = !!draft.length || !!scheduleDraft
  useUnsavedScheduleWarning(!!scheduleDraft,()=>discardCached())
  const affected = preview ? [...new Set(draft.flatMap(change => [change.date, change.target || change.date]))].sort() : []
  const submit = async isPreview => {
    if (submitLock.current) return
    if (draft.some(change => change.add && !change.exercises.length)) {
      setError(t("Add at least one exercise to each new session before reviewing changes."))
      return
    }
    submitLock.current=true
    setBusy(true)
    setSaved('')
    setError('')
    try {
      const result = await editAssignedPlan({ memberId: id, token: current.token, ...(scheduleDraft ? { reorder: {weekStart:week,originalKeys:keys,orderedKeys:order,days:scheduleDraft.days} } : { changes: draft }), preview: isPreview })
      if (isPreview) setPreview(result)
      else {
        setCurrent(result)
        setWeek(scheduleDraft ? week : firstOfWeek(draft[0].target || draft[0].date, result.plan))
        discardCached(scheduleBaseline(current,week))
        setScheduleDraft(null)
        setChanges({})
        setPreview(null)
        setSaved(result.changed ? t("Changes published. The athlete will be notified.") : t("The plan was already up to date."))
        done?.()
      }
    } catch (e) {
      if ([401, 403, 404].includes(e?.status)) {
        discardCached(scheduleBaseline(current,week))
        setCurrent(null)
        setChanges({})
        setScheduleDraft(null)
        setPreview(null)
        setExpanded('')
      } else if (e?.data?.code === 'stale-plan') {
        discardCached(scheduleBaseline(current,week))
        setPreview(null)
      }
      setError(errors[e?.data?.code] ? t(errors[e.data.code]) : trainerError(e))
    } finally { submitLock.current=false; setBusy(false) }
  }
  const setChange = (routine, date, fields) => {
    if (scheduleDraft) return
    setSaved('')
    setChanges(previous => ({ ...previous, [routine.id]: { id: routine.id, date, ...previous[routine.id], ...fields } }))
  }
  const restart = (routine, date) => {
    setExpanded(routine.id)
    setChange(routine, date, { restart: true, target: current.today })
  }
  const discardChange = routineId => {
    setChanges(previous => {
      const next = { ...previous }
      delete next[routineId]
      return next
    })
  }
  const weeks = original ? assignmentWeeks(original) : []
  const lastDate = weeks.length ? shift(weeks.at(-1).id, 6) : ''
  const startsOn = original?.programme.startsOn || original?.programme.startedOn
  const minimumDate = startsOn && current.today < startsOn ? startsOn : current?.today
  const allSlots = original ? dates.flatMap(date => assignedSessionsOn(original, date).map((session,index) => ({
    date, id: session.ids[0], name: session.routines[0].name, done: session.done,
    key: JSON.stringify([date, session.ids[0]]), label: fmtDate(date, true) + ' · ' + t("Session {0}", index + 1),
  }))) : []
  const orderSlots = allSlots.filter(slot => !slot.done && slot.date >= minimumDate)
  const validDates = original ? dates.filter(date=>original.programme.startMode!=='exact' || date>=startsOn) : []
  const baselineDays = Object.fromEntries(validDates.map(date=>[date,allSlots.filter(slot=>slot.date===date).map(slot=>slot.id)]))
  const days = scheduleDraft?.days || baselineDays
  const emptyKeys = validDates.filter(date=>date>=minimumDate && date<=lastDate && !days[date]?.length)
  const canReorder = current?.editable && !current.active && !preview && !clientView && !draft.length &&
    !original?.programme.pausedOn && orderSlots.length >= 1 && (orderSlots.length >= 2 || emptyKeys.length > 0) && allSlots.length <= 40 &&
    new Set(allSlots.map(slot=>slot.id)).size===allSlots.length
  const keys = orderSlots.map(slot=>slot.key)
  const sourceKey = new Map(orderSlots.map(slot=>[slot.id,slot.key]))
  const sourceByKey = new Map(orderSlots.map(slot=>[slot.key,slot.id]))
  const order = validDates.flatMap(date=>days[date].flatMap(id=>sourceKey.has(id)?[sourceKey.get(id)]:[]))
  const sameDays = next=>validDates.every(date=>JSON.stringify(next[date])===JSON.stringify(baselineDays[date]))
  const keepDraft = next=>{
    setScheduleDraft(next)
    const baseline=scheduleBaseline(current,week)
    if(next && baseline) writeScheduleDraft(ownerId,'assigned',id,{baseline,week,draft:next})
    else discardCached()
  }
  const stage = (next,focusKey)=>{
    setSaved('');setError('')
    keepDraft(sameDays(next)?null:{days:next,previous:[...(scheduleDraft?.previous||[]),{days,focusKey}]})
  }
  const undo = ()=>{
    if (!scheduleDraft || busy) return
    const previous=scheduleDraft.previous.at(-1)
    direct.restoreFocus(previous?.focusKey)
    keepDraft(!previous || sameDays(previous.days)?null:{days:previous.days,previous:scheduleDraft.previous.slice(0,-1)})
    setError('')
  }
  const direct = useDirectSessionOrder(order, (orderedKeys,source)=>{
    if (!canReorder || busy) return
    let at=0
    stage(Object.fromEntries(validDates.map(date=>[date,days[date].map(id=>sourceKey.has(id)?sourceByKey.get(orderedKeys[at++]):id)])),source)
  }, !canReorder || busy, {
    emptyKeys,
    onEmptyDrop:(key,target)=>{
      if (!canReorder || busy || !emptyKeys.includes(target)) return
      const id=sourceByKey.get(key)
      if (!id) return
      stage(Object.fromEntries(validDates.map(date=>[date,date===target?[id]:days[date].filter(item=>item!==id)])),key)
    },
  })
  const sessionById = new Map(original ? validDates.flatMap(date=>assignedSessionsOn(original,date).map(session=>[session.ids[0],session])) : [])
  const canAddSessions = current?.editable && !preview && !clientView && !scheduleDraft &&
    !!lastDate && minimumDate <= lastDate && !original.programme.pausedOn
  const canAddOn = date => canAddSessions && date >= minimumDate && date <= lastDate
  const addSession = date => {
    if (busy || !canAddOn(date)) return
    const routine = { id: uid() }
    setWeek(firstOfWeek(date, original))
    setExpanded(routine.id)
    setChange(routine, date, { add: true, name: 'Nueva sesión', exercises: [] })
  }
  const duplicateSession = (routine, date) => {
    if (scheduleDraft) return
    const target = date < minimumDate ? minimumDate : date
    const id = uid()
    const source = changes[routine.id]
    setWeek(firstOfWeek(target, original))
    setExpanded(id)
    setChange({ id }, target, {
      add: true, name: `${source?.name || routine.name} (copia)`.slice(0, 80),
      allowReadinessAdaptation: source?.allowReadinessAdaptation ?? routine.origin?.allowReadinessAdaptation === true,
      exercises: (source?.exercises || assignedGridRows(routine, catalogue, original.unit)).map(row => ({ ...row, id: uid() })),
    })
  }
  const renderEditor = (routine, date, completed = false) => <SessionEditor
    orderProps={{...direct.controls(sourceKey.get(routine.id),routine.name),orderLocked:!!scheduleDraft}}
    routine={routine} date={date} plan={original} catalogue={catalogue}
    expanded={expanded === routine.id} onToggle={() => setExpanded(value => value === routine.id ? '' : routine.id)}
    onCreateReusable={createReusableExercise}
    today={current.today} maxDate={lastDate} change={changes[routine.id]}
    onChange={fields => setChange(routine, date, fields)}
    onReset={() => discardChange(routine.id)}
    onDuplicate={!changes[routine.id]?.add && !original.programme.pausedOn && minimumDate <= lastDate
      ? () => duplicateSession(routine, date) : undefined}
    onDelete={!completed && expanded === routine.id ? () => {
      if (changes[routine.id]?.add) discardChange(routine.id)
      else setChange(routine, date, { remove: true, target: date })
    } : undefined} />
  const renderDate = date => {
    const sessions = scheduleDraft && !preview ? (days[date] || []).map(id=>sessionById.get(id)).filter(Boolean) : assignedSessionsOn(plan,date)
    const newSessions = current.editable && !preview && !clientView
      ? draft.filter(change => change.add && change.date === date) : []
    const addHere = !sessions.length && !newSessions.length && canAddOn(date)
    const label = fmtDate(date, true)
    return <section key={date} className={'card' + (addHere ? ' tr-assigned-empty-day' : '')}
      {...(!sessions.length && !newSessions.length ? direct.emptyProps(date) : {})}>
      <h3>{label}</h3>
      {!sessions.length && !newSessions.length && <>
        <p className="muted small">{t("No sessions scheduled.")}</p>
        {addHere && <button type="button" className="tr-assigned-empty-action"
          aria-label={label + ' · ' + t("Add exercises")} disabled={busy} onClick={() => addSession(date)}>{t("+ Add exercises")}</button>}
      </>}
      {sessions.map(({ ids, routines: [routine], done: completed }) => <div key={routine.id}>
        {(completed || preview || clientView || !current.editable) &&
          <SessionReadout key={preview ? 'draft' : 'published'} ids={ids} routine={routine} date={date} completed={completed}
            plan={plan} expanded={expanded === routine.id || !!preview && !!changes[routine.id]} />}
        {completed && current.editable && !preview && !clientView && !scheduleDraft && !changes[routine.id]?.restart &&
          <button type="button" onClick={() => restart(routine, date)}>{t("Restart session")}</button>}
        {completed && changes[routine.id]?.restart && !preview && <p className="muted small">{t("New session: the completed workout remains in history.")}</p>}
        {current.editable && !preview && !clientView && changes[routine.id]?.remove &&
          <div className="tr-assigned-locked"><span>{routine.name} · {t("Pending removal")}</span>
            <button type="button" onClick={() => discardChange(routine.id)}>{t("Undo")}</button></div>}
        {current.editable && !preview && !clientView && !changes[routine.id]?.remove &&
          (!completed || changes[routine.id]?.restart) && renderEditor(routine, date, completed)}
      </div>)}
      {newSessions.map(change => <div key={change.id} className="tr-assigned-new-session">
        {renderEditor({ id: change.id, name: change.name, ex: [] }, date)}
      </div>)}
    </section>
  }
  const goBack = () => {
    if (!dirty || window.confirm(t("Discard the draft and go back?"))) { discardCached(); back?.() }
  }
  const title = plan?.programmes[plan.programme.id].name || t("Assigned programme")
  const actions = <>
    <button type="button" disabled={busy} onClick={goBack}>{t("Go back")}</button>
    {current?.editable && plan && !preview && !scheduleDraft && <button type="button" aria-pressed={clientView} onClick={() => setClientView(value => !value)}>{t("Client view")}</button>}
    {current && onAssign && !draft.length && !scheduleDraft && assignOutcome(current.levels || athlete.levels) !== 'skipped' &&
      <button type="button" onClick={() => onAssign({ member: current.member || athlete.member, levels: current.levels || athlete.levels })}>
        {t("Assign or create programme")}
      </button>}
    {!preview && !scheduleDraft && dirty && <button type="button" className="primary" disabled={busy} onClick={() => submit(true)}>{t("Review changes")}</button>}
    {preview && <>
      <button type="button" disabled={busy} onClick={() => { setPreview(null); setError('') }}>{t("Back to editing")}</button>
      <button type="button" className="primary" disabled={busy} onClick={() => submit(false)}>{t("Save changes")}</button>
    </>}
  </>
  const content = <div className="tr-assigned-plan">
    {error && <p role="alert">{error}</p>}
    {error && <button type="button" disabled={busy} onClick={() => {
      if (dirty && !window.confirm(t("Discard the draft and reload the plan?"))) return
      discardCached(); setChanges({}); setScheduleDraft(null); setPreview(null); setCurrent(null); setError(''); setReload(n => n + 1)
    }}>{t("Reload plan")}</button>}
    {saved && <p role="status">{saved}</p>}
    {!current && !error && <p role="status">{t("Loading programme…")}</p>}
    {current && !plan && <p className="muted">{t("This athlete has no active programme from you.")}</p>}
    {plan && <>
      {current.active && <p className="muted">{t(activeError)}</p>}
      {draft.length > 0 && <p role="status">{tn("{0} session in draft", "{0} sessions in draft", draft.length)}</p>}
      {!preview && !scheduleDraft && <WeekTabs weeks={weeks} selectedId={week} onSelect={date => { setWeek(date); setExpanded('') }} />}
      <div className="tr-program-workspace"><section ref={direct.root} className="tr-session-stack" aria-label={t("Sessions this week")}>
        {(preview ? affected : dates).map(renderDate)}
        {scheduleDraft && <ScheduleDraftActions busy={busy} onUndo={undo} onSave={()=>submit(false)} />}
        {current.editable && !preview && !clientView && !scheduleDraft && <>
          <button className="tr-add-session" type="button" onClick={() => addSession(dates.find(canAddOn) || minimumDate)}
            disabled={busy || !canAddSessions}
            title={original.programme.pausedOn ? t("The programme is paused") : minimumDate > lastDate ? t("The programme has ended") : undefined}>{t("Add session")}</button>
          {minimumDate > lastDate && <p className="muted small">{t("The programme ended. Assign an active programme to add sessions.")}</p>}
          {original.programme.pausedOn && <p className="muted small">{t("The programme is paused.")}</p>}
        </>}
      </section></div>
    </>}
  </div>
  return <ProgramWorkspace title={title} actions={actions}>
    {current && (current.member?.name || athlete.member.name) && <p className="muted">{t("Programme assigned to {0}", current?.member?.name || athlete.member.name)}</p>}
    {preview && <h2>{t("Draft preview")}</h2>}
    {content}
  </ProgramWorkspace>
}
