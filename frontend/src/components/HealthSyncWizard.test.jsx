// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mocks=vi.hoisted(()=>({owner:'a',config:{},copy:vi.fn().mockResolvedValue(true),data:{connected:false},refresh:vi.fn()}))
vi.mock('../store/useStore.js',()=>{const useStore=fn=>fn({user:{id:mocks.owner},config:mocks.config});useStore.getState=()=>({user:{id:mocks.owner},config:mocks.config});return {useStore}})
vi.mock('../lib/healthsync-freshness.js',()=>({isHealthSyncIPhone:()=>true}))
vi.mock('../lib/mobile.js',()=>({MOBILE:false}))
vi.mock('../lib/api.js',()=>({api:vi.fn().mockResolvedValue({connected:true,verifiedAt:1,scopes:['workouts','recovery']})}))
vi.mock('../lib/i18n.js',()=>({t:s=>s,getLang:()=> 'es'}))
vi.mock('../lib/format.js',()=>({todayISO:()=> '2026-12-02',fmtDate:s=>s}))
vi.mock('../lib/nav.js',()=>({closeThenNav:vi.fn()}))
vi.mock('../lib/use-healthsync-workouts.js',()=>({dayOffset:()=> '2026-11-02',refreshHealthWorkouts:mocks.refresh,readHealthWorkouts:vi.fn().mockResolvedValue([])}))
vi.mock('./ui.jsx',()=>({Button:({children,variant,...props})=><button {...props}>{children}</button>}))
import Wizard from './HealthSyncWizard.jsx'
import { PILOT_HOST, PILOT_DOWNLOAD, pilotKey, shortcutRunUrl } from '../lib/connect-sync-pilot.js'
import {saveGuide,readGuide} from '../lib/healthsync-guide-state.js'
globalThis.IS_REACT_ACT_ENVIRONMENT=true
let host,root,request,close
const props=()=>({close,request,useHealthSync:()=>({data:mocks.data})})
const render=()=>act(async()=>root.render(<Wizard {...props()}/>))
const find=label=>[...host.querySelectorAll('button')].find(x=>x.textContent===label)
const click=label=>act(async()=>{const b=find(label);expect(b).toBeTruthy();b.click()})
beforeEach(()=>{
  localStorage.clear()
  mocks.owner='a'
  mocks.config={}
  mocks.data={connected:false}
  mocks.copy.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText:mocks.copy } })
  request=vi.fn().mockImplementation(async ()=>{
    mocks.data={connected:true,scopes:['workouts','recovery']}
    return {url:'https://vant.example',token:'TEST_SECRET'}
  })
  close=vi.fn()
  host=document.createElement('div')
  document.body.append(host)
  root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove();delete navigator.clipboard})
it('creates a credential only at explicit consent and copies each value separately',async()=>{await render();await click('Comenzar');await click('Continuar');await click('Ya instalé HealthySync');await click('Continuar');await click('Ya lo seleccioné');expect(request).not.toHaveBeenCalled();await click('Aceptar y continuar');expect(request).toHaveBeenCalledWith('/connect','POST',{consent:true,scopes:['workouts','recovery']});await click('Copiar dirección de VANT');await click('Ya pegué la dirección');await click('Copiar código privado');await click('Ya pegué el código');expect(mocks.copy).toHaveBeenCalledWith('TEST_SECRET');expect(readGuide(localStorage,'a').step).toBe('test');expect(JSON.stringify({...localStorage})).not.toContain('TEST_SECRET')})
it('resumes with no credential and requires explicit repair or confirmation',async()=>{mocks.data={connected:true,scopes:['workouts','recovery']};saveGuide(localStorage,'a',{step:'token',baseline:null});await render();expect(find('Ya pegué el código').disabled).toBe(false);expect(request).not.toHaveBeenCalled();await click('Ya pegué el código');expect(host.textContent).toContain('Prueba la configuración');expect(request).not.toHaveBeenCalled()})
it('a green connection and stale data do not show success; a new usable sync does',async()=>{mocks.data={connected:true,lastSync:10,lastData:9,scopes:['workouts','recovery']};saveGuide(localStorage,'a',{step:'verify',baseline:10,pasted:true});await render();expect(host.textContent).not.toContain('Todo listo');mocks.data={...mocks.data,lastSync:11,verifiedAt:null,metrics:['hrv_sdnn'],workoutCount:1};await render();expect(host.textContent).not.toContain('Todo listo');mocks.data={...mocks.data,verifiedAt:11};await render();expect(host.textContent).toContain('Todo listo');expect(host.textContent).toContain('Sin datos todavía');expect(readGuide(localStorage,'a')).toBeNull();expect(request).not.toHaveBeenCalled()})

