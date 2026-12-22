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
vi.mock('../lib/clipboard.js',()=>({copyText:mocks.copy}))
vi.mock('../lib/format.js',()=>({todayISO:()=> '2026-12-02',fmtDate:s=>s}))
vi.mock('../lib/nav.js',()=>({closeThenNav:vi.fn()}))
vi.mock('../lib/use-healthsync-workouts.js',()=>({dayOffset:()=> '2026-11-02',refreshHealthWorkouts:mocks.refresh}))
vi.mock('./ui.jsx',()=>({Button:({children,variant,...props})=><button {...props}>{children}</button>}))
import Wizard from './HealthSyncWizard.jsx'
import {saveGuide,readGuide} from '../lib/healthsync-guide-state.js'
globalThis.IS_REACT_ACT_ENVIRONMENT=true
let host,root,request,close
const props=()=>({close,request,useHealthSync:()=>({data:mocks.data})})
const render=()=>act(async()=>root.render(<Wizard {...props()}/>))
const find=label=>[...host.querySelectorAll('button')].find(x=>x.textContent===label)
const click=label=>act(async()=>{const b=find(label);expect(b).toBeTruthy();b.click()})
beforeEach(()=>{localStorage.clear();mocks.owner='a';mocks.config={};mocks.data={connected:false};request=vi.fn().mockResolvedValue({url:'https://vant.example',token:'TEST_SECRET'});close=vi.fn();host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove()})
it('creates a credential only at explicit consent and copies each value separately',async()=>{await render();await click('Comenzar');await click('Ya instalé HealthySync');await click('Ya lo seleccioné');expect(request).not.toHaveBeenCalled();await click('Aceptar y continuar');expect(request).toHaveBeenCalledWith('/connect','POST',{consent:true,scopes:['workouts','recovery']});await click('Copiar dirección de VANT');await click('Ya pegué la dirección');await click('Copiar código privado');await click('Ya pegué el código');expect(mocks.copy).toHaveBeenCalledWith('TEST_SECRET');expect(readGuide(localStorage,'a').step).toBe('test');expect(JSON.stringify({...localStorage})).not.toContain('TEST_SECRET')})
it('resumes with no credential and requires explicit repair or confirmation',async()=>{mocks.data={connected:true,scopes:['workouts','recovery']};saveGuide(localStorage,'a',{step:'token',baseline:null});await render();expect(find('Ya pegué el código').disabled).toBe(false);expect(request).not.toHaveBeenCalled();await click('Ya pegué el código');expect(host.textContent).toContain('Comprueba la conexión');expect(request).not.toHaveBeenCalled()})
it('a green connection and stale data do not show success; a new usable sync does',async()=>{mocks.data={connected:true,lastSync:10,lastData:9,scopes:['workouts','recovery']};saveGuide(localStorage,'a',{step:'verify',baseline:10,pasted:true});await render();expect(host.textContent).not.toContain('¡Ya estás conectado!');mocks.data={...mocks.data,lastSync:11,verifiedAt:null,metrics:['hrv_sdnn'],workoutCount:1};await render();expect(host.textContent).not.toContain('¡Ya estás conectado!');mocks.data={...mocks.data,verifiedAt:11};await render();expect(host.textContent).toContain('¡Ya estás conectado!');expect(host.textContent).toContain('Sin datos todavía');expect(readGuide(localStorage,'a')).toBeNull();expect(request).not.toHaveBeenCalled()})

it('identifies the source of the workout count and offers to import sleep history', async () => {
  mocks.data = { connected: true, lastSync: 10, lastData: 9, verifiedAt: 10, scopes: ['workouts', 'recovery'], workoutCount: 0 }
  await render()
  expect(host.textContent).toContain('Entrenamientos de Apple Salud')
  expect(host.textContent).toContain('El historial de VANT también incluye sesiones registradas en la app.')
  mocks.data = { ...mocks.data, workoutCount: 2 }
  await render()
  expect(host.textContent).toContain('2 recibidos')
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
