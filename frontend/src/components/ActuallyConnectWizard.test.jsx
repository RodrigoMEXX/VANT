// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
const m=vi.hoisted(()=>({store:{user:{id:'one'},config:{actually_healthsync:true}},api:vi.fn(),lang:'en',clipboard:vi.fn(),refresh:vi.fn()}))
vi.mock('../store/useStore.js',()=>({useStore:Object.assign(fn=>fn(m.store),{getState:()=>m.store})}))
vi.mock('../lib/api.js',()=>({api:m.api}))
vi.mock('../lib/i18n.js',()=>({getLang:()=>m.lang,t:s=>s}))
vi.mock('../lib/healthsync-freshness.js',()=>({isHealthSyncIPhone:()=>true}))
vi.mock('../lib/use-healthsync-workouts.js',()=>({refreshHealthWorkouts:m.refresh}))
import ActuallyConnectWizard from './ActuallyConnectWizard.jsx'
let root,host,close,status
const secret='OWNER_SECRET_ABC',url='https://secret.invalid/upload'
const find=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.includes(label))
const click=async label=>{const b=find(label);expect(b).toBeTruthy();await act(async()=>b.click())}
const mount=async()=>act(async()=>root.render(<ActuallyConnectWizard close={close}/>))
beforeEach(()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true
 localStorage.clear();m.store={user:{id:'one'},config:{actually_healthsync:true}};m.lang='en';m.clipboard.mockReset().mockResolvedValue();m.refresh.mockClear()
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:m.clipboard}})
 status={connected:false,verifiedAt:null,lastData:null,lastSync:null,testVerifiedAt:null}
 m.api.mockReset().mockImplementation(async(path)=>{
  if(path.endsWith('/connect')){status={...status,connected:true};return {token:secret,url}}
  if(path.endsWith('/credentials'))return {token:secret,url}
  if(path.endsWith('/disconnect')){status={connected:false};return status}
  return {...status}
 })
 close=vi.fn();host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove()})
it('is feature gated and makes no requests when unavailable',async()=>{
 m.store.config={};await mount();expect(host.textContent).toBe('');expect(m.api).not.toHaveBeenCalled()
})
it('requires explicit consent, copies complete Bearer only, masks credentials and restores the current step without rotating',async()=>{
 await mount();expect(host.textContent).toContain('Install Actually')
 for(let i=0;i<4;i++)await click('Continue')
 expect(host.textContent).toContain('Configure the connection')
 expect(m.api.mock.calls.filter(([p])=>p.endsWith('/connect'))).toHaveLength(0)
 expect(find('Generate credentials').disabled).toBe(true)
 await act(async()=>host.querySelector('input[type=checkbox]').click())
 await click('Generate credentials')
 expect(m.api.mock.calls.filter(([p])=>p.endsWith('/connect'))).toHaveLength(1)
 expect(host.innerHTML).not.toContain(secret);expect(host.innerHTML).not.toContain(url)
 await click('Copy URL');expect(m.clipboard).toHaveBeenCalledWith(url)
 await click('Address pasted')
 expect(find('Copy header')).toBeFalsy();expect(m.clipboard).not.toHaveBeenCalledWith('Authorization')
 await click('Copy value');expect(m.clipboard).toHaveBeenCalledWith('Bearer '+secret)
 expect(JSON.stringify(localStorage)).not.toContain(secret)
 await act(async()=>host.querySelector('[aria-label="Save and exit"]').click());expect(close).toHaveBeenCalledOnce()
 await act(async()=>root.render(null));await mount()
 expect(host.textContent).toContain('Add authorization')
 expect(m.api.mock.calls.filter(([p])=>p.endsWith('/connect'))).toHaveLength(1)
 await click('Copy value');expect(m.clipboard).toHaveBeenCalledWith('Bearer '+secret)
})
it('distinguishes an HTTP 200 test from a workout and supports Spanish waiting and success',async()=>{
 m.lang='es';status={...status,connected:true,testVerifiedAt:5}
 localStorage.setItem('vant.actually.guide.v1.one','6')
 await mount();expect(host.textContent).toContain('Comprueba el destino')
 expect(host.textContent).toContain('Webhook verificado')
 for(let i=0;i<3;i++)await click('Continuar')
 expect(host.textContent).toContain('Esperando entrenamiento')
 expect(host.textContent).not.toContain('Entrenamiento recibido')
 status={...status,verifiedAt:10,lastData:10,lastSync:10}
 await click('Comprobar recepción');expect(host.textContent).toContain('Entrenamiento recibido')
 await click('Finalizar');expect(close).toHaveBeenCalledOnce()
 expect(localStorage.getItem('vant.actually.guide.v1.one')).toBeNull()
})
it('existing connection has management view, and disconnect is explicit',async()=>{
 status={connected:true,verifiedAt:10,lastData:10,lastSync:10}
 await mount();expect(host.textContent).toContain('Workout connection')
 await click('Disconnect');expect(m.api.mock.calls.some(([p])=>p.endsWith('/disconnect'))).toBe(false)
 await click('Revoke connection');expect(m.api.mock.calls.some(([p])=>p.endsWith('/disconnect'))).toBe(true)
})