it('identifies the source of the workout count and offers to import sleep history', async () => {
  mocks.data = { connected: true, lastSync: 10, lastData: 9, verifiedAt: 10, scopes: ['workouts', 'recovery'], workoutCount: 0 }
  await render()
  expect(host.textContent).toContain('Entrenamientos de Apple Salud')
  expect(host.textContent).toContain('El historial de VANT también incluye sesiones registradas en la app.')
  mocks.data = { ...mocks.data, workoutCount: 2 }
  await render()
  expect(host.textContent).toContain('2 disponibles')
  await click('Importar sueño y entrenamientos anteriores')
  expect(host.textContent).toContain('sueño y los entrenamientos')
  expect(request).not.toHaveBeenCalled()
})

it('offers an on-demand guide video without loading it before opening',async()=>{
  await render()
  const details=host.querySelector('[data-healthsync-video]')
  expect(details).not.toBeNull()
  expect(details.querySelector('video')).toBeNull()
  details.open=true
  await act(async()=>details.dispatchEvent(new Event('toggle')))
  const video=details.querySelector('video')
  expect(video?.getAttribute('preload')).toBe('none')
  expect(video?.hasAttribute('controls')).toBe(true)
  expect(video?.getAttribute('src')).toContain('healthsync-guide.mp4')
})


it('does not offer engine or wrapper installation in contextual sync',async()=>{
  mocks.config={smartSync:true,contextualSmartSync:true,healthsync:true}
  mocks.data={connected:true,verifiedAt:10,lastSync:10,lastData:9,scopes:['workouts','recovery']}
  await render()
  expect(host.querySelector('a[href^="shortcuts:"]')).toBeNull()
  expect(host.querySelector('a[href*="icloud.com/shortcuts"]')).toBeNull()
  expect(host.textContent).not.toContain('Set up AutoSync')
  mocks.config={smartSync:true,contextualSmartSync:false,healthsync:true}
  await render()
  expect(host.querySelector('a[href^="shortcuts:"]')).not.toBeNull()
  expect(host.querySelector('a[href*="icloud.com/shortcuts"]')).not.toBeNull()
  mocks.config={smartSync:true,contextualSmartSync:false,healthsync:false}
  await render()
  expect(host.querySelector('a[href^="shortcuts:"]')).toBeNull()
})

it('keeps the saved step without showing paste instructions while status is unavailable', async () => {
  mocks.data = undefined
  saveGuide(localStorage, 'a', { step: 'url', baseline: null })
  await render()
  expect(host.querySelector('h3').textContent).toBe('Copia la dirección de VANT')
  expect(host.textContent).not.toContain('pega la dirección de VANT')
  expect(find('Ya pegué ambos valores')).toBeUndefined()
  expect(request).not.toHaveBeenCalled()
})

it('keeps the private code out of the DOM and separates test acceptance from receipt', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  await render()
  await click('Aceptar y continuar')
  await click('Ya pegué la dirección')
  expect(host.textContent).toContain('En HealthySync, pega tu código en el campo Auth token.')
  expect(host.innerHTML).not.toContain('TEST_SECRET')
  await click('Ya pegué el código')
  await click('Apareció el mensaje verde')
  expect(host.querySelector('h3').textContent).toBe('Prueba aceptada')
  expect(host.textContent).toContain('HealthySync aceptó la configuración')
  expect(host.textContent).not.toContain('Datos recibidos')
})

it('offers explicit reconfiguration when a live code is revoked', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  await render()
  await click('Aceptar y continuar')
  mocks.data = { connected: true, scopes: ['workouts', 'recovery'] }
  await render()
  expect(find('Copiar dirección de VANT')).toBeTruthy()

  mocks.data = { connected: false, disconnected: true, scopes: ['workouts', 'recovery'] }
  await render()
  expect(find('Copiar dirección de VANT')).toBeUndefined()
  expect(find('Revisar consentimiento')).toBeTruthy()
  expect(request).toHaveBeenCalledTimes(1)
  await click('Revisar consentimiento')
  expect(request).toHaveBeenCalledTimes(1)
  await click('Aceptar y continuar')
  expect(request).toHaveBeenCalledTimes(2)
})

