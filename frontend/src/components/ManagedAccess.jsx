import { useEffect, useRef, useState } from 'react'
import { api, apiBlob } from '../lib/api.js'
import { hideBoot, holdBootForAccess } from '../lib/boot.js'
import { MOBILE, shareExport, shareExportBlob } from '../lib/mobile.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import BrandLogo from './BrandLogo.jsx'
import { DeleteAccountSheet } from './DeleteAccount.jsx'
import { supportMailto, isOwnerAccount } from '../lib/account-surfaces.js'
import { looksLikeEmail, ProveOwner } from './PasswordAuth.jsx'
import { Button } from './ui.jsx'
import Modals from './Modals.jsx'
import Toast from './Toast.jsx'

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) })
const messages = {
  'assignment-locked': 'Pide al Owner un código de reasignación para tu cuenta.',
  'code-invalid': 'El código no está disponible. Pide uno vigente a tu coach.',
  'consent-outdated': 'El consentimiento cambió. Consulta el código de nuevo.',
  'eda-accreditation-required': 'Solicita al Owner la acreditación del vínculo EDA con este coach.',
  'email-taken': 'Ese correo ya está en uso.',
  'email-invalid': 'Escribe un correo válido.',
}
const readable = e => messages[e?.data?.code] || (e?.status === 429 ? 'Demasiados intentos. Espera y vuelve a probar.' : e?.message) || 'Inténtalo de nuevo.'

export async function exportManagedAccount() {
  const data = JSON.stringify(await api('/api/managed/export', { cache: 'no-store' }), null, 2)
  if (MOBILE) return shareExport(data, 'vant-account.json')
  const href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = href
  link.download = 'vant-account.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export async function exportManagedAttachments() {
  const account = await api('/api/managed/export', { cache: 'no-store' })
  const { zipStore } = await import('../lib/zip.js')
  const { MEDIA_MIMES } = await import('../lib/media-refs.js')
  const { sha256Hex } = await import('../lib/sha256.js')
  const entries = [{ name: 'vant-account.json', blob: new Blob([JSON.stringify(account, null, 2)], { type: 'application/json' }) }]
  const missing = []
  for (const file of account.attachments?.files || []) {
    if (!file.availableOnServer || !MEDIA_MIMES[file.mime]) { missing.push(file.hash); continue }
    try {
      const blob = await apiBlob('/api/managed/export/media?hash=' + encodeURIComponent(file.hash), { expectSize: file.size })
      if (await sha256Hex(blob) !== file.hash) throw new Error('integrity')
      entries.push({ name: 'media/' + file.hash + '.' + MEDIA_MIMES[file.mime].ext, blob })
    } catch { missing.push(file.hash) }
  }
  entries.push({ name: 'missing.json', blob: new Blob([JSON.stringify(missing, null, 2)], { type: 'application/json' }) })
  const zip = await zipStore(entries)
  if (MOBILE) await shareExportBlob(zip, 'vant-account-media.zip')
  else {
    const href = URL.createObjectURL(zip)
    const link = document.createElement('a')
    link.href = href
    link.download = 'vant-account-media.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return missing.length
}

export function CoachCodeForm({ onLinked }) {
  const [code, setCode] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const submit = async event => {
    event.preventDefault()
    if (busy || !code.trim()) return
    setBusy(true); setError(null)
    try {
      if (preview) {
        await post('/api/sharing/connect', { code: code.trim(), consent: preview.consent, lang: 'es' })
        setPreview(null); setCode('')
        await onLinked()
      } else {
        setPreview(await post('/api/sharing/code', { code: code.trim() }))
      }
    } catch (e) {
      if (e?.data?.code === 'consent-outdated') setPreview(null)
      setError(readable(e))
    } finally { setBusy(false) }
  }
  return <form onSubmit={submit}>
    <label className="small" htmlFor="managed-coach-code">Código de coach</label>
    <input id="managed-coach-code" className="input" autoComplete="off" spellCheck={false} maxLength={20}
      placeholder="TR-XXXXX-XXXXX" value={code} disabled={busy}
      onChange={e => { setCode(e.target.value.toUpperCase()); setPreview(null); setError(null) }} />
    {preview && <div className="card small" style={{ marginTop: 12 }}>
      <p>Coach asignado: <strong>{preview.trainer.name}</strong>.</p>
      {preview.consent.kind === 'edaTraining'
        ? <p>{preview.consent.text}</p>
        : <details open><summary>Texto del consentimiento</summary><p>{preview.consent.text}</p></details>}
    </div>}
    {error && <p role="alert" className="small">{error}</p>}
    <Button type="submit" variant="primary" disabled={busy || !code.trim()} style={{ marginTop: 12 }}>
      {preview ? 'Confirmar consentimiento y vincular' : 'Consultar código'}
    </Button>
  </form>
}

function CompleteEmail({ refresh }) {
  const [status, setStatus] = useState(null)
  const [email, setEmail] = useState('')
  const [error, setError] = useState(null)
  useEffect(() => {
    let live = true
    api('/api/account/password').then(data => { if (live) setStatus(data) }).catch(e => { if (live) setError(readable(e)) })
    return () => { live = false }
  }, [])
  return <>
    <label className="small" htmlFor="managed-email">Correo electrónico</label>
    <input id="managed-email" className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" maxLength={254} />
    <p className="small muted">El registro con correo local valida el formato y la unicidad. VANT no envía un correo de verificación.</p>
    {error && <p role="alert" className="small">{error}</p>}
    {status && looksLikeEmail(email.trim()) && <ProveOwner passkey={status.passkeys > 0} password={status.set} submitText="Guardar correo" explain={readable}
      onProof={async proof => { await post('/api/account/email', { ...proof, email: email.trim() }); await refresh() }} />}
  </>
}

function IndependentTransition({ refresh, report }) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    let live = true
    api('/api/account/password').then(value => { if (live) setStatus(value) }).catch(error => { if (live) report(error) })
    return () => { live = false }
  }, [])
  return <details className="card small">
    <summary>Usar mi cuenta de forma independiente</summary>
    <p>Conservarás tus rutinas y tu historial. Confirma tu identidad para continuar sin coach.</p>
    {status ? <ProveOwner passkey={status.passkeys > 0} password={status.set}
      submitText="Continuar sin coach" explain={readable}
      onProof={async proof => { await post('/api/managed/independent', proof); await refresh() }} />
      : <p role="status">Comprobando métodos de verificación…</p>}
  </details>
}

