import { useEffect, useRef, useState } from 'react'
import { api, appBase } from '../lib/api.js'
import { checkCode, connectTrainer } from '../lib/sharing-api.js'
import { useStore } from '../store/useStore.js'
import { AvatarCropSheet, AvatarFace } from './Avatar.jsx'
import { DeleteAccountSheet } from './DeleteAccount.jsx'
import { EmailSheet } from './PasswordAuth.jsx'
import { Button } from './ui.jsx'

export const STAGING = import.meta.env.VITE_VANT_STAGING === '1'

export function usePilotAccess(enabled, owner) {
  const [access, setAccess] = useState(null)
  const sequence = useRef(0)
  const refreshRef = useRef(() => {})
  useEffect(() => {
    if (!enabled || !owner) return
    const refresh = async (block = false) => {
      const id = ++sequence.current
      if (block) setAccess(previous => previous?.step === 'ready' ? null : previous)
      try {
        const value = await api('/api/pilot/access')
        if (id === sequence.current) setAccess({ owner, ...value })
      } catch {
        if (id === sequence.current) setAccess({ owner, step: 'retry' })
      }
    }
    refreshRef.current = () => refresh(true)
    const visible = () => { if (!document.hidden) refresh(true) }
    const offline = () => { ++sequence.current; setAccess({ owner, step: 'retry' }) }
    const revoked = () => refresh(true)
    refresh()
    const timer = setInterval(() => { if (!document.hidden) refresh() }, 30_000)
    document.addEventListener('visibilitychange', visible)
    for (const [event, listener] of [['online', visible], ['offline', offline], ['pilot-access-changed', revoked]]) {
      window.addEventListener(event, listener)
    }
    return () => {
      ++sequence.current
      clearInterval(timer)
      refreshRef.current = () => {}
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', visible)
      window.removeEventListener('offline', offline)
      window.removeEventListener('pilot-access-changed', revoked)
    }
  }, [enabled, owner])
  return [access?.owner === owner ? access : null, () => refreshRef.current()]
}

const categories = {
  metrics: 'Métricas de entrenamiento y recuperación autorizadas',
  workouts: 'Historial de entrenamientos',
  plans: 'Consultar y editar planes y rutinas',
  bodyweight: 'Peso corporal',
  measurements: 'Medidas corporales',
  photos: 'Fotos de progreso',
  notes: 'Notas',
  nutrition: 'Nutrición',
}
const post = (path, data = {}) => api(path, { method: 'POST', body: JSON.stringify(data) })
const errorText = error => ({
  'coach-revoked': 'Tu coach terminó el vínculo. Contacta al equipo de VANT.',
  'code-invalid': 'El código no es válido, expiró o ya se usó.',
  'code-paused': 'Hubo demasiados intentos. Espera y vuelve a intentarlo.',
  'nothing-shared': 'Selecciona al menos una categoría para vincularte.',
}[error.data?.code] || 'No pudimos completar la acción. Vuelve a intentarlo.')