it('ignores a usable receipt while status is pending and recovers from a status error', async () => {
  saveGuide(localStorage, 'a', { step: 'verify', baseline: 10, pasted: true })
  const status = { pending: true, data: { connected: true, verifiedAt: 11, lastSync: 11, lastData: 10, scopes: ['activity'] } }
  const draw = () => act(async () => root.render(<Wizard {...props()} useHealthSync={() => status} />))
  await draw()
  expect(host.querySelector('h3').textContent).toBe('Comprobando tu conexión')
  Object.assign(status, { pending: false, error: true })
  await draw()
  expect(find('Reintentar')).toBeTruthy()
  expect(host.textContent).not.toContain('Todo listo')
  Object.assign(status, { error: false })
  await draw()
  expect(host.querySelector('h3').textContent).toBe('Todo listo')
})

it('consents to exactly the selected categories and offers a retry after an issuance error', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  request.mockRejectedValueOnce(new Error('SYNTHETIC_ERROR_DETAIL'))
  await render()
  const categories = [...host.querySelectorAll('input[type="checkbox"]')]
  await act(async () => categories.filter(input => input.checked).forEach(input => input.click()))
  expect(find('Aceptar y continuar').disabled).toBe(true)
  await act(async () => categories[2].click())
  await click('Aceptar y continuar')
  expect(host.querySelector('[role="alert"]').textContent).toContain('Intenta nuevamente')
  expect(host.innerHTML).not.toContain('SYNTHETIC_ERROR_DETAIL')
  await click('Aceptar y continuar')
  expect(request.mock.calls).toEqual(Array(2).fill(['/connect', 'POST', { consent: true, scopes: ['activity'] }]))
  for (const value of ['TEST_SECRET', 'https://vant.example']) {
    expect(host.innerHTML).not.toContain(value)
    expect(JSON.stringify(localStorage)).not.toContain(value)
    expect(location.href).not.toContain(value)
  }
})

it('keeps credentials out of the document when copying is refused', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  await render()
  await click('Aceptar y continuar')
  mocks.copy.mockRejectedValueOnce(new Error('clipboard refused'))
  const execCommand = vi.fn(() => { throw new Error('legacy clipboard unavailable') })
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
  try {
    await click('Copiar dirección de VANT')
    expect(host.querySelector('[role="alert"]').textContent).toContain('No se pudo copiar')
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
    expect(execCommand).not.toHaveBeenCalled()
  } finally {
    document.querySelectorAll('textarea').forEach(element=>element.remove())
    delete document.execCommand
  }
})

it('does not copy from a previous owner’s button after the active account changes', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  await render()
  await click('Aceptar y continuar')
  mocks.owner='b'
  await click('Copiar dirección de VANT')
  expect(mocks.copy).not.toHaveBeenCalled()
  expect(readGuide(localStorage, 'b')).toBeNull()
})

it('labels a later account receipt and distinguishes historical rows after an external rotation', async () => {
  saveGuide(localStorage, 'a', { step: 'verify', baseline: 10, pasted: true })
  const historical = { connected: true, scopes: ['workouts', 'recovery'], workoutCount: 3, metrics: ['hrv_sdnn'], lastSync: 10, lastData: 9 }
  mocks.data = { ...historical, verifiedAt: 10 }
  await render()
  expect(host.querySelector('h3').textContent).toBe('Conexión verificada')
  expect(host.textContent).not.toContain('de esta configuración')
  // External rotation retains account aggregates and clears verification until a usable upload.
  mocks.data = { ...historical, verifiedAt: null }
  await render()
  expect(host.textContent).not.toContain('Todo listo')
  mocks.data = { ...historical, lastSync: 12, verifiedAt: 12, metrics: [...historical.metrics, 'sleep_analysis'] }
  await render()
  expect(host.querySelector('h3').textContent).toBe('Todo listo')
  expect(host.querySelector('[role="status"]').textContent).toBe('Tu cuenta de VANT recibió datos utilizables de Apple Salud.')
  expect(host.textContent).toContain('La lista puede incluir datos importados anteriormente.')
  const rows = [...host.querySelectorAll('.vhs-metrics li')].map(row => row.lastElementChild.textContent)
  expect(rows).toEqual(['✓ 3 disponibles', '✓ Datos disponibles', '○ Sin datos todavía', '✓ Datos disponibles', '○ Sin datos todavía'])
  expect(request).not.toHaveBeenCalled()
})

