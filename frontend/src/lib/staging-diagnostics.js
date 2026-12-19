import { beginWorkout } from '../sheets.jsx'
import { buildSessionEntry } from './session-start.js'

export function showStagingDiagnostics(store) {
  const controls = window.vantStagingDiagnostic
  if (!controls) return

  const panel = document.createElement('details')
  panel.style.cssText = 'position:fixed;bottom:calc(env(safe-area-inset-bottom) + 64px);right:10px;z-index:10000;max-width:min(360px,92vw);max-height:60vh;overflow:auto;background:#161923;color:white;padding:10px;border:1px solid #777;border-radius:8px;font:14px system-ui'
  const title = document.createElement('summary')
  title.textContent = 'Diagnóstico Staging'
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  panel.append(title, status)
  const modes = { normal: 'Normal', primary: 'Fallo principal', total: 'Fallo total' }
  let message = ''
  const refresh = () => {
    const { S, workoutStorage } = store.getState()
    const worker = navigator.serviceWorker?.controller?.scriptURL
    const version = worker ? (worker.endsWith('/sw-update.js') ? 'B' : 'A') : 'sin activar'
    const active = S.active
    title.textContent = 'Diagnóstico · ' + modes[controls.mode()] + ' · PWA ' + version
    status.textContent = [active ? 'Sesión ' + active.id : 'Sin sesión activa',
      workoutStorage ?? 'Sin error de guardado', message].filter(Boolean).join(' · ')
  }
  const action = (label, run) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'btn'
    button.style.margin = '3px'
    button.textContent = label
    button.addEventListener('click', async () => {
      message = ''
      try { await run() } catch (error) { message = error.message }
      refresh()
    })
    panel.append(button)
  }
  action('Iniciar sesión de prueba', () => {
    const { S, ready } = store.getState()
    if (!ready || S.active || controls.mode() !== 'normal') throw new Error('Termina la sesión anterior y activa el modo normal')
    beginWorkout([], null)
    if (!store.getState().S.active) throw new Error('No se pudo iniciar la sesión')
    store.getState().update(state => {
      const bench = buildSessionEntry(state, '0025', { sets: 2, reps: 8, weight: 42 })
      state.active.entries.push({ id: '0025', ...bench })
    })
  })
  action('Simular fallo principal', () => controls.select('primary'))
  action('Simular fallo total', () => controls.select('total'))
  action('Restablecer y reintentar', () => {
    controls.select('normal')
    message = store.getState().retryWorkoutStorage() ? 'Guardado confirmado' : 'Guardado pendiente'
  })
  action('Reabrir la PWA', () => location.reload())
  action('Instalar actualización B', async () => {
    if (!store.getState().S.active) throw new Error('Inicia una sesión antes de instalar B')
    if (!navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js')) throw new Error('La PWA A debe estar activa')
    localStorage.setItem('vant_qa_worker', 'B')
    await navigator.serviceWorker.register('./sw-update.js', { updateViaCache: 'none' })
    message = 'Actualización solicitada. Espera a que el indicador muestre PWA B.'
  })
  navigator.serviceWorker?.addEventListener('controllerchange', refresh)
  store.subscribe(refresh)
  document.body.append(panel)
  refresh()
}
