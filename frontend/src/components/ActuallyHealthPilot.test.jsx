// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
import {PILOT_HOST} from '../lib/connect-sync-pilot.js'
const mocks=vi.hoisted(()=>({api:vi.fn(),store:{user:{id:'one'},config:{healthsync:true}}}))
vi.mock('../store/useStore.js',()=>({useStore:Object.assign(fn=>fn(mocks.store),{getState:()=>mocks.store})}))
vi.mock('../lib/api.js',()=>({api:mocks.api}))
vi.mock('../lib/i18n.js',async original=>({...await original(),getLang:()=> 'en'}))
vi.mock('../lib/healthsync-freshness.js',()=>({isHealthSyncIPhone:()=>true}))
import {ActuallyHealthPilot} from './ActuallyHealthPilot.jsx'
let root,host
beforeEach(()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true
 vi.stubGlobal('location',{hostname:PILOT_HOST})
 mocks.api.mockReset().mockImplementation(async(path)=>{
  if(path.endsWith('/start'))return {token:'SECRET_TOKEN',url:'https://test.invalid/upload'}
  if(path.endsWith('/observe'))return {active:true,verified:true,observingSince:Date.now(),receipt:null}
  return {active:false}
 })
 host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.unstubAllGlobals()})
it('pilot UI presents separate consent and never renders the secret',async()=>{
 await act(async()=>root.render(<ActuallyHealthPilot/>))
 expect(host.textContent).toContain('Actually Free Health Data')
 expect(host.textContent).not.toContain('SECRET_TOKEN')
 const checkbox=host.querySelector('input[type=checkbox]')
 await act(async()=>checkbox.click())
 await act(async()=>host.querySelector('button[data-start]').click())
 expect(mocks.api.mock.calls.some(([p])=>p.endsWith('/start'))).toBe(true)
 expect(host.textContent).not.toContain('SECRET_TOKEN')
 expect(host.textContent).toContain('Copy authorization')
})
it('is absent on production',async()=>{
 vi.stubGlobal('location',{hostname:'trainvant.com'})
 await act(async()=>root.render(<ActuallyHealthPilot/>))
 expect(host.textContent).toBe('');expect(mocks.api).not.toHaveBeenCalled()
})

it('restores both copy controls from the same active pilot after a remount',async()=>{
 const expiry=Date.now()+45000
 mocks.api.mockImplementation(async(path)=>{
  if(path.endsWith('/credentials'))return {token:'SECRET_TOKEN',url:'https://test.invalid/upload',expiresAt:expiry}
  return {active:true,verified:false,expiresAt:expiry}
 })
 await act(async()=>root.render(<ActuallyHealthPilot/>))
 expect(host.textContent).toContain('Copy webhook URL')
 expect(host.textContent).toContain('Copy authorization')
 expect(host.textContent).not.toContain('SECRET_TOKEN')
 expect(mocks.api.mock.calls.some(([p,options])=>p.endsWith('/credentials')&&options.method==='POST')).toBe(true)
 expect(mocks.api.mock.calls.some(([p])=>p.endsWith('/start'))).toBe(false)
})
