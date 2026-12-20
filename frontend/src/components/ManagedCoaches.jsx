import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { useUI } from '../store/useUI.js'
import { ProveOwner } from './PasswordAuth.jsx'
import { CodeCard } from './TrainerSheets.jsx'
import { Button } from './ui.jsx'

export function ManagedOwnerAction({ title, endpoint, body, close, reload, danger = false }) {
  const [proofs, setProofs] = useState(null)
  const [error, setError] = useState('')
  const [issued, setIssued] = useState(null)
  useEffect(() => {
    let live = true
    api('/api/account/passkeys').then(data => { if (live) setProofs(data) })
      .catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [])
  const commit = async proof => {
    const response = await api(endpoint, { method: 'POST', body: JSON.stringify({ ...body, ...proof }) })
    reload()
    if (response.deletion === 'pending') {
      useUI.getState().toast('La baja sigue pendiente. El servidor reintentará la eliminación.')
      close()
    } else if (response.code) setIssued(response)
    else close()
  }
  return <>
    <h3>{title}</h3>
    {issued ? <><CodeCard code={issued.code} expires={issued.expires} /><Button onClick={close}>Cerrar</Button></> : <>
      {error ? <p role="alert">{error}</p> : proofs
        ? <ProveOwner passkey={proofs.passkeys?.length > 0} password={proofs.password} onProof={commit} explain={e => e.message} submitText="Confirmar" danger={danger} />
        : <p role="status">Cargando…</p>}
      <Button variant="ghost" onClick={close}>Cancelar</Button>
    </>}
  </>
}

export default function ManagedCoaches({ users, tick }) {
  const [coaches, setCoaches] = useState([])
  const [query, setQuery] = useState('')
  const [memberId, setMemberId] = useState('')
  const [error, setError] = useState('')
  const load = () => api('/api/admin/managed/coaches').then(data => { setCoaches(data.coaches); setError('') }).catch(e => setError(e.message))
  useEffect(() => { load() }, [tick])
  const action = (title, endpoint, body) => useUI.getState().openSheet(close => <ManagedOwnerAction {...{ title, endpoint, body, close, reload: load }} />)
  const codeEndpoint = '/api/admin/managed/codes'
  const q = query.trim().toLowerCase()
  const candidates = q ? users.filter(user => !user.disabled && !user.owner && !coaches.some(c => c.id === user.id)
    && (user.id.toLowerCase().includes(q) || user.name.toLowerCase().includes(q))).slice(0, 10) : []
  return <section className="card">
    <h2>Coaches autorizados</h2>
    <label className="small" htmlFor="managed-coach-search">Nombre o ID de la cuenta del coach</label>
    <input className="input" id="managed-coach-search" value={query} onChange={e => setQuery(e.target.value)} />
    {q && !candidates.length && <p className="small muted">No hay coincidencias.</p>}
    {candidates.map(user => <p key={user.id}>
      {user.name} · <code>{user.id}</code>{' '}
      <Button size="xs" onClick={() => action('Autorizar a ' + user.name, '/api/admin/user/trainer', { id: user.id, free: true })}>Autorizar</Button>
    </p>)}
    <label className="small" htmlFor="managed-athlete-id" style={{ display: 'block', marginTop: 12 }}>ID del atleta para emitir un código de reasignación</label>
    <input className="input" id="managed-athlete-id" value={memberId} onChange={e => setMemberId(e.target.value)} />
    {memberId.trim() && <p className="small muted">El atleta debe confirmar el consentimiento para el coach de destino. Su vínculo actual sigue vigente hasta entonces.</p>}
    {error && <p role="alert">{error}</p>}
    {coaches.map(coach => <div key={coach.id} style={{ marginTop: 14 }}>
      <div className="tt">{coach.name} · {coach.active ? 'Activo' : 'Suspendido'} · {coach.athletes} atletas</div>
      <div className="ss"><code>{coach.id}</code></div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBlock: 8 }}>
        <Button size="xs" disabled={!coach.active} onClick={() => action('Emitir código para ' + coach.name, codeEndpoint, { coachId: coach.id })}>Emitir código</Button>
        <Button size="xs" disabled={!coach.active || !memberId.trim()}
          onClick={() => action('Preparar reasignación a ' + coach.name, codeEndpoint, { coachId: coach.id, memberId: memberId.trim() })}>Preparar reasignación</Button>
        {!users.find(u => u.id === coach.id)?.owner && (coach.active
          ? <Button size="xs" variant="danger"
            onClick={() => action('Revocar a ' + coach.name + ' y suspender a sus atletas', '/api/admin/user/trainer', { id: coach.id, free: false })}>Revocar</Button>
          : <Button size="xs" disabled={users.find(u => u.id === coach.id)?.disabled}
            onClick={() => action('Autorizar de nuevo a ' + coach.name, '/api/admin/user/trainer', { id: coach.id, free: true })}>Volver a autorizar</Button>)}
      </div>
      {coach.codes.map(code => <div className="ss" key={code.id}>
        {code.memberId ? 'Reasignación · ' + code.memberId : 'Alta'} · {code.uses}/{code.maxUses} · {new Date(code.expires).toLocaleDateString('es-MX')}{' '}
        <Button size="xs" variant="ghost"
          onClick={() => action('Revocar código', codeEndpoint + '/revoke', { coachId: coach.id, id: code.id })}>Revocar código</Button>
      </div>)}
    </div>)}
  </section>
}
