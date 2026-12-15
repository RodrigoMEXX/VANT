import { useEffect, useState } from 'react'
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
const activeError = 'El atleta está entrenando. Puedes revisar el borrador y guardar cuando termine.'
const errors = {
  'active-session': activeError,
  'stale-plan': 'El plan cambió desde que lo abriste. Recarga el plan antes de publicar.',
  'completed-session': 'El atleta ya completó esta sesión. Se conservó su registro.',
  'invalid-plan-date': 'Elige una fecha dentro del programa asignado.',
  'target-past': 'Elige hoy o una fecha futura.',
  'bad-exercises': 'Revisa los ejercicios, las series y las repeticiones.',
}

function SessionEditor({ routine, date, plan, catalogue, today, change, onChange, onReset, onCreateReusable, expanded, onToggle, onDelete, onDuplicate, maxDate }) {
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
      <label>Fecha de destino<input type="date" value={target} min={today} max={maxDate}
        onInput={event => onChange({ target: event.currentTarget.value || date })} /></label>
      {(target !== date || neighbors.length > 0) && <>
        {!!neighbors.length && <p className="small">Ese día ya tiene {neighbors.map(s => s.routines[0].name).join(', ')}.</p>}
        <label>Orden en la fecha de destino<select value={change?.position || (target === date && !change?.add && !change?.restart ? '' : 'last')}
          onChange={event => onChange({ position: event.target.value || undefined })}>
          {target === date && !change?.add && !change?.restart && <option value="">Mantener orden actual</option>}
          <option value="first">Antes de las demás sesiones</option>
          <option value="last">Después de las demás sesiones</option>
        </select></label>
      </>}
      {change && <div className="tr-session-tools"><button type="button" onClick={onReset}>Descartar cambios de esta sesión</button></div>}
    </>}
  />
}

function SessionReadout({ ids, routine, date, completed, plan, expanded }) {
  const [open, setOpen] = useState(expanded)
  const snapshot = completed && plan.completedPrescriptions?.[JSON.stringify([date, routine.id])]
  const prescription = snapshot ? { ...plan, routines: [snapshot.routine], unit: snapshot.unit ?? plan.unit } : plan
  return <details className={completed ? 'tr-completed-prescription' : undefined} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><strong>{snapshot?.routine?.name || routine.name}</strong>{completed && ' · Completada · Bloqueada'}</summary>
    {open && <PreviewSession ids={ids} date={date} st={prescription} supervised readOnly prescriptionOnly done={completed} />}
  </details>
}