it('allows the owner to revoke a partially configured grant without finishing or deleting history',async()=>{
 status={...status,connected:true,verifiedAt:10,lastData:10,lastSync:10}
 localStorage.setItem('vant.actually.guide.v1.one','5')
 await mount();expect(host.textContent).toContain('Add authorization')
 await click('Manage connection')
 expect(host.textContent).toContain('Workout connection')
 expect(host.innerHTML).not.toContain(secret)
 await click('Disconnect');expect(m.api.mock.calls.some(([p])=>p.endsWith('/disconnect'))).toBe(false)
 expect(host.textContent).toContain('Previously imported workouts remain')
 await click('Cancel');expect(m.api.mock.calls.some(([p])=>p.endsWith('/disconnect'))).toBe(false)
 await click('Disconnect');await click('Revoke connection')
 expect(m.api.mock.calls.filter(([p])=>p.endsWith('/disconnect'))).toHaveLength(1)
 expect(m.api.mock.calls.some(([,options])=>options?.method==='DELETE')).toBe(false)
 expect(host.textContent).toContain('Install Actually')
 expect(host.innerHTML).not.toContain(secret)
})

it('ignores a previous owner credential response after switching accounts',async()=>{
 const pending={};pending.promise=new Promise(resolve=>{pending.resolve=resolve})
 localStorage.setItem('vant.actually.guide.v1.one','5')
 m.api.mockImplementation(async path=>path.endsWith('/credentials')?pending.promise:{connected:m.store.user.id==='one'})
 await mount();expect(host.textContent).toContain('Add authorization')
 expect(m.api.mock.calls.filter(([p])=>p.endsWith('/credentials'))).toHaveLength(1)
 m.store={user:{id:'two'},config:{actually_healthsync:true}}
 await mount();expect(host.textContent).toContain('Install Actually')
 await act(async()=>pending.resolve({token:secret,url}))
 expect(host.textContent).toContain('Install Actually')
 expect(host.innerHTML).not.toContain(secret);expect(host.innerHTML).not.toContain(url)
 expect(m.clipboard).not.toHaveBeenCalled()
 expect(localStorage.getItem('vant.actually.guide.v1.two')).toBe('0')
})

it('sleep import is opt-in, separate from workouts, with truthful configuration and revocation',async()=>{
 m.store.config.actually_sleep=true
 status={...status,connected:true,hasGrant:true,sleepConsent:false}
 m.api.mockImplementation(async(path,opts)=>{
  if(path.endsWith('/sleep-consent')){status={...status,sleepConsent:JSON.parse(opts.body).consent}; return {...status}}
  return {...status}
 })
 await mount()
 expect(find('Enable sleep import').disabled).toBe(true)
 expect(host.textContent).not.toContain('Sleep is authorized')
 await act(async()=>host.querySelector('input[type=checkbox]').click())
 await click('Enable sleep import')
 expect(m.api).toHaveBeenCalledWith('/api/healthsync/actually/sleep-consent',{method:'POST',body:JSON.stringify({consent:true})})
 expect(host.textContent).toContain('Choose yesterday')
 expect(host.textContent).toContain('Waiting for sleep data')
 expect(host.textContent).toContain('Waiting for workout')
 await click('Revoke sleep permission')
 await click('Stop sleep import')
 expect(m.api).toHaveBeenCalledWith('/api/healthsync/actually/sleep-consent',{method:'POST',body:JSON.stringify({consent:false})})
 expect(find('Enable sleep import').disabled).toBe(true)
 expect(m.api.mock.calls.some(([p])=>p.endsWith('/credentials')||p.endsWith('/disconnect'))).toBe(false)
})
it('does not guide sleep configuration when the feature is disabled, but permits revocation',async()=>{
 m.lang='es';status={...status,connected:true,hasGrant:true,sleepConsent:true}
 await mount()
 expect(host.textContent).toContain('La importación de sueño no está disponible')
 expect(host.textContent).not.toContain('activa Sleep y guarda')
 expect(find('Revocar permiso de sueño')).toBeTruthy()
})