export default function PilotOnboarding({ access, refresh, user }) {
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState(null)
  const [scopes, setScopes] = useState({})
  const [file, setFile] = useState(null)
  const [shareAvatar, setShareAvatar] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [emailStatus, setEmailStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const input = useRef(null)
  const step = access?.step
  useEffect(() => {
    if (step !== 'email') return
    let current = true
    api('/api/account/password').then(value => { if (current) setEmailStatus(value) })
      .catch(() => { if (current) setError('No pudimos verificar tu cuenta.') })
    return () => { current = false }
  }, [step])
  const run = async action => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(errorText(e)) }
    finally { lock.current = false; setBusy(false) }
  }
  const finish = async () => {
    await useStore.getState().pullState()
    refresh()
  }
  const review = () => run(async () => {
    const result = await checkCode(code.trim())
    setScopes(result.defaults)
    setPreview(result)
  })
  const connect = () => run(async () => {
    await connectTrainer({ code: code.trim(), scopes, consent: preview.consent, lang: 'es' })
    setCode('')
    setPreview(null)
    refresh()
  })
  const savePhoto = async ({ media, blob }) => {
    await api('/api/pilot/photo?hash=' + media.hash + (shareAvatar ? '&coach=1' : ''), {
      method: 'PUT', headers: { 'Content-Type': media.mime, 'X-OpenGym-Account': user.id }, body: blob,
    })
    await finish()
  }
  const signOut = () => useStore.getState().signOut({ force: true })
  const exportData = () => {
    window.location.assign(appBase() + 'api/pilot/export')
  }
  return <main className="narrow vant-auth" aria-label="Acceso a VANT">
    <div className="card vant-auth-form">
      {STAGING && <p className="small muted">VANT Staging</p>}
      {deleting ? <DeleteAccountSheet close={() => setDeleting(false)} exportBackup={exportData} /> : <>
        {!step && <p role="status">Verificando tu acceso…</p>}
        {['retry', 'signin'].includes(step) && <>
          <h1>Comprueba tu acceso</h1><p>Conéctate a internet para verificar tu acceso a VANT.</p>
          <Button onClick={refresh}>Volver a comprobar</Button>
        </>}
        {step === 'email' && (emailStatus
          ? <EmailSheet status={emailStatus} close={refresh} done={refresh} />
          : <p role="status">Verificando los datos de tu cuenta…</p>)}
        {step === 'coach' && <>
          <h1>Conecta con tu coach</h1>
          {preview ? <>
            <p>Compartir con <strong>{preview.trainer.name}</strong></p>
            <fieldset>
              <legend>Elige qué datos autorizas</legend>
              {Object.entries(categories).map(([id, label]) => <div key={id}><label>
                <input type="checkbox" checked={scopes[id] === preview.defaults[id]} onChange={e => {
                  setScopes(previous => ({ ...previous, [id]: e.target.checked ? preview.defaults[id] : 'off' }))
                }} /> {label}
              </label></div>)}
            </fieldset>
            <p className="small">Puedes retirar tu consentimiento en cualquier momento. Las fuentes de salud se autorizan por separado.</p>
            <Button variant="primary" disabled={busy} onClick={connect}>Autorizar y conectar</Button>
            <Button variant="ghost" onClick={() => setPreview(null)}>Volver</Button>
          </> : <form onSubmit={e => { e.preventDefault(); review() }}>
            <p>Ingresa el código que te dio tu coach para acceder a VANT.</p>
            <label>Código del coach<input className="input" autoComplete="off" maxLength={40} required value={code} onChange={e => setCode(e.target.value.toUpperCase())} /></label>
            <Button variant="primary" type="submit" disabled={busy}>Revisar código</Button>
          </form>}
        </>}
        {step === 'photo' && (file
          ? <AvatarCropSheet file={file} close={() => setFile(null)} onSave={savePhoto} />
          : <>
            <h1>Añade tu foto de perfil</h1>
            <div style={{ display: 'flex', justifyContent: 'center', marginBlock: 12 }}>
              <AvatarFace name={user.name} className="sp-avatar av-lg" />
            </div>
            <p>Es opcional. Si la omites, verás tus iniciales y podrás añadirla más tarde.</p>
            <p style={{ marginBlock: 12 }}><label><input type="checkbox" checked={shareAvatar} onChange={e => setShareAvatar(e.target.checked)} /> Permitir que mi coach vea esta foto.</label></p>
            <input type="file" accept="image/*" ref={input} hidden onChange={e => setFile(e.target.files?.[0] || null)} />
            <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>Elegir foto</Button>
            <Button variant="ghost" disabled={busy} onClick={() => run(async () => { await post('/api/pilot/photo'); await finish() })}>Ahora no</Button>
          </>)}
        {error && <p role="alert">{error}</p>}
        {step && <Button variant="ghost" onClick={() => setPrivacy(!privacy)}>Privacidad y ayuda</Button>}
        {privacy && <>
          <p>Pide ayuda al equipo de VANT si tu código no funciona o necesitas gestionar tus datos.</p>
          <Button onClick={exportData}>Exportar mis datos</Button>
          <Button onClick={() => setDeleting(true)}>Eliminar cuenta</Button>
          {access?.grantId && <Button disabled={busy} onClick={() => run(async () => {
            await post('/api/sharing/disconnect', { id: access.grantId })
            refresh()
          })}>Retirar consentimiento</Button>}
        </>}
        <Button variant="ghost" onClick={signOut}>Cerrar sesión</Button>
      </>}
    </div>
  </main>
}