export default function AssignedPlanEditor({ athlete, back, done, onAssign, initialDate, initialSession, restartOnOpen }) {
  const [clientView, setClientView] = useState(false)
  const [current, setCurrent] = useState(null)
  const [week, setWeek] = useState('')
  const [expanded, setExpanded] = useState(initialSession || '')
  const [changes, setChanges] = useState({})
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [reload, setReload] = useState(0)
  const id = athlete.member.id
  const catalogue = allExercises({ customEx: current?.plan?.customEx || [] })
  const createReusableExercise = (name, onCreated) => customExSheet(null, exercise => {
    onCreated(trainerProgrammeRow(exercise, uid()))
  }, name)
  useEffect(() => {
    let cancelled = false
    getAssignedPlan(id).then(result => {
      if (cancelled) return
      setCurrent(result)
      if (result.plan) {
        const start = result.plan.programme.startsOn || result.plan.programme.startedOn
        const weeks = assignmentWeeks(result.plan)
        const end = shift(weeks.at(-1)?.id || start, 7)
        const requested = initialDate && initialDate >= firstOfWeek(start, result.plan) && initialDate < end
          && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && Number.isFinite(Date.parse(initialDate))
        const selected = firstOfWeek(requested ? initialDate : result.today < start || result.today >= end ? start : result.today, result.plan)
        setWeek(selected)
        if (!initialSession && result.editable) {
          const next = Array.from({ length: 7 }, (_, i) => shift(selected, i))
            .flatMap(date => assignedSessionsOn(result.plan, date)).find(session => !session.done)
          setExpanded(next?.ids[0] || '')
        }
        if (restartOnOpen && requested && reload === 0 && result.editable &&
            assignedSessionsOn(result.plan, initialDate).some(session => session.done && session.ids[0] === initialSession)) {
          setChanges({ [initialSession]: { id: initialSession, date: initialDate, restart: true, target: result.today } })
        }
      }
    }).catch(e => { if (!cancelled) setError(trainerError(e)) })
    return () => { cancelled = true }
  }, [id, reload, initialDate, initialSession, restartOnOpen])

  const draft = Object.values(changes)
  const original = current?.plan
  const plan = preview?.plan || original
  const dates = week ? Array.from({ length: 7 }, (_, i) => shift(week, i)) : []
  const affected = preview ? [...new Set(draft.flatMap(change => [change.date, change.target || change.date]))].sort() : []
  const submit = async isPreview => {
    if (draft.some(change => change.add && !change.exercises.length)) {
      setError('Agrega al menos un ejercicio a cada sesión nueva antes de revisar los cambios.')
      return
    }
    setBusy(true)
    setSaved('')
    setError('')
    try {
      const result = await editAssignedPlan({ memberId: id, token: current.token, changes: draft, preview: isPreview })
      if (isPreview) setPreview(result)
      else {
        setCurrent(result)
        setWeek(firstOfWeek(draft[0].target || draft[0].date, result.plan))
        setChanges({})
        setPreview(null)
        setSaved(result.changed ? 'Cambios publicados. El atleta recibirá un aviso.' : 'El plan ya estaba al día.')
        done?.()
      }
    } catch (e) {
      setError(errors[e?.data?.code] || trainerError(e))
    } finally { setBusy(false) }
  }
  const setChange = (routine, date, fields) => {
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
  const canAddSessions = current?.editable && !preview && !clientView &&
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
    const sessions = assignedSessionsOn(plan, date)
    const newSessions = current.editable && !preview && !clientView
      ? draft.filter(change => change.add && change.date === date) : []
    const addHere = !sessions.length && !newSessions.length && canAddOn(date)
    const label = fmtDate(date, true)
    return <section key={date} className={'card' + (addHere ? ' tr-assigned-empty-day' : '')}>
      <h3>{label}</h3>
      {!sessions.length && !newSessions.length && <>
        <p className="muted small">Sin sesiones programadas.</p>
        {addHere && <button type="button" className="tr-assigned-empty-action"
          aria-label={`${label} · Agregar ejercicios`} disabled={busy} onClick={() => addSession(date)}>+ Agregar ejercicios</button>}
      </>}
      {sessions.map(({ ids, routines: [routine], done: completed }) => <div key={routine.id}>
        {(completed || preview || clientView || !current.editable) &&
          <SessionReadout key={preview ? 'draft' : 'published'} ids={ids} routine={routine} date={date} completed={completed}
            plan={plan} expanded={expanded === routine.id || !!preview && !!changes[routine.id]} />}
        {completed && current.editable && !preview && !clientView && !changes[routine.id]?.restart &&
          <button type="button" onClick={() => restart(routine, date)}>Reiniciar sesión</button>}
        {completed && changes[routine.id]?.restart && !preview && <p className="muted small">Nueva sesión: el entrenamiento completado se conserva en el historial.</p>}
        {current.editable && !preview && !clientView && changes[routine.id]?.remove &&
          <div className="tr-assigned-locked"><span>{routine.name} · Pendiente de eliminar</span>
            <button type="button" onClick={() => discardChange(routine.id)}>Deshacer</button></div>}
        {current.editable && !preview && !clientView && !changes[routine.id]?.remove &&
          (!completed || changes[routine.id]?.restart) && renderEditor(routine, date, completed)}
      </div>)}
      {newSessions.map(change => <div key={change.id} className="tr-assigned-new-session">
        {renderEditor({ id: change.id, name: change.name, ex: [] }, date)}
      </div>)}
    </section>
  }
  const goBack = () => {
    if (!draft.length || window.confirm('¿Descartar el borrador y volver?')) back?.()
  }
  const title = plan?.programmes[plan.programme.id].name || 'Programa asignado'
  const actions = <>
    <button type="button" disabled={busy} onClick={goBack}>Volver</button>
    {current?.editable && plan && !preview && <button type="button" aria-pressed={clientView} onClick={() => setClientView(value => !value)}>Vista del cliente</button>}
    {current && onAssign && !draft.length && assignOutcome(current.levels || athlete.levels) !== 'skipped' &&
      <button type="button" onClick={() => onAssign({ member: current.member || athlete.member, levels: current.levels || athlete.levels })}>
        Asignar o crear programa
      </button>}
    {!preview && draft.length > 0 && <button type="button" className="primary" disabled={busy} onClick={() => submit(true)}>Revisar cambios</button>}
    {preview && <>
      <button type="button" disabled={busy} onClick={() => { setPreview(null); setError('') }}>Volver a editar</button>
      <button type="button" className="primary" disabled={busy} onClick={() => submit(false)}>Guardar cambios</button>
    </>}
  </>
  const content = <div className="tr-assigned-plan">
    {error && <p role="alert">{error}</p>}
    {error && <button type="button" disabled={busy} onClick={() => {
      if (draft.length && !window.confirm('¿Descartar el borrador y recargar el plan?')) return
      setChanges({}); setPreview(null); setCurrent(null); setError(''); setReload(n => n + 1)
    }}>Recargar plan</button>}
    {saved && <p role="status">{saved}</p>}
    {!current && !error && <p role="status">Cargando programa…</p>}
    {current && !plan && <p className="muted">No hay un programa tuyo activo para este atleta.</p>}
    {plan && <>
      {current.active && <p className="muted">{activeError}</p>}
      {draft.length > 0 && <p role="status">{draft.length} {draft.length === 1 ? 'sesión en el borrador' : 'sesiones en el borrador'}</p>}
      {!preview && <WeekTabs weeks={weeks} selectedId={week} onSelect={date => { setWeek(date); setExpanded('') }} />}
      <div className="tr-program-workspace"><section className="tr-session-stack" aria-label="Sesiones de la semana">
        {(preview ? affected : dates).map(renderDate)}
        {current.editable && !preview && !clientView && <>
          <button className="tr-add-session" type="button" onClick={() => addSession(dates.find(canAddOn) || minimumDate)}
            disabled={busy || !canAddSessions}
            title={original.programme.pausedOn ? 'El programa está pausado' : minimumDate > lastDate ? 'El programa ya terminó' : undefined}>Agregar sesión</button>
          {minimumDate > lastDate && <p className="muted small">El programa terminó. Asigna un programa vigente para agregar sesiones.</p>}
          {original.programme.pausedOn && <p className="muted small">El programa está pausado.</p>}
        </>}
      </section></div>
    </>}
  </div>
  return <ProgramWorkspace title={title} actions={actions}>
    {(current?.member?.name || athlete.member.name) && <p className="muted">Programa asignado a {current?.member?.name || athlete.member.name}</p>}
    {preview && <h2>Vista previa del borrador</h2>}
    {content}
  </ProgramWorkspace>
}
