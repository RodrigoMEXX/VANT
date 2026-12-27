import { useState, useSyncExternalStore } from 'react'
import { Section, Row } from './ui.jsx'
import { useStore } from '../store/useStore.js'
import { createAccountPerfRecorder, isStagingAccountPerf } from '../lib/staging-account-perf.js'

// No recorder for production, localhost, or any host other than the existing Staging HTTPS URL.
// The instance lives only in memory so it survives route navigation but not a reload.
const recorder = typeof window !== 'undefined' && isStagingAccountPerf(window.location)
  ? createAccountPerfRecorder(window) : null
let clearOwnerWatch = null
let owner = null
function clear() {
  clearOwnerWatch?.()
  clearOwnerWatch = null
  owner = null
  recorder?.reset()
}
function start(accountId) {
  if (!recorder || !accountId) return
  if (owner && owner !== accountId) clear()
  if (!recorder.start()) return
  owner = accountId
  clearOwnerWatch?.()
  // A switch or sign-out discards the local report. Nothing includes this identifier.
  clearOwnerWatch = useStore.subscribe(state => { if (state.user?.id !== accountId) clear() })
}

function DiagnosticPanel({ accountId }) {
  const state = useSyncExternalStore(recorder.subscribe, recorder.getSnapshot, recorder.getSnapshot)
  const [message, setMessage] = useState('')
  const [showReport, setShowReport] = useState(false)
  const report = JSON.stringify({ version: 1, samples: state.samples }, null, 0)
  const copy = async () => {
    recorder.stop()
    // Stop may finish a last sample, so read the current snapshot, not the prior React render.
    const data = JSON.stringify({ version: 1, samples: recorder.getSnapshot().samples })
    try { await navigator.clipboard.writeText(data); setMessage('Informe copiado. Pégalo en el chat con Alex.') }
    catch { setShowReport(true); setMessage('Mantén pulsado el informe para copiarlo.') }
  }
  return <Section title="QA · Fluidez (temporal)" footer="Solo Staging. Los tiempos se guardan temporalmente en este dispositivo. No se envían datos ni se guardan nombres, rutas privadas o contenidos de solicitudes.">
    <Row icon="timer" title={state.running ? 'Detener diagnóstico' : 'Iniciar diagnóstico'} subtitle={state.running ? `${state.samples.length} regresos registrados · activo` : `${state.samples.length} regresos registrados`}
      onClick={() => { setMessage(''); if (state.running) recorder.stop(); else start(accountId) }} />
    {state.samples.length > 0 && <Row icon="share" title="Copiar informe para Alex" accessory="chevron" onClick={copy} />}
    {state.samples.length > 0 && <Row icon="reset" title="Borrar informe" onClick={() => { clear(); setMessage(''); setShowReport(false) }} />}
    {message && <p role="status" style={{ padding: '8px 16px' }}>{message}</p>}
    {showReport && <textarea aria-label="Informe QA" readOnly value={report} style={{ width: '100%', minHeight: 100, color: 'inherit', background: 'transparent' }} onFocus={e => e.target.select()} />}
  </Section>
}

export default function StagingAccountPerf({ user }) {
  if (!recorder || !user?.id) return null
  return <DiagnosticPanel key={user.id} accountId={user.id} />
}
