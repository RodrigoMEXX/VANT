import { useEffect, useId, useState } from 'react'
import { api } from '../lib/api.js'
import { useUI } from '../store/useUI.js'
import { ManagedOwnerAction } from './ManagedCoaches.jsx'
import { Button } from './ui.jsx'

const endpoint = '/api/admin/account-rights'
const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const when = stamp => Number.isFinite(stamp) ? dateTime.format(stamp) : '—'
const kindLabel = kind => kind === 'eda' ? 'Acreditación EDA' : 'Premium'
export const commercialLabel = status => status.eda ? 'EDA · Premium incluido'
  : status.premium ? 'Premium' : status.legacyAccess ? 'Acceso histórico' : 'Free'

export default function CommercialRights({ user, onChanged }) {
  const id = useId()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [revision, reload] = useState(0)
  const [kind, setKind] = useState('premium')
  const [coach, setCoach] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  useEffect(() => {
    let live = true
    api(endpoint + '?uid=' + encodeURIComponent(user.id), { cache: 'no-store' })
      .then(value => { if (live) { setInfo(value); setError('') } })
      .catch(e => { if (live) { setInfo(null); setError(e.message) } })
    return () => { live = false }
  }, [user.id, revision])

  const confirm = (title, data, danger = false) => useUI.getState().openSheet(close =>
    <ManagedOwnerAction title={title} endpoint={endpoint} body={{ uid: user.id, ...data }} danger={danger} close={close}
      reload={() => { reload(n => n + 1); onChanged(); useUI.getState().toast('Derechos actualizados') }} />)
  const startsAt = start ? new Date(start).getTime() : null
  const endsAt = end ? new Date(end).getTime() : null
  const valid = (!start || Number.isFinite(startsAt)) && (!end || endsAt > Math.max(Date.now(), startsAt ?? 0))
  const assign = event => {
    event.preventDefault()
    if (!valid || (kind === 'eda' && !coach)) return
    confirm(`Confirmar ${kindLabel(kind)} para ${user.name} · ${start ? when(startsAt) : 'desde ahora'} · ${end ? when(endsAt) : 'sin vencimiento'}`,
      { action: 'grant', kind, reason: 'owner-grant', ...(kind === 'eda' && { coachId: coach }),
        ...(startsAt !== null && { startsAt }), endsAt })
  }

  return <section style={{ marginBlock: 16 }}>
    <h3>Derechos comerciales</h3>
    {error ? <p role="alert">{error}</p> : !info ? <p role="status">Consultando derechos…</p> : <>
      <p>Estado efectivo <strong>{commercialLabel(info.status)}</strong></p>
      {info.status.access !== 'independent' && info.status.access !== 'active_athlete' && <p className="small muted">Acceso de atleta pendiente de activación.</p>}
      <form onSubmit={assign} style={{ display: 'grid', gap: 8 }}>
        <label htmlFor={id + '-kind'}>Derecho</label>
        <select className="input" id={id + '-kind'} value={kind} onChange={e => setKind(e.target.value)}>
          <option value="premium">Premium</option><option value="eda">Acreditación EDA</option>
        </select>
        {kind === 'eda' && <><label htmlFor={id + '-coach'}>Coach autorizado</label>
          <select className="input" id={id + '-coach'} value={coach} onChange={e => setCoach(e.target.value)} required>
            <option value="">Selecciona un coach</option>{info.coaches.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select><p className="small muted">EDA se activa cuando el atleta confirma el vínculo con ese coach.</p></>}
        <label htmlFor={id + '-start'}>Inicio (vacío para aplicar ahora)</label>
        <input className="input" type="datetime-local" id={id + '-start'} value={start} onChange={e => setStart(e.target.value)} />
        <label htmlFor={id + '-end'}>Vencimiento (opcional)</label>
        <input className="input" type="datetime-local" id={id + '-end'} value={end} onChange={e => setEnd(e.target.value)} />
        <Button type="submit" disabled={!valid || (kind === 'eda' && !coach)}>Asignar derecho</Button>
      </form>
      <h4>Historial de derechos</h4>
      {info.rights.length === 0 && <p className="small muted">Sin cambios de derechos.</p>}
      {info.rights.map(right => {
        const expired = right.endsAt !== null && right.endsAt <= Date.now()
        return <div key={right.id} className="card small">
          <strong>{kindLabel(right.kind)}{right.coach ? ' · ' + right.coach : ''}</strong>
          <p>{right.revokedAt ? 'Retirado' : right.active ? 'Vigente' : expired ? 'Vencido' : 'Programado'} · {when(right.startsAt)} — {right.endsAt === null ? 'Sin vencimiento' : when(right.endsAt)}</p>
          <p>Asignado {when(right.createdAt)}{right.grantedBy ? ' · ' + right.grantedBy : ''}</p>
          {right.revokedAt && <p>Retirado {when(right.revokedAt)}{right.revokedBy ? ' · ' + right.revokedBy : ''}</p>}
          {!right.revokedAt && !expired && <Button size="sm" variant="ghost" onClick={() =>
            confirm(`Retirar ${kindLabel(right.kind)} de ${user.name}`, { action: 'revoke', id: right.id, reason: 'owner-revoke' }, true)}>Retirar derecho</Button>}
        </div>
      })}
    </>}
  </section>
}