function AccessPage({ user, access, connection, refresh }) {
  const accountPolicy = useStore(s => s.config?.account_policy)
  const support = useStore(s => s.config?.managed_support)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)
  const report = e => setError(readable(e))
  const download = () => exportManagedAccount().catch(report)
  const downloadMedia = async () => {
    try {
      const missing = await exportManagedAttachments()
      setError(missing ? `No se pudieron incluir ${missing} adjuntos. Consulta missing.json en el archivo.` : null)
    } catch (e) { report(e) }
  }
  const signOut = async () => {
    try {
      const result = await useStore.getState().signOut({ force: true })
      if (result?.owed && !result.stashed) setError('No se pudo guardar tu copia local para cerrar la sesión.')
    } catch (e) { report(e) }
  }
  const state = access?.state
  return <main className="narrow" style={{ minHeight: '82dvh', display: 'grid', alignContent: 'center', gap: 14, paddingBlock: 24 }}>
    <BrandLogo size={36} />
    <section className="card">
      {connection === 'error' ? <>
        <h1>No se pudo verificar el acceso</h1>
        <p>Comprueba tu conexión y vuelve a intentarlo.</p>
      </> : state === 'needs_email' ? <>
        <h1>Completa tu correo</h1>
        <CompleteEmail refresh={refresh} />
      </> : <>
        <h1>{state === 'needs_coach' ? 'Conecta con tu coach' : 'Acceso en espera'}</h1>
        {state === 'needs_coach' ? <p>Usa el código que te dio tu coach. Si solicitaste acceso como coach, actualiza cuando el Owner te confirme.</p>
          : <p>{state === 'consent_withdrawn' ? 'Retiraste el permiso de acceso a tus datos. ' : ''}Pide al Owner un código de reasignación para tu cuenta.</p>}
        <CoachCodeForm onLinked={refresh} />
      </>}
    </section>
    {accountPolicy && connection === 'verified' && ['needs_coach', 'awaiting_reassignment', 'consent_withdrawn'].includes(state) &&
      <IndependentTransition refresh={refresh} report={report} />}
    <Button onClick={refresh}>Actualizar acceso</Button>
    <details className="card small">
      <summary>Ayuda, privacidad y baja</summary>
      <p>Comparte este ID con el Owner para solicitar acceso, una reasignación o ayuda. ID de cuenta <code>{user.id}</code></p>
      {supportMailto(support) && <p><a href={supportMailto(support)}>Contactar con soporte</a></p>}
      <p>La exportación JSON incluye historial, consentimientos y un listado de adjuntos. El archivo ZIP incluye los adjuntos disponibles e identifica los que faltan. Para eliminar la cuenta, confirma tu identidad.</p>
      <Button onClick={download}>Exportar mis datos</Button>
      <Button onClick={downloadMedia}>Exportar datos y adjuntos ZIP</Button>
      {!isOwnerAccount(user) && (!deleting ? <Button onClick={() => setDeleting(true)}>Eliminar mi cuenta</Button>
        : <DeleteAccountSheet close={() => setDeleting(false)} exportBackup={download} />)}
    </details>
    {error && <p role="alert">{error}</p>}
    <Button variant="ghost" onClick={signOut}>Cerrar sesión</Button>
  </main>
}

