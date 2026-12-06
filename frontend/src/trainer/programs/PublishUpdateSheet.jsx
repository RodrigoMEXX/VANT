import { useMemo, useState } from 'react'
import { assignOutcome, trainerError, updateAssignedProgram } from '../../lib/trainer-api.js'
import { publishTrainerProgram } from './model.js'
import { saveTrainerProgram, syncPublishedProgram } from './store.js'
import { todayISO } from '../../lib/format.js'
import { assignmentWeek } from '../dashboard/selectors.js'

const resultText = outcome => ({ applied: 'Actualizado directamente', suggested: 'Actualización sugerida', skipped: 'No actualizado' }[outcome])

export default function PublishUpdateSheet({ program, members = [], assignments = [], currentWeek, close = () => {}, done }) {
  const oldWeeks = program.published?.weeks || []
  const changedWeeks = useMemo(() => program.weeks.map((week, index) => JSON.stringify(week) !== JSON.stringify(oldWeeks[index]) ? index + 1 : null).filter(Boolean), [program, oldWeeks])
  const dirty = !program.published || program.name !== program.published.name || JSON.stringify(program.weeks) !== JSON.stringify(oldWeeks)
  const affected = assignments.filter(item => item.programId === program.id && item.status !== 'ended' &&
    (dirty ? Number(item.version) <= program.version : Number(item.version) < program.version))
  const currentAssignment = new Map()
  for (const item of [...affected].sort((a, b) => (a.assignedAt || 0) - (b.assignedAt || 0))) currentAssignment.set(item.memberId, item)
  const affectedIds = new Set(currentAssignment.keys())
  const affectedMembers = members.filter(item => affectedIds.has(item.member.id))
  const today = todayISO()
  const nowWeek = currentWeek ?? Math.max(0, ...affected.map(item => assignmentWeek(item, today)))
  const defaultWeek = Math.max(1, Math.min(program.weeks.length, nowWeek + 1))
  const [effectiveWeek, setEffectiveWeek] = useState(defaultWeek)
  const [selected, setSelected] = useState(() => new Set(affectedMembers.filter(item => assignOutcome(item.levels) !== 'skipped').map(item => item.member.id)))
  const [published, setPublished] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const pastChanged = changedWeeks.some(week => week < effectiveWeek)
  const deliverable = affectedMembers.filter(item => selected.has(item.member.id) && assignmentWeek(currentAssignment.get(item.member.id), today) < effectiveWeek)

  const publish = () => {
    const next = dirty ? publishTrainerProgram(program) : program
    if (dirty) saveTrainerProgram(next)
    setPublished(next)
  }
  const update = async () => {
    setBusy(true); setError('')
    try {
      await syncPublishedProgram()
      const versions = new Map()
      for (const item of deliverable) {
        const id = item.member.id
        const version = Number(currentAssignment.get(id).version)
        if (!versions.has(version)) versions.set(version, [])
        versions.get(version).push(id)
      }
      const results = []
      for (const [fromVersion, memberIds] of versions) {
        const response = await updateAssignedProgram({
          programId: program.id, fromVersion, toVersion: published.version, effectiveWeek, memberIds,
        }).catch(error => ({ results: memberIds.map(memberId => ({ memberId, outcome: 'skipped', reason: trainerError(error) })) }))
        results.push(...response.results)
      }
      setResult({ results }); done?.({ results })
    } catch (cause) { setError(trainerError(cause)) }
    finally { setBusy(false) }
  }
  const toggle = id => setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })

  if (result) return <section className="tr-publish-update" aria-live="polite">
    <h2>Actualización enviada</h2>
    <div className="tr-assignment-results">{result.results.map(item => <div key={item.memberId}><strong>{item.name || members.find(member => member.member.id === item.memberId)?.member.name || item.memberId}</strong><span>{resultText(item.outcome)}{item.reason ? ` · ${item.reason}` : ''}</span></div>)}</div>
    <button type="button" onClick={close}>Listo</button>
  </section>

  return <section className="tr-publish-update">
    <h2>{published ? `Versión ${published.version} publicada` : 'Publicar cambios'}</h2>
    <p>{changedWeeks.length} semanas con cambios · {affected.length} clientes asignados</p>
    {!published && !dirty && !deliverable.length && <p role="status">Esta versión ya está publicada. Para enviarla a un atleta, cierra esta ventana y usa Asignar.</p>}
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
          const alreadyStarted = assignmentWeek(currentAssignment.get(item.member.id), today) >= effectiveWeek
          return <label key={item.member.id} data-member-id={item.member.id}>
            <input type="checkbox" checked={!alreadyStarted && selected.has(item.member.id)} disabled={alreadyStarted || outcome === 'skipped'} onChange={() => toggle(item.member.id)} />
            <span><strong>{item.member.name}</strong><small>{alreadyStarted ? 'Ya inició esta semana' : outcome === 'applied' ? 'Aplicación directa' : outcome === 'suggested' ? 'Requiere aceptación' : 'Sin permiso actual'}</small></span>
          </label>
        })}
      </div>
      <div className="tr-dialog-actions"><button type="button" onClick={close}>Cancelar</button><button type="button" className="primary" data-action="publish-version" disabled={!dirty && !deliverable.length} onClick={publish}>{dirty ? `Publicar versión ${program.version + 1}` : 'Preparar actualización'}</button></div>
    </>}
    {published && <>
      <p>Publicar no cambió a ningún cliente. La actualización es una acción separada.</p>
      {error && <p role="alert" className="tr-assignment-error">{error}</p>}
      <div className="tr-dialog-actions"><button type="button" onClick={close} disabled={busy}>Ahora no</button><button type="button" className="primary" data-action="update-athletes" disabled={busy || !deliverable.length} onClick={update}>{busy ? 'Actualizando…' : `Actualizar ${deliverable.length} clientes`}</button></div>
    </>}
  </section>
}
