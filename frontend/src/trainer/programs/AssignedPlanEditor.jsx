import { useEffect, useState } from 'react'
import { PreviewSession } from '../../components/StartSheets.jsx'
import { allExercises } from '../../lib/exercises.js'
import { fmtDate, uid, weekStartOf } from '../../lib/format.js'
import { assignedSessionsOn } from '../../lib/supervised.js'
import { editAssignedPlan, getAssignedPlan, trainerError } from '../../lib/trainer-api.js'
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

function SessionEditor({ routine, date, plan, catalogue, today, change, onChange, onReset, onCreateReusable, expanded, onToggle, onDelete, maxDate }) {
  const target = change?.target || date
  const rows = change?.exercises || assignedGridRows(routine, catalogue)
  const neighbors = target !== date ? assignedSessionsOn(plan, target).filter(s => s.ids[0] !== routine.id) : []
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
    onChange={next => {
      const fields = {}
      if (next.name !== (change?.name ?? routine.name)) fields.name = next.name
      if (next.exercises !== rows) fields.exercises = next.exercises
      if (next.allowReadinessAdaptation !== (change?.allowReadinessAdaptation ?? routine.origin?.allowReadinessAdaptation === true))
        fields.allowReadinessAdaptation = next.allowReadinessAdaptation
      if (Object.keys(fields).length) onChange(fields)
    }}
    onCreateReusable={onCreateReusable}
    onOpenExercise={exerciseDetailSheet}
    scheduleFields={<>
      <label>Fecha de destino<input type="date" value={target} min={today} max={maxDate}
        onInput={event => onChange({ target: event.currentTarget.value || date })} /></label>
      {target !== date && <>
        {!!neighbors.length && <p className="small">Ese día ya tiene {neighbors.map(s => s.routines[0].name).join(', ')}.</p>}
        <label>Orden en la fecha de destino<select value={change?.position || 'last'} onChange={event => onChange({ position: event.target.value })}>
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
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{routine.name}{completed ? ' · Completada' : ''}</summary>
    {open && <PreviewSession ids={ids} date={date} st={plan} supervised readOnly done={completed} />}
  </details>
}

export default function AssignedPlanEditor({ athlete, back, done, openConstructor, initialDate, initialSession, restartOnOpen }) {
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
        setWeek(firstOfWeek(requested ? initialDate : result.today < start || result.today >= end ? start : result.today, result.plan))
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
    if (openConstructor) return openConstructor(date, routine.id, true)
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
  const addSession = () => {
    const date = dates.find(day => day >= minimumDate) || minimumDate
    const routine = { id: uid() }
    setWeek(firstOfWeek(date, original))
    setExpanded(routine.id)
    setChange(routine, date, { add: true, name: 'Nueva sesión', exercises: [] })
  }
  const renderEditor = (routine, date, completed = false) => <SessionEditor
    routine={routine} date={date} plan={original} catalogue={catalogue}
    expanded={expanded === routine.id} onToggle={() => setExpanded(value => value === routine.id ? '' : routine.id)}
    onCreateReusable={createReusableExercise}
    today={current.today} maxDate={lastDate} change={changes[routine.id]}
    onChange={fields => setChange(routine, date, fields)}
    onReset={() => discardChange(routine.id)}
    onDelete={!completed && expanded === routine.id ? () => {
      if (changes[routine.id]?.add) discardChange(routine.id)
      else setChange(routine, date, { remove: true, target: date })
    } : undefined} />
  const renderDate = date => {
    const sessions = assignedSessionsOn(plan, date)
    return <section key={date} className="card">
      <h3>{fmtDate(date, true)}</h3>
      {!sessions.length && <p className="muted small">Sin sesiones programadas.</p>}
      {sessions.map(({ ids, routines: [routine], done: completed }) => <div key={routine.id}>
        {completed ? <div className="tr-assigned-locked"><strong>{routine.name}</strong><span>🔒 Completada · Bloqueada</span>
          {current.editable && !preview && !changes[routine.id]?.restart && <button type="button" onClick={() => restart(routine, date)}>Reiniciar sesión</button>}
        </div> : (preview || openConstructor || !current.editable) &&
          <SessionReadout key={preview ? 'draft' : 'published'} ids={ids} routine={routine} date={date} completed={completed}
            plan={plan} expanded={!!preview && !!changes[routine.id]} />}
        {completed && changes[routine.id]?.restart && !preview && <p className="muted small">Nueva sesión: el entrenamiento completado se conserva en el historial.</p>}
        {openConstructor && current.editable && !completed && <button type="button" onClick={() => openConstructor(date, routine.id)}>Editar sesión</button>}
        {!openConstructor && current.editable && !preview && changes[routine.id]?.remove &&
          <div className="tr-assigned-locked"><span>{routine.name} · Pendiente de eliminar</span>
            <button type="button" onClick={() => discardChange(routine.id)}>Deshacer</button></div>}
        {!openConstructor && current.editable && !preview && !changes[routine.id]?.remove &&
          (!completed || changes[routine.id]?.restart) && renderEditor(routine, date, completed)}
      </div>)}
    </section>
  }
  const goBack = () => {
    if (!draft.length || window.confirm('¿Descartar el borrador y volver?')) back?.()
  }
  const title = plan?.programmes[plan.programme.id].name || 'Programa asignado'
  const actions = <>
    <button type="button" disabled={busy} onClick={goBack}>Volver</button>
    {openConstructor && current?.editable && <button type="button" className="primary" onClick={() => openConstructor(week)}>Editar programa</button>}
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
        {!openConstructor && current.editable && !preview && <>
          {draft.filter(change => change.add && dates.includes(change.date)).map(change =>
            <article key={change.id} className="tr-assigned-new-session">
              {renderEditor({ id: change.id, name: change.name, ex: [] }, change.date)}
            </article>)}
          <button className="tr-add-session" type="button" onClick={addSession}
            disabled={!lastDate || minimumDate > lastDate || !!original.programme.pausedOn}
            title={original.programme.pausedOn ? 'El programa está pausado' : minimumDate > lastDate ? 'El programa ya terminó' : undefined}>Agregar sesión</button>
          {minimumDate > lastDate && <p className="muted small">El programa terminó. Asigna un programa vigente para agregar sesiones.</p>}
          {original.programme.pausedOn && <p className="muted small">El programa está pausado.</p>}
        </>}
      </section></div>
    </>}
  </div>
  if (openConstructor) return <section className="tr-assign-program">
    <div className="tr-dialog-actions">{actions}</div>
    <h2>Vista del atleta · {athlete.member.name}</h2>
    {plan && <p>{title}</p>}
    {content}
  </section>
  return <ProgramWorkspace title={title} actions={actions}>
    {athlete.member.name && <p className="muted">Programa asignado a {athlete.member.name}</p>}
    {preview && <h2>Vista previa del borrador</h2>}
    {content}
  </ProgramWorkspace>
}