it('hides live copy actions while a refresh is pending or failed and restores them after retry', async () => {
  saveGuide(localStorage, 'a', { step: 'consent', baseline: null })
  const status = { pending: false, error: false }
  const draw = () => act(async () => root.render(<Wizard {...props()} useHealthSync={() => ({ data: mocks.data, ...status })} />))
  await draw()
  await click('Aceptar y continuar')
  status.pending = true
  await draw()
  expect(find('Copiar dirección de VANT')).toBeUndefined()
  expect(find('Ya pegué la dirección')).toBeUndefined()
  Object.assign(status, { pending: false, error: true })
  await draw()
  expect(find('Copiar dirección de VANT')).toBeUndefined()
  expect(find('Ya pegué la dirección')).toBeUndefined()
  await click('Reintentar')
  Object.assign(status, { error: false })
  await draw()
  await click('Copiar dirección de VANT')
  expect(mocks.copy).toHaveBeenCalledWith('https://vant.example')
  expect(request).toHaveBeenCalledTimes(1)
})

it('shows the Fitness preset only for complete consent, with an actual visual reference',async()=>{
  mocks.data={connected:true,scopes:['workouts','recovery','activity','body','advanced']}
  saveGuide(localStorage,'a',{step:'fitness',baseline:null,pasted:true})
  await render()
  expect(host.textContent).toContain('Elige Fitness (43 tipos)')
  expect(host.querySelector('img[alt="Fitness · 43 types"]')).not.toBeNull()
  expect(request).not.toHaveBeenCalled()
})
it('keeps individual Health Data selection when VANT consent is more limited',async()=>{
  mocks.data={connected:true,scopes:['workouts','recovery']}
  saveGuide(localStorage,'a',{step:'fitness',baseline:null,pasted:true})
  await render()
  expect(host.textContent).toContain('Selecciona manualmente')
  expect(host.textContent).not.toContain('Elige Fitness (43 tipos)')
  expect(request).not.toHaveBeenCalled()
})
it('prioritizes the real last-24-hours button without implying records arrived or recommending historical import',async()=>{
  mocks.data={connected:true,scopes:['workouts','recovery']}
  saveGuide(localStorage,'a',{step:'sync',baseline:null,pasted:true})
  await render()
  const crop=host.querySelector('img[alt="Sync Last 24 Hours"]')
  expect(crop).not.toBeNull()
  expect(crop.closest('details')).not.toBeNull()
  expect(host.querySelector('.vhs-native-preview').textContent).toContain('Sync Last 24 Hours')
  expect(crop.getAttribute('src')).toContain('sync-last-24h.jpg')
  expect(host.querySelector('img[alt="Keep Screen On & Sync"]')).toBeNull()
  expect(host.textContent).not.toContain('Todo listo')
  expect(host.querySelector('img[alt="Ejemplo de conexión verificada"]')).toBeNull()
  expect(request).not.toHaveBeenCalled()
  await click('Comprobar en VANT')
  expect(host.querySelector('img[alt="Ejemplo de conexión verificada"]')).toBeNull()
  mocks.data={...mocks.data,lastSync:11,lastData:10,verifiedAt:11}
  await render()
  const example=host.querySelector('img[alt="Ejemplo de conexión verificada"]')
  expect(example).not.toBeNull()
  expect(example.getAttribute('src')).toContain('verified-connection.jpg')
  expect(example.closest('figure').textContent).toContain('Ejemplo')
  expect(host.textContent).toContain('Importar historial (opcional)')
  expect(request).not.toHaveBeenCalled()
})

it('lets a user explicitly leave a saved welcome step for the existing verified connection, without code rotation', async()=>{
  mocks.data={connected:true,scopes:['workouts','recovery'],lastSync:11,lastData:10,verifiedAt:11}
  saveGuide(localStorage,'a',{step:'open',baseline:null,pasted:false})
  await render()
  expect(host.querySelector('h3').textContent).toBe('Abre HealthySync')
  await click('Administrar conexión existente')
  expect(host.querySelector('h3').textContent).toBe('Conexión con Apple Salud')
  expect(readGuide(localStorage,'a')).toBeNull()
  expect(mocks.copy).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
  await click('Reconfigurar conexión')
  await click('Comenzar');await click('Continuar');await click('Ya instalé HealthySync');await click('Continuar');await click('Ya lo seleccioné')
  expect(request).not.toHaveBeenCalled()
  expect(find('Aceptar y continuar')).toBeTruthy()
})

