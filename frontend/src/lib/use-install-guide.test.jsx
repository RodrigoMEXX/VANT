// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import {useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {useInstallGuide} from './use-install-guide.js'
import {OFF_KEY} from './install-guide.js'
let host,root,state
function Harness(props){state=useInstallGuide(props);return <span>{String(state.open)}</span>}
const base={ready:true,native:false,landing:true,route:'/home',manualReady:true}
const mount=async props=>act(async()=>root.render(<Harness {...base} {...props}/>))
const tick=ms=>act(async()=>vi.advanceTimersByTime(ms))
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();localStorage.removeItem(OFF_KEY);useUI.setState({sheets:[]});useStore.setState(s=>({S:{...s.S,active:null}}));vi.spyOn(navigator,'userAgent','get').mockReturnValue('iPhone');vi.spyOn(window,'matchMedia').mockReturnValue({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();localStorage.removeItem(OFF_KEY)})
it('never covers setup, an active workout, a pending readiness claim, or another dialog; opens after all are clear only once this document',async()=>{
  await mount({ready:false,manualReady:false});await tick(6000);expect(state.open).toBe(false)
  // Existing setup and account gates are false until sign-in and mandatory profile setup settle.
  useStore.setState(s=>({S:{...s.S,active:{id:'synthetic-workout'}}}))
  await mount({ready:true});await tick(6000);expect(state.open).toBe(false)
  const priority=document.createElement('span');priority.setAttribute('data-vant-install-guide-priority','');document.body.append(priority)
  useStore.setState(s=>({S:{...s.S,active:null}}));await tick(6000);expect(state.open).toBe(false)
  const modal=document.createElement('div');modal.setAttribute('aria-modal','true');document.body.append(modal);priority.remove()
  await tick(6000);expect(state.open).toBe(false);modal.remove()
  await tick(6000);expect(state.open).toBe(true)
  await act(async()=>state.close(false));await mount({landing:false,route:'/plan'});await mount({landing:true,route:'/home'});await tick(6000);expect(state.open).toBe(false)
  expect(localStorage.getItem(OFF_KEY)).toBeNull()
})