export function ManagedSession({ user, children }) {
  const canTrainOffline = () => useStore.getState().canTrainOffline(user.id)
  const [connection, setConnection] = useState(() => navigator.onLine === false && canTrainOffline() ? 'offline' : 'loading')
  const denied = useRef(false)
  const request = useRef(0)
  const enterOffline = () => {
    const allowed = !denied.current && canTrainOffline()
    if (!allowed) useUI.getState().closeAll()
    setConnection(allowed ? 'offline' : 'error')
  }
  async function refresh() {
    if (navigator.onLine === false) { enterOffline(); return }
    const token = ++request.current
    const current = () => token === request.current && useStore.getState().user?.id === user.id
    try {
      const { user: verified } = await api('/api/me', { cache: 'no-store' })
      if (!current()) return
      if (verified?.id !== user.id || !verified.managedAccess) {
        denied.current = true
        useUI.getState().closeAll()
        setConnection('error')
        if (verified?.id && verified.id !== user.id) useStore.getState().setUser(null)
        return
      }
      denied.current = verified.managedAccess.required !== false
      const store = useStore.getState()
      const oldAccess = store.user.managedAccess
      if (denied.current || (oldAccess?.role && oldAccess.role !== verified.managedAccess.role)) useUI.getState().closeAll()
      const unlocked = oldAccess?.required && !verified.managedAccess.required
      const accessChanged = oldAccess?.state !== verified.managedAccess.state ||
        oldAccess?.coach?.id !== verified.managedAccess.coach?.id
      store.updateManagedUser(verified)
      if (unlocked || accessChanged) await store.refreshConfig()
      if (!current()) return
      setConnection('verified')
      if (unlocked) store.syncNow().catch(() => {})
    } catch (e) {
      if (!current()) return
      if (e?.status === 401 || e?.status === 403) {
        denied.current = true
        useUI.getState().closeAll()
        setConnection('error')
        useStore.getState().setUser(null)
        return
      }
      const network = [502, 503, 504].includes(e?.status) || (e?.status == null &&
        (navigator.onLine === false || e instanceof TypeError || ['network', 'timeout'].includes(e?.code)))
      if (network && !denied.current) { enterOffline(); return }
      useUI.getState().closeAll()
      setConnection('error')
    }
  }
  // Keep the initial VANT splash until the access decision. Neither the protected shell nor
  // the restricted-account screen is an intermediate loading state.
  useEffect(() => {
    if (connection === 'loading') return holdBootForAccess()
    hideBoot()
  }, [connection])
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    refresh()
    window.addEventListener('offline', enterOffline)
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', visible)
    const timer = setInterval(visible, 30000)
    return () => {
      request.current++
      clearInterval(timer)
      window.removeEventListener('offline', enterOffline)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [user.id])
  if (connection === 'loading') return <main className="narrow"
    style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
    <div role="status" aria-label="Cargando VANT"><BrandLogo size={48} /></div>
  </main>
  if ((connection === 'verified' || connection === 'offline') && user.managedAccess?.required === false) return children
  return <><AccessPage user={user} access={user.managedAccess} connection={connection} refresh={refresh} /><Modals /><Toast /></>
}
