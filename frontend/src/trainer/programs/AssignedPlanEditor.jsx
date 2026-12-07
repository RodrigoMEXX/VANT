import { useEffect, useState } from 'react'
import { PreviewSession } from '../../components/StartSheets.jsx'
import { CATALOGUE, searchExercises } from '../../lib/exercises.js'
import { fmtDate, weekStartOf } from '../../lib/format.js'
import { assignedSessionsOn } from '../../lib/supervised.js'
import { editAssignedPlan, exName, getAssignedPlan, trainerError } from '../../lib/trainer-api.js'

const shift = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
const firstOfWeek = (date, plan) => shift(date, -((new Date(date).getUTCDay() - weekStartOf(plan) + 7) % 7))
const activeError = 'El atleta está entrenando. Puedes revisar el borrador y guardar cuando termine.'
const errors = {
  'active-session': activeError,
  'stale-plan': 'El plan cambió desde que lo abriste. Recarga el plan antes de publicar.',
  'completed-session': 'El atleta ya completó esta sesión. Se conservó su registro.',
  'invalid-plan-date': 'Elige una fecha dentro del programa asignado.',
  'target-past': 'Elige hoy o una fecha futura.',
  'bad-exercises': 'Revisa los ejercicios, las series y las repeticiones.',
}

function ExercisePicker({ onPick, label }) {
  const [query, setQuery] = useState('')
  const matches = query.trim() ? searchExercises(CATALOGUE, query.trim()).slice(0, 6) : []
  return <div>
    <label>{label}<input type="search" value={query} onInput={e => setQuery(e.currentTarget.value)} /></label>
    {matches.length > 0 && <div className="tr-dialog-actions">{matches.map(ex =>
      <button key={ex.id} type="button" onClick={() => { onPick(ex.id); setQuery('') }}>{exName(ex.id)}</button>)}</div>}
    {!!query.trim() && !matches.length && <p className="muted small">No se encontraron ejercicios.</p>}
  </div>
}

function SessionEditor({ routine, date, done, plan, today, change, onChange, onReset }) {
  if (done) return <p className="muted small">Sesión completada. Su registro está protegido.</p>
  const target = change?.target || date
  const rows = change?.exercises || routine.ex.map((ex, index) => ({ id: ex.id, index }))
  const updateRow = (index, fields) => onChange({ exercises: rows.map((row, i) => i === index ? { ...row, ...fields } : row) })
  const neighbors = target !== date ? assignedSessionsOn(plan, target).filter(s => s.ids[0] !== routine.id) : []
  return <details>
    <summary>{change ? 'Editar borrador de la sesión' : 'Editar sesión'}</summary>
    <div className="tr-assigned-fields">
      <label>Nombre de la sesión<input value={change?.name ?? routine.name} maxLength={80}
        onInput={event => onChange({ name: event.currentTarget.value })} /></label>
      <label>Fecha de destino<input type="date" value={target} min={today}
        onInput={event => onChange({ target: event.currentTarget.value || date })} /></label>
      {target !== date && <>
        {!!neighbors.length && <p>Ese día ya tiene {neighbors.map(s => s.routines[0].name).join(', ')}.</p>}
        <label>Orden en la fecha de destino<select value={change?.position || 'last'} onChange={e => onChange({ position: e.target.value })}>
          <option value="first">Antes de las demás sesiones</option>
          <option value="last">Después de las demás sesiones</option>
        </select></label>
      </>}
      {rows.map((row, index) => {
        const ex = routine.ex[index]
        const simple = !ex?.prescribedSets?.length && (!ex?.mode || ex.mode === 'reps')
        const name = exName(row.id, plan.customEx)
        return <details key={index}>
          <summary>{name}</summary>
          <ExercisePicker label={`Sustituir ${name}`} onPick={id => updateRow(index, { id })} />
          {simple && <div className="tr-assigned-fields">
            {[['sets', 'Series', 30, 3], ['reps', 'Repeticiones', 1000, 10]].map(([key, title, max, fallback]) =>
              <label key={key}>{title}<input type="number" min="1" max={max} value={row[key] ?? ex?.[key] ?? fallback}
                onInput={e => updateRow(index, { [key]: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value) })} /></label>)}
          </div>}
          {!ex && <button type="button" onClick={() => onChange({ exercises: rows.filter((_, i) => i !== index) })}>Quitar del borrador</button>}
        </details>
      })}
      {rows.length < 100 && <ExercisePicker label="Añadir ejercicio" onPick={id => onChange({ exercises: [...rows, { id }] })} />}
      {change && <button type="button" onClick={onReset}>Descartar cambios de esta sesión</button>}
    </div>
  </details>
}