it('shows the real light webhook sheet, masked stacked header and default batch size',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','5');await mount()
 const illustration=host.querySelector('.vac-illustration');expect(illustration.querySelector('[data-appearance="light"]')).toBeTruthy()
 expect(illustration.textContent).toContain('Header values are stored in the iOS Keychain')
 expect(illustration.querySelector('.header-fields').textContent).toContain('Authorization');expect(illustration.querySelector('.header-fields').textContent).toContain('Bearer')
 expect(illustration.textContent).not.toContain(secret);expect(illustration.textContent).not.toContain(url)
 expect(illustration.querySelectorAll('button,input,a')).toHaveLength(0)
})
it('illustrates true Sync tab and its log instead of a nonexistent Sync log tab',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','8');await mount()
 const illustration=host.querySelector('.vac-illustration');expect([...illustration.querySelectorAll('.nav span')].map(e=>e.textContent.replace(/^[^A-Za-z]+/,''))).toEqual(['Sync','Destinations','Export','About'])
 expect(illustration.querySelector('.nav .active').textContent).toContain('Sync');expect(illustration.textContent).toContain('Sync log')
})
it('does not illustrate HTTP 200 when the endpoint has not been verified',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','6');await mount()
 expect(host.querySelector('.vac-illustration').textContent).not.toContain('HTTP 200')
 status={...status,testVerifiedAt:5};await act(async()=>window.dispatchEvent(new Event('focus')))
 expect(host.querySelector('.vac-illustration').textContent).toContain('HTTP 200')
})
it('illustrates enabled Sleep in Send only for a consented connection',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','7');await mount()
 expect(host.querySelector('.vac-illustration [data-healthtype="Sleep"] .toggle.on')).toBeNull()
 status={...status,sleepConsent:true};await act(async()=>window.dispatchEvent(new Event('focus')))
 expect(host.querySelector('.vac-illustration [data-healthtype="Sleep"] .toggle.on')).toBeTruthy()
})

it('matches the physical iPhone draft: prefilled Authorization, Bearer and empty URL',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','4');await mount()
 const illustration=host.querySelector('.vac-illustration')
 expect(illustration.textContent).toContain('https://example.com/health')
 await click('Address pasted')
 expect(host.querySelector('.vhs-content').textContent).toContain('Replace')
 expect(host.querySelector('.vhs-content').textContent).toContain('Authorization')
 expect(host.querySelector('.vac-illustration .header-fields').textContent).toContain('Bearer')
})

it('shows the physical Data types sheet and global selection before destination setup',async()=>{
 await mount();await click('Continue')
 const illustration=host.querySelector('.vac-illustration')
 expect(illustration.textContent).toContain('Data types')
 expect(illustration.querySelectorAll('[data-healthtype]')).toHaveLength(9)
 expect(illustration.querySelectorAll('[data-healthtype] .toggle.on')).toHaveLength(1)
 expect(host.querySelector('.vhs-content').textContent).toContain('About')
})

it('uses the HealthSync guided shell, credential card above a focused native field, and one copy action',async()=>{
 status={...status,connected:true};localStorage.setItem('vant.actually.guide.v1.one','5');await mount()
 expect(host.querySelector('.vhs-guided')).toBeTruthy()
 expect(host.querySelectorAll('.vhs-progress span')).toHaveLength(5)
 expect(host.querySelectorAll('.vhs-copy-card')).toHaveLength(1)
 expect(find('Copy header')).toBeFalsy()
 const copy=host.querySelector('.vhs-copy-card'), visual=host.querySelector('.vac-illustration')
 expect(copy.compareDocumentPosition(visual)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
 expect(visual.querySelector('.focus-value').textContent).toContain('Bearer')
 expect(visual.querySelector('.header-fields').classList.contains('highlight')).toBe(false)
 await click('Copy value');expect(copy.getAttribute('data-copy-state')).toBe('ok')
 expect(m.clipboard).toHaveBeenCalledWith('Bearer '+secret)
 expect(host.querySelector('.vhs-footer-compact')).toBeTruthy()
})

it('shows the animated phone and heart while waiting, and only celebrates actual workout data',async()=>{
 status={...status,connected:true,testVerifiedAt:5}
 localStorage.setItem('vant.actually.guide.v1.one','9');await mount()
 const motion=host.querySelector('[data-vhs-sync="waiting"]')
 expect(motion).toBeTruthy()
 expect(motion.querySelector('.vhs-sync-heart')).toBeTruthy()
 expect(motion.querySelector('.vhs-sync-orbit')).toBeTruthy()
 expect(host.querySelector('[data-vhs-result="success"]')).toBeNull()
 await click('Check receipt')
 expect(host.querySelector('[data-vhs-result="failure"]')).toBeTruthy()
 status={...status,verifiedAt:10,lastData:10,lastSync:10}
 await click('Check receipt')
 expect(host.querySelector('[data-vhs-result="success"]')).toBeTruthy()
 expect(host.querySelector('[data-vhs-sync="waiting"]')).toBeNull()
})