it('does not offer the verified alternative to an unverified, inactive or unavailable account',async()=>{
  saveGuide(localStorage,'a',{step:'open',baseline:null,pasted:false})
  for(const status of [{connected:true,scopes:['workouts'],lastSync:11,lastData:10,verifiedAt:null},{connected:false,scopes:['workouts'],lastSync:11,lastData:10,verifiedAt:11},undefined]){
    mocks.data=status
    await render()
    expect(find('Administrar conexión existente')).toBeUndefined()
    expect(request).not.toHaveBeenCalled()
  }
})

it('reports unusable authenticated receipts without verifying or creating a new connection', async () => {
  mocks.data={connected:true,scopes:['recovery'],verifiedAt:null,lastData:null,lastSync:null,
    latestRejectedBatch:{submitted:2,discarded:2,reasons:{scope_disabled:1,unsupported_metric:1}}}
  saveGuide(localStorage,'a',{step:'verify',baseline:null,pasted:true})
  await render()
  expect(host.textContent).toContain('VANT recibió registros, pero ninguno fue utilizable')
  expect(host.textContent).toContain('Sync Last 24 Hours')
  expect(host.textContent).toContain('categorías autorizadas')
  expect(host.textContent).not.toContain('Conexión verificada')
  expect(host.textContent).not.toContain('Todo listo')
  expect(request).not.toHaveBeenCalled()
  await click('Volver a comprobar')
  expect(request).not.toHaveBeenCalled()
  mocks.data={...mocks.data,connected:false}
  await render()
  expect(host.textContent).not.toContain('VANT recibió registros, pero ninguno fue utilizable')
  expect(host.textContent).toContain('Conexión inactiva')
})

it('uses the official HealthySync icon and a static illustrated welcome screen',async()=>{
  saveGuide(localStorage,'a',{step:'install',baseline:null,pasted:false})
  await render()
  expect(host.querySelector('img[alt="Icono oficial de HealthySync"]')?.getAttribute('src')).toContain('healthysync-official')
  await click('Ya instalé HealthySync')
  const visual=host.querySelector('.vhs-native-preview')
  expect(visual).not.toBeNull()
  expect(visual.querySelector('button,a,input,[role="button"]')).toBeNull()
  visual.querySelector('.vhs-native-button').click()
  expect(readGuide(localStorage,'a').step).toBe('open')
  await click('Continuar')
  expect(readGuide(localStorage,'a').step).toBe('destination')
})
it('guides scrolling to Select All Topics only within the allowed categories',async()=>{
  mocks.data={connected:true,scopes:['workouts','recovery','activity','body','advanced']}
  saveGuide(localStorage,'a',{step:'access',baseline:null,pasted:true})
  await render()
  expect(host.textContent).toContain('Core o Fitness')
  expect(host.textContent).toContain('desliza hasta')
  await click('Continuar')
  expect(host.textContent).toContain('Select All Topics')
  expect(host.textContent).toContain('selecciónalos individualmente')
  expect(host.querySelector('.vhs-native-preview button')).toBeNull()
  expect(request).not.toHaveBeenCalled()
})
it('provides an actionable failure state after a completed check with no new receipt',async()=>{
  mocks.data={connected:true,scopes:['workouts'],verifiedAt:null,lastData:null,lastSync:null}
  saveGuide(localStorage,'a',{step:'verify',baseline:null,pasted:true})
  await render()
  await click('Volver a comprobar')
  expect(host.querySelector('[data-vhs-result="failure"]')).not.toBeNull()
  expect(host.textContent).toContain('Todavía no recibimos datos')
  expect(host.textContent).toContain('Sync Last 24 Hours')
  expect(host.textContent).not.toContain('Todo listo')
  expect(request).not.toHaveBeenCalled()
})

it('keeps one bottom navigation row with an accessible exit above the instructions',async()=>{
  saveGuide(localStorage,'a',{step:'open',baseline:null,pasted:true})
  await render()
  const footer=host.querySelector('.vhs-guided .vhs-footer')
  expect(footer.querySelector('.vhs-nav')).toBeNull()
  expect(footer.querySelector('button[aria-label="Atrás"]')).not.toBeNull()
  expect(host.querySelector('button[aria-label="Guardar y salir"]')).not.toBeNull()
  expect(host.querySelector('.vhs-native-preview').textContent).not.toContain('Ilustración')
  expect(host.querySelector('.vhs-native-preview').textContent).toContain('Welcome to HealthySync')
  await act(async()=>footer.querySelector('button[aria-label="Atrás"]').click())
  expect(readGuide(localStorage,'a').step).toBe('install')
})

