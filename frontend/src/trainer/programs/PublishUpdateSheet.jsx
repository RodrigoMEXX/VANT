import { useMemo, useState } from 'react'
import { assignOutcome, trainerError, updateAssignedProgram } from '../../lib/trainer-api.js'
import { publishTrainerProgram } from './model.js'
import { saveTrainerProgram } from './store.js'

const resultText = outcome => ({ applied: 'Actualizado directamente', suggested: 'Actualización sugerida', skipped: 'No actualizado' }[outcome])

export default function PublishUpdateSheet({ program, members = [], assignments = [], currentWeek = 1, close = () => {}, done }) {
  const oldWeeks = program.published?.weeks || []
  const changedWeeks = useMemo(() => program.weeks.map((week, index) => JSON.stringify(week) !== JSON.stringify(oldWeeks[index]) ? index + 1 : null).filter(Boolean), [program, oldWeeks])
  const affected = assignments.filter(item => item.programId === program.id && Number(item.version) === Number(program.version) && item.status !== 'ended')
  const affectedIds = new Set(affected.map(item => item.memberId))
  const affectedMembers = members.filter(item => affectedIds.has(item.member.id))
  const defaultWeek = Math.max(1, Math.min(program.weeks.length, Math.round(Number(currentWeek) || 1) + 1))
  const [effectiveWeek, setEffectiveWeek] = useState(defaultWeek)
  const [selected, setSelected] = useState(() => new Set(affected.map(item => item.memberId)))
  const [published, setPublished] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const pastChanged = changedWeeks.some(week => week < effectiveWeek)

  const publish = () => {
    const next = publishTrainerProgram(program)
    saveTrainerProgram(next)
    setPublished(next)
  }
  const update = async () => {
    setBusy(true); setError('')
    try {
      const response = await updateAssignedProgram({
        programId: program.id,
        fromVersion: program.version,
        toVersion: published.version,
        effectiveWeek,
        memberIds: affected.map(item => item.memberId).filter(id => selected.has(id)),
      })
      setResult(response); done?.(response)
    } catch (cause) { setError(trainerError(cause)) }
    finally { setBusy(false) }
  }
  const toggle = id => setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })

  if (result) return <section className="tr-publish-update" aria-live="polite">
    <h2>Actualización enviada</h2>
    <div className="tr-assignment-results">{result.results.map(item => <div key={item.memberId}><strong>{item.name || item.memberId}</strong><span>{resultText(item.outcome)}</span></div>)}</div>
    <button type="button" onClick={close}>Listo</button>
  </section>

  return <section className="tr-publish-update">
    <h2>{published ? `Versión ${published.version} publicada` : 'Publicar cambios'}</h2>
    <p>{changedWeeks.length} semanas con cambios · {affected.length} clientes asignados</p>
    {!published && <>
      <label className="tr-effective-week">Aplicar actualización desde
        <select name="effectiveWeek" value={effectiveWeek} onChange={event => setEffectiveWeek(Number(event.currentTarget.value))}>
          {program.weeks.map((week, index) => <option key={week.id} value={index + 1}>Semana {index + 1}</option>)}
        </select>
      </label>
      {pastChanged && <p className="tr-update-warning">También cambiaste semanas anteriores. Esos cambios se publican en la versión, pero no se enviarán al historial de los clientes.</p>}
      <div className="tr-assignment-members">
        {affectedMembers.map(item => {
          const outcome = assignOutcome(item.levels)
          return <label key={item.member.id} data-member-id={item.member.id}>
            <input type="checkbox" checked={selected.has(item.member.id)} disabled={outcome === 'skipped'} onChange={() => toggle(item.member.id)} />
            <span><strong>{item.member.name}</strong><small>{outcome === 'applied' ? 'Aplicación directa' : outcome === 'suggested' ? 'Requiere aceptación' : 'Sin permiso actual'}</small></span>
          </label>
        })}
      </div>
      <div className="tr-dialog-actions"><button type="button" onClick={close}>Cancelar</button><button type="button" className="primary" data-action="publish-version" disabled={!changedWeeks.length} onClick={publish}>Publicar versión {program.version + 1}</button></div>
    </>}
    {published && <>
      <p>Publicar no cambió a ningún cliente. La actualización es una acción separada.</p>
      {error && <p role="alert" className="tr-assignment-error">{error}</p>}
      <div className="tr-dialog-actions"><button type="button" onClick={close} disabled={busy}>Ahora no</button><button type="button" className="primary" data-action="update-athletes" disabled={busy || !selected.size} onClick={update}>{busy ? 'Actualizando…' : `Actualizar ${selected.size} clientes`}</button></div>
    </>}
  </section>
}
