import { useState } from 'react'
import { todayISO } from '../../lib/format.js'
import { assignOutcome, assignProgram, trainerError } from '../../lib/trainer-api.js'
import { syncPublishedProgram } from './store.js'

const preflightText = outcome => ({
  applied: 'Se aplicará directamente',
  suggested: 'Se enviará como sugerencia',
  skipped: 'Sin permiso para planes',
}[outcome])
const skippedReason = reason => ({
  'not-synced': 'El perfil del cliente todavía no terminó de sincronizarse',
  'not-shared': 'El cliente ya no comparte sus planes contigo',
  level: 'El cliente no permitió asignar planes',
  'rate-limited': 'Se alcanzó el límite temporal de asignaciones',
}[reason] || reason || '')
const resultText = result => ({
  applied: 'Aplicado directamente',
  suggested: 'Sugerencia enviada',
  skipped: `No asignado${result.reason ? ` · ${skippedReason(result.reason)}` : ''}`,
}[result.outcome])

export default function AssignProgramSheet({ program, members = [], close = () => {}, done }) {
  const [selected, setSelected] = useState(() => new Set())
  const [memberSearch, setMemberSearch] = useState('')
  const [chooseStart, setChooseStart] = useState(false)
  const [startDate, setStartDate] = useState(todayISO())
  const [initialWeek, setInitialWeek] = useState(1)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  const toggle = id => setSelected(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const submit = async (chosenDate = startDate, startMode) => {
    setBusy(true); setError('')
    try {
      await syncPublishedProgram()
      const response = await assignProgram({
        memberIds: members.map(member => member.member.id).filter(id => selected.has(id)),
        programId: program.id,
        version: program.version,
        startDate: chosenDate,
        initialWeek,
        ...(startMode ? { startMode } : {}),
        ...(message.trim() ? { message: message.trim() } : {}),
      })
      setResult(response)
      done?.(response)
    } catch (cause) {
      setError(trainerError(cause))
    } finally { setBusy(false) }
  }

  const startDay = new Date(`${startDate}T12:00:00Z`)
  const offset = (startDay.getUTCDay() + 6) % 7
  const monday = new Date(startDay)
  monday.setUTCDate(monday.getUTCDate() - offset)
  const alignedDate = Number.isFinite(+monday) ? monday.toISOString().slice(0, 10) : ''
  const beginAssignment = () => offset ? setChooseStart(true) : submit(startDate, 'calendar')
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const visibleMembers = members.filter(item => normalize(item.member.name || '').includes(normalize(memberSearch.trim())))

  if (result) return (
    <section className="tr-assign-program" aria-live="polite">
      <h2>{result.applied || result.suggested ? 'Programa asignado' : 'No se pudo asignar'}</h2>
      <p>{result.applied} directos · {result.suggested} sugerencias · {result.skipped} omitidos</p>
      <div className="tr-assignment-results">
        {(result.results || []).map(item => <div key={item.memberId} data-result={item.outcome}><strong>{item.name || item.memberId}</strong><span>{resultText(item)}</span></div>)}
      </div>
      <button type="button" onClick={close}>Listo</button>
    </section>
  )

  return (
    <section className="tr-assign-program">
      <h2>Asignar “{program.name}”</h2>
      <p className="muted">Cada cliente conserva el nivel de permiso que eligió.</p>
      <div className="tr-assignment-fields">
        <label>Fecha de inicio<input name="startDate" type="date" value={startDate} onInput={event => setStartDate(event.currentTarget.value)} /></label>
        <label>Semana inicial<select name="initialWeek" value={initialWeek} onChange={event => setInitialWeek(Number(event.currentTarget.value))}>
          {program.weeks.map((week, index) => <option key={week.id} value={index + 1}>Semana {index + 1}</option>)}
        </select></label>
        <label className="wide">Mensaje opcional<textarea name="message" rows="2" maxLength="300" value={message} onInput={event => setMessage(event.currentTarget.value)} /></label>
      </div>
      <label>Buscar atleta por nombre<input name="memberSearch" type="search" value={memberSearch} onInput={event => setMemberSearch(event.currentTarget.value)} /></label>
      <div className="tr-assignment-members">
        {visibleMembers.map(item => {
          const outcome = assignOutcome(item.levels)
          const disabled = outcome === 'skipped'
          return <label key={item.member.id} data-member-id={item.member.id} className={disabled ? 'disabled' : ''}>
            <input type="checkbox" checked={!disabled && selected.has(item.member.id)} disabled={disabled || busy} onChange={() => toggle(item.member.id)} />
            <span><strong>{item.member.name}</strong><small>{preflightText(outcome)}</small></span>
          </label>
        })}
      </div>
      {chooseStart && <div role="dialog" aria-label="Elegir inicio del programa" className="tr-circuit-detail">
        <p>¿Deseas cuadrar el lunes del plan con el lunes de esta semana ({alignedDate})?</p>
        <button type="button" data-start-choice="align" disabled={busy} onClick={() => { setChooseStart(false); void submit(alignedDate, 'calendar') }}>Sí, empezar el lunes {alignedDate}</button>
        <button type="button" data-start-choice="exact" disabled={busy} onClick={() => { setChooseStart(false); void submit(startDate, 'exact') }}>No, iniciar la primera sesión el {startDate}</button>
        <button type="button" disabled={busy} onClick={() => setChooseStart(false)}>Volver</button>
      </div>}
      {error && <p className="tr-assignment-error" role="alert">{error}</p>}
      <div className="tr-dialog-actions">
        <button type="button" onClick={close} disabled={busy}>Cancelar</button>
        <button type="button" className="primary" data-action="assign-program" disabled={busy || chooseStart || !selected.size || !startDate} onClick={beginAssignment}>
          {busy ? 'Asignando…' : `Asignar a ${selected.size}`}
        </button>
      </div>
    </section>
  )
}