it('prioritizes the real copy card and shows a per-field confirmation without exposing credentials',async()=>{
  saveGuide(localStorage,'a',{step:'consent',baseline:null})
  await render()
  await click('Aceptar y continuar')
  const card=host.querySelector('[data-vhs-secret="url"]')
  expect(card).not.toBeNull()
  expect(card.textContent).toContain('https://')
  expect(card.textContent).toContain('••••')
  expect(card.querySelector('button').textContent).toBe('Copiar dirección de VANT')
  expect(card.textContent).not.toContain('Pulsa el botón para copiar el valor completo.')
  expect(host.querySelector('.vhs-native-preview button')).toBeNull()
  expect(card.compareDocumentPosition(host.querySelector('.vhs-native-preview')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  await click('Copiar dirección de VANT')
  expect(card.dataset.copyState).toBe('ok')
  expect(card.querySelector('[role="status"]').textContent).toContain('Copiado')
  expect(mocks.copy).toHaveBeenCalledWith('https://vant.example')
  expect(readGuide(localStorage,'a').step).toBe('url')
  await click('Ya pegué la dirección')
  const token=host.querySelector('[data-vhs-secret="token"]')
  expect(token.dataset.copyState).toBe('ready')
  expect(token.textContent).toContain('••••')
  expect(token.textContent).not.toContain('Pulsa el botón para copiar el valor completo.')
  await click('Copiar código privado')
  expect(token.dataset.copyState).toBe('ok')
  expect(mocks.copy).toHaveBeenLastCalledWith('TEST_SECRET')
  expect(host.innerHTML).not.toContain('TEST_SECRET')
  expect(host.innerHTML).not.toContain('https://vant.example')
  expect(readGuide(localStorage,'a').step).toBe('token')
})
it('does not carry a delayed copy confirmation into a different field',async()=>{
  saveGuide(localStorage,'a',{step:'consent',baseline:null})
  await render();await click('Aceptar y continuar')
  let complete
  mocks.copy.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve}))
  await click('Copiar dirección de VANT')
  await click('Ya pegué la dirección')
  await act(async()=>complete())
  expect(host.querySelector('[data-vhs-secret="token"]')?.dataset.copyState).toBe('ready')
  expect(host.textContent).not.toContain('Copiado al portapapeles.')
})

it('shows only authorized individual categories in the partial-consent permissions illustration',async()=>{
  mocks.data={connected:true,scopes:['activity']}
  saveGuide(localStorage,'a',{step:'permissions',baseline:null,pasted:true})
  await render()
  const preview=host.querySelector('.vhs-native-preview')
  expect(preview.textContent).toContain('Actividad diaria')
  expect(preview.textContent).toContain('Pasos, calorías activas')
  expect(preview.textContent).not.toMatch(/Select All|Recuperación|Entrenamientos/)
  expect(host.querySelector('img[alt="Permisos de lectura de Apple Salud"]')).toBeNull()
  expect(request).not.toHaveBeenCalled()
})

it('offers the independent pilot only on Staging, without restarting the onboarding or rotating credentials', async () => {
  mocks.config={healthsync:true,contextualSmartSync:true}
  mocks.data={connected:true,verifiedAt:10,lastSync:10,lastData:9,scopes:['workouts']}
  await render()
  expect(host.querySelector('[data-connect-pilot]')).toBeNull()
  vi.stubGlobal('location',{hostname:PILOT_HOST})
  try {
    await render()
    const pilot=host.querySelector('[data-connect-pilot]')
    expect(pilot).toBeTruthy()
    expect(pilot.querySelector('a[download]').getAttribute('href')).toBe(PILOT_DOWNLOAD)
    expect(find('Activar prueba').disabled).toBe(true)
    await act(async()=>pilot.querySelector('input[type=checkbox]').click())
    await click('Activar prueba')
    expect(localStorage.getItem(pilotKey('a'))).toBe('1')
    expect(pilot.querySelector('a[href^="shortcuts:"]')?.getAttribute('href')).toBe(shortcutRunUrl())
    expect(readGuide(localStorage,'a')).toBeNull()
    expect(request).not.toHaveBeenCalled()
    mocks.owner='b'
    await render()
    expect(host.querySelector('a[href^="shortcuts:"]')).toBeNull()
  } finally { vi.unstubAllGlobals() }
})
