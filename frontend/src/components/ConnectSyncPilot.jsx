import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from '../store/useStore.js'
import { getLang } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import { api } from '../lib/api.js'
import { dayOffset, readHealthWorkouts, refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { workoutDay } from '../lib/history.js'
import { healthActivitySources, matchStrengthWorkouts } from '../lib/healthsync-workouts.js'
import { PILOT_SHORTCUT, PILOT_DOWNLOAD, PILOT_CHANGE, pilotAllowed, pilotKey, shortcutRunUrl, shortcutCallbackUrl, measuredWatch, nextPilotDelay, connectedForPilot, recentWorkoutReceipt, receiptTiming } from '../lib/connect-sync-pilot.js'
import './ConnectSyncPilot.css'

function listen(callback) {
  window.addEventListener(PILOT_CHANGE, callback)
  window.addEventListener('storage', callback)
  return () => { window.removeEventListener(PILOT_CHANGE, callback); window.removeEventListener('storage', callback) }
}
function enabledFor(owner) { try { return !!owner && localStorage.getItem(pilotKey(owner)) === '1' } catch { return false } }
function setEnabled(owner, enabled) {
  try { if (enabled) localStorage.setItem(pilotKey(owner), '1'); else localStorage.removeItem(pilotKey(owner)) } catch { return false }
  window.dispatchEvent(new Event(PILOT_CHANGE))
  return true
}
function usePilot() {
  const owner = useStore(s => s.user?.id)
  const healthsync = useStore(s => s.config?.healthsync === true)
  const allowed = pilotAllowed({ hostname: globalThis.location?.hostname, owner, healthsync, iphone: isHealthSyncIPhone() })
  const enabled = useSyncExternalStore(listen, () => allowed && enabledFor(owner), () => false)
  return { allowed, enabled, owner }
}
function useCopy() {
  const es = /^es(?:-|$)/i.test(getLang() || '')
  return (en, spanish) => es ? spanish : en
}
// At most one active request at a time. Wall time includes any app switching; on a late
// return, observe once more; never infer success from a callback or an unrelated receipt.
function useObservation(check, owner) {
  const [attempt, setAttempt] = useState(null)
  const [result, setResult] = useState(null)
  const aliveOwner = useRef(owner)
  aliveOwner.current = owner
  useEffect(() => {
    if (!attempt || attempt.owner !== owner) return
    let running = false, stopped = false, timer, controller
    const finish = outcome => {
      stopped = true
      clearTimeout(timer)
      if (aliveOwner.current === owner) setResult({ ...outcome, seconds: (Date.now() - attempt.at) / 1000 })
    }
    const poll = async () => {
      clearTimeout(timer)
      if (stopped || running || document.hidden || aliveOwner.current !== owner) return
      running = true
      controller = new AbortController()
      try {
        const matched = await check(controller.signal, attempt)
        if (stopped || controller.signal.aborted) return
        if (matched) { finish({ status:'received', ...(typeof matched === 'object' ? matched : {}) }); refreshHealthWorkouts(); return }
      } catch { if (stopped || controller.signal.aborted) return }
      finally { running = false }
      if (stopped) return
      const delay = nextPilotDelay(Date.now() - attempt.at)
      if (delay === null) finish({ status:'waiting' })
      else timer = setTimeout(poll, delay)
    }
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('focus', poll)
    poll()
    return () => {
      stopped = true
      clearTimeout(timer); controller?.abort()
      document.removeEventListener('visibilitychange', poll); window.removeEventListener('focus', poll)
    }
  }, [attempt, check, owner])
  return {
    attempt: attempt?.owner === owner ? attempt : null,
    result: attempt?.owner === owner ? result : null,
    start(baseline) { setResult(null); setAttempt({ at: Date.now(), baseline, owner }) },
    reset() { setResult(null); setAttempt(null) },
  }
}
function Feedback({ observation, matched = false, standalone = false }) {
  const L = useCopy()
  if (!observation.attempt) return null
  const result = observation.result
  if (result?.status === 'received') return <div role="status" className="connect-pilot-feedback">
    <p>{standalone ? L('New recent workout detected', 'Nuevo entrenamiento reciente detectado') : L('Workout data detected', 'Datos del entrenamiento detectados')} · {result.seconds.toFixed(1)} s{standalone && L(' (tap → detection)', ' (toque → detección)')}</p>
    {standalone && result.multiple && <p>{L('Several new workouts arrived; exact timings are ambiguous.', 'Llegaron varios entrenamientos nuevos; el tiempo individual es ambiguo.')}</p>}
    {standalone && result.timing?.endToServer != null && <>
      <p>{L('Workout end → server', 'Fin del entrenamiento → servidor')}: {result.timing.endToServer.toFixed(1)} s</p>
      <p>{result.timing.tapToServer != null ? <>{L('Shortcut tap → server', 'Toque del atajo → servidor')}: {result.timing.tapToServer.toFixed(1)} s</> : L('Already on the server when tapped.', 'Ya estaba en el servidor al pulsar.')}</p>
    </>}
  </div>
  if (matched) return <p role="status" className="connect-pilot-feedback">{L('Workout data is available', 'Datos del entrenamiento disponibles')}</p>
  if (result?.status === 'waiting') return <p role="status">{L('Still waiting for new data. You can continue.', 'Todavía no llegan datos nuevos. Puedes continuar.')}</p>
  return <p role="status">{L('Return to VANT to check for new data…', 'Regresa a VANT para comprobar si llegaron datos…')}</p>
}
export function ConnectSyncPilot({ status }) {
  const L = useCopy()
  const { allowed, owner, enabled } = usePilot()
  const [confirmedOwner, setConfirmedOwner] = useState(null)
  const confirmedDestination = !!owner && confirmedOwner === owner
  const [error, setError] = useState(false)
  const [baseline, setBaseline] = useState(null)
  const [baselineRetry, setBaselineRetry] = useState(0)
  const eligible = allowed && enabled && connectedForPilot(status)
  useEffect(() => {
    if (!eligible) return
    const controller = new AbortController()
    const day = todayISO()
    readHealthWorkouts({ from: dayOffset(day,-1), through: dayOffset(day,1), signal:controller.signal })
      .then(rows => { if (!controller.signal.aborted) setBaseline({ owner, ids:rows.map(row=>row.id) }) })
      .catch(() => { if (!controller.signal.aborted) setBaseline({ owner, error:true }) })
    return () => controller.abort()
  }, [owner, eligible, baselineRetry])
  const check = useCallback(async (signal, attempt) => {
    const day = todayISO()
    const rows = await readHealthWorkouts({ from: dayOffset(day,-1), through: dayOffset(day,1), signal })
    if (signal.aborted) return false
    const receipt = recentWorkoutReceipt(rows, attempt.baseline, attempt.at, Date.now())
    return receipt.found && { timing:receiptTiming(receipt.record, attempt.at), multiple:!receipt.record }
  }, [])
  const observation = useObservation(check, allowed && enabled && connectedForPilot(status) ? owner : null)
  if (!allowed || !connectedForPilot(status)) return null
  const launch = e => {
    if (observation.attempt && !observation.result) { e.preventDefault(); return }
    observation.start(baseline.ids)
  }
  return <section className="connect-pilot" data-connect-pilot>
    <h4>{PILOT_SHORTCUT}</h4>
    <p>{L('Independent Staging test. Does not replace your current shortcuts.', 'Prueba independiente de Staging. No reemplaza tus atajos actuales.')}</p>
    <a className="btn tinted" href={PILOT_DOWNLOAD} download={PILOT_SHORTCUT + '.shortcut'}>{L('Download test shortcut', 'Descargar atajo de prueba')}</a>
    <p>{L('Open the downloaded file on your iPhone and add it to Shortcuts using the exact name above.', 'Abre el archivo descargado en tu iPhone y agrégalo a Atajos con el nombre exacto de arriba.')}</p>
    {!enabled ? <>
      <label className="connect-pilot-check"><input type="checkbox" checked={confirmedDestination} onChange={e=>setConfirmedOwner(e.target.checked ? owner : null)} />{L('I installed the shortcut and verified HealthySync points to VANT Staging.', 'Ya agregué el atajo y confirmé que HealthySync apunta a VANT Staging.')}</label>
      <button className="btn primary" disabled={!confirmedDestination} onClick={() => setError(!setEnabled(owner, true))}>{L('Activate pilot', 'Activar prueba')}</button>
    </> : <>
      <p className="connect-pilot-feedback">{L('Pilot enabled on this device.', 'Prueba activada en este dispositivo.')}</p>
      {!observation.result && (baseline?.owner === owner && Array.isArray(baseline.ids)
        ? <>
          <a className="btn tinted" href={shortcutRunUrl()} onClick={launch}>{L('Run test shortcut', 'Ejecutar atajo de prueba')}</a>
          <a className="btn plain" href={shortcutCallbackUrl()} onClick={launch}>{L('Test automatic return (experimental)', 'Probar retorno automático (experimental)')}</a>
          <p>{L('If iOS opens Safari, return to the installed VANT app manually.', 'Si iOS abre Safari, vuelve manualmente a la app VANT instalada.')}</p>
        </>
        : baseline?.owner === owner && baseline.error
          ? <button className="btn plain" onClick={()=>setBaselineRetry(n=>n+1)}>{L('Retry loading previous workouts', 'Reintentar lectura de entrenamientos')}</button>
          : <p role="status">{L('Checking existing workouts…','Comprobando entrenamientos existentes…')}</p>)}
      {observation.result && <button className="btn plain" onClick={()=>{observation.reset();setBaseline(null);setBaselineRetry(n=>n+1)}}>{L('Refresh baseline for next test','Actualizar referencia para otra prueba')}</button>}
      <Feedback observation={observation} standalone />
      <p>{L('Finish a new watch workout after this panel is ready. Only a newly received recent workout counts in this test.', 'Finaliza un entrenamiento nuevo del reloj cuando este panel esté listo. Solo cuenta un entrenamiento reciente que aún no estaba recibido.')}</p>
      <button className="btn plain" onClick={() => { setConfirmedOwner(null); observation.reset(); setError(!setEnabled(owner, false)) }}>{L('Disable pilot', 'Desactivar prueba')}</button>
    </>}
    {error && <p role="alert">{L('Device storage unavailable.', 'Almacenamiento del dispositivo no disponible.')}</p>}
  </section>
}
export function WorkoutSyncPilot({ session, watch }) {
  const L = useCopy()
  const { allowed, enabled, owner } = usePilot()
  const [connection, setConnection] = useState(null)
  const day = workoutDay(session)
  useEffect(() => {
    if (!allowed || !enabled) return
    const ctrl = new AbortController()
    api('/api/healthsync?status=1', { signal: ctrl.signal }).then(status => {
      if (!ctrl.signal.aborted) setConnection({ owner, ok: connectedForPilot(status) })
    }).catch(() => { if (!ctrl.signal.aborted) setConnection({ owner, ok:false }) })
    return () => ctrl.abort()
  }, [allowed, enabled, owner])
  const valid = allowed && enabled && connection?.owner === owner && connection.ok && !!day && !!session?.id
  const check = useCallback(async signal => {
    const rows = await readHealthWorkouts({ from:dayOffset(day,-2), through:dayOffset(day,2), signal })
    if (signal.aborted || useStore.getState().user?.id !== owner) return false
    const state = useStore.getState().S
    if (!state.workouts.some(row => row.id === session.id)) return false
    const { health } = healthActivitySources(state, rows)
    const match = matchStrengthWorkouts(state.workouts, health, { reserveExplicitLinks: true }).byWorkout.get(session.id)
    return measuredWatch(match)
  }, [day, owner, session?.id])
  const observation = useObservation(check, valid ? owner : null)
  if (!valid) return null
  if (measuredWatch(watch) && !observation.attempt) return null
  return <div className="connect-pilot-inline" data-workout-sync-pilot>
    {(!observation.attempt || observation.result?.status === 'waiting') && !measuredWatch(watch) &&
      <a className="btn tinted" href={shortcutRunUrl()} onClick={e => {
        if (observation.attempt && !observation.result) { e.preventDefault(); return }
        observation.start(null)
      }}>{L('Import from Apple Watch · test', 'Importar del Apple Watch · prueba')}</a>}
    <Feedback observation={observation} matched={measuredWatch(watch)} />
  </div>
}
