// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import Login from './Login.jsx'
import {DEF,useStore} from '../store/useStore.js'
import {api} from '../lib/api.js'
import {setLang} from '../lib/i18n.js'

vi.mock('../lib/api.js',async original=>({...await original(),api:vi.fn(),webauthnOK:()=>true,setRemoteAuth:vi.fn()}))
vi.mock('../store/useUI.js',()=>({useUI:{getState:()=>({toast:vi.fn(),stopRest:vi.fn(),abandonWork:vi.fn(),openSheet:vi.fn()})}}))
vi.mock('../sheets.jsx',()=>({askAddDeviceData:async()=>true,confirmSheet:vi.fn()}))
vi.mock('../lib/demo.js',()=>({DEMO:false,REPO:'https://example.invalid'}))

let host,root
const clone=v=>JSON.parse(JSON.stringify(v))
beforeEach(async()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  localStorage.clear()
  await setLang('en')
  useStore.setState({S:{...clone(DEF),_ts:1},user:null,config:null,ready:true})
  host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(()=>{
  act(()=>root.unmount());host.remove()
  localStorage.clear();useStore.setState({S:clone(DEF),user:null,config:null,ready:false})
})

it('keeps the password button through a real local sign-out without a page reload, even while config is loading',async()=>{
  let finish
  api.mockImplementation(path=>path==='/api/config'?new Promise(r=>{finish=r}):Promise.resolve({ok:true}))
  useStore.getState().setUser({id:'synthetic-a',name:'Athlete'})
  useStore.setState({config:{signed_in:true,password_login:true,allow_guest:false,registration_open:false,
    managed_access:true,adaptive_status_v2:true,coach:{enabled:true},account_benefits:{advanced:true}}})
  await act(async()=>{await useStore.getState().signOut({force:true});root.render(<Login/>)})
  expect(useStore.getState().user).toBeNull()
  expect(typeof finish).toBe('function')
  expect([...host.querySelectorAll('button')].map(b=>b.textContent)).toContain('Sign in with password')
  expect(useStore.getState().config.coach).toBeUndefined()
  expect(useStore.getState().config.adaptive_status_v2).toBeUndefined()
  await act(async()=>{finish({signed_in:false,allow_guest:false,registration_open:false,managed_access:true})})
  expect([...host.querySelectorAll('button')].map(b=>b.textContent)).not.toContain('Sign in with password')
})