function SessionReadout({ ids, routine, date, completed, plan, expanded }) {
  const [open, setOpen] = useState(expanded)
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{routine.name}{completed ? ' · Completada' : ''}</summary>
    {open && <PreviewSession ids={ids} date={date} st={plan} supervised readOnly done={completed} />}
  </details>
}

export default function AssignedPlanEditor({ athlete, back, done }) {
  const [current, setCurrent] = useState(null)
  const [week, setWeek] = useState('')
  const [changes, setChanges] = useState({})
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [reload, setReload] = useState(0)
  const id = athlete.member.id
  useEffect(() => {
    let cancelled = false
    getAssignedPlan(id).then(result => {
      if (cancelled) return
      setCurrent(result)
      if (result.plan) {
        const start = result.plan.programme.startsOn || result.plan.programme.startedOn
        const end = shift(result.plan.programme.startedOn, result.plan.programmes[result.plan.programme.id].weeks.length * 7)
        setWeek(firstOfWeek(result.today < start || result.today >= end ? start : result.today, result.plan))
      }
    }).catch(e => { if (!cancelled) setError(trainerError(e)) })
    return () => { cancelled = true }
  }, [id, reload])

  const draft = Object.values(changes)
  const original = current?.plan
  const plan = preview?.plan || original
  const dates = week ? Array.from({ length: 7 }, (_, i) => shift(week, i)) : []
  const affected = preview ? [...new Set(draft.flatMap(change => [change.date, change.target || change.date]))].sort() : []
  const submit = async isPreview => {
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
  const renderDate = date => {
    const sessions = assignedSessionsOn(plan, date)
    return <section key={date} className="card">
      <h3>{fmtDate(date, true)}</h3>
      {!sessions.length && <p className="muted small">Sin sesiones programadas.</p>}
      {sessions.map(({ ids, routines: [routine], done: completed }) => <div key={routine.id}>
        <SessionReadout key={preview ? 'draft' : 'published'} ids={ids} routine={routine} date={date} completed={completed}
          plan={plan} expanded={!!preview && !!changes[routine.id]} />
        {current.editable && !preview && <SessionEditor routine={routine} date={date} done={completed} plan={original}
          today={current.today} change={changes[routine.id]} onChange={fields => setChange(routine, date, fields)}
          onReset={() => setChanges(previous => {
            const next = { ...previous }
            delete next[routine.id]
            return next
          })} />}
      </div>)}
    </section>
  }
  return <section className="tr-assign-program tr-assigned-plan">
    <div className="tr-dialog-actions"><button type="button" disabled={busy} onClick={() => {
      if (!draft.length || window.confirm('¿Descartar el borrador y volver?')) back()
    }}>Volver</button></div>
    <h2>{preview ? 'Vista previa del borrador' : 'Vista del atleta'} · {athlete.member.name}</h2>
    {error && <p role="alert">{error}</p>}
    {error && <button type="button" disabled={busy} onClick={() => {
      if (draft.length && !window.confirm('¿Descartar el borrador y recargar el plan?')) return
      setChanges({}); setPreview(null); setCurrent(null); setError(''); setReload(n => n + 1)
    }}>Recargar plan</button>}
    {saved && <p role="status">{saved}</p>}
    {!current && !error && <p role="status">Cargando programa…</p>}
    {current && !plan && <p className="muted">No hay un programa tuyo activo para este atleta.</p>}
    {plan && <>
      <p>{plan.programmes[plan.programme.id].name}</p>
      {current.active && <p className="muted">{activeError}</p>}
      <div className="tr-dialog-actions">
        {!preview && <>
          <button type="button" onClick={() => setWeek(shift(week, -7))}>Semana anterior</button>
          <button type="button" onClick={() => setWeek(shift(week, 7))}>Semana siguiente</button>
        </>}
        {draft.length > 0 && <p>{draft.length} {draft.length === 1 ? 'sesión en el borrador' : 'sesiones en el borrador'}</p>}
        {!preview && draft.length > 0 && <button type="button" className="primary" disabled={busy} onClick={() => submit(true)}>Revisar cambios</button>}
        {preview && <>
          <button type="button" disabled={busy} onClick={() => { setPreview(null); setError('') }}>Volver a editar</button>
          <button type="button" className="primary" disabled={busy} onClick={() => submit(false)}>Guardar cambios</button>
        </>}
      </div>
      {(preview ? affected : dates).map(renderDate)}
    </>}
  </section>
}
