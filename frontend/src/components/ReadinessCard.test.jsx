// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import VantStatus from './VantStatus.jsx'
import ReadinessCard, { readinessPeriod } from './ReadinessCard.jsx'
import { api } from '../lib/api.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import {statusAvailableOf,advancedOf} from '../lib/supervised.js'
import { setLang } from '../lib/i18n.js'

vi.mock('../lib/api.js', async importOriginal => ({ ...await importOriginal(), api: vi.fn() }))

const day = '2026-12-17'
const row = {
  local_date: day, timezone: 'UTC', fused_readiness: 82, final_readiness: 82, revision: 1,
  feedback: null, mode: 'predictive', classification: 'favorable', confidence: 'medium', flags: [],
  missing: ['hrv', 'rhr', 'sleep'], sources: {}, components: {}, resolved_days_7: 5,
}
let host, root, snapshot, claimed, denyWrite
const response = () => ({ current: snapshot, local_date: day, timezone: 'UTC', can_claim: !claimed && !snapshot.feedback && snapshot.fused_readiness !== null })
const mount = (props = {}) => act(async () => root.render(<ReadinessCard {...props} />))
const button = text => [...host.querySelectorAll('button')].find(node => node.textContent === text || node.getAttribute('aria-label') === text)
const click = node => act(async () => node.click())
const auto = () => host.querySelector('dialog[open]')

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(window,'matchMedia').mockReturnValue({matches:false})
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date(day + 'T07:30:00Z'))
  await setLang('en')
  useUI.setState({ sheets: [] })
  useStore.setState(s => ({ user:{id:'synthetic-readiness'}, S: { ...s.S, active: null, reminder: { tz: 'UTC' } }, tourSandbox: false }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  snapshot = { ...row }
  claimed = false
  denyWrite = false
  api.mockReset().mockImplementation(async (path, init) => {
    if (path.includes('/claim')) {
      if (claimed || snapshot.feedback) return { claimed: false }
      claimed = true
      return { claimed: true, snapshot }
    }
    if (path.includes('/feedback')) {
      if (denyWrite) throw new Error('offline')
      const { feedback } = JSON.parse(init.body)
      snapshot = { ...snapshot, feedback, final_readiness: row.fused_readiness + { better: 10, same: 0, worse: -10 }[feedback] }
      return { snapshot }
    }
    if (path.includes('/history')) return { snapshots: [snapshot], summary: { days: 1, valid_days: 1, average: 82 } }
    return response()
  })
})

afterEach(() => {
  act(() => root.unmount())
  useStore.setState({user:null})
  host.remove()
  vi.useRealTimers()
  window.matchMedia.mockRestore()
})

it('automatically offers the same feedback buttons on the fused base; persists and replaces feedback', async () => {
  await mount()
  expect(auto().textContent).toContain('Your readiness today is 82%.')
  await click(button('I feel better'))
  expect(auto()).toBeNull()
  expect(host.textContent).toContain('92 / 100')
  expect(host.textContent).toContain('Adjusted to how you feel')
  await click(button('Edit response'))
  await click(button('I feel worse'))
  await click(button('Edit response'))
  expect(host.textContent).toContain('72 / 100')
  await click(button('Matches how I feel'))
  expect(host.textContent).toContain('82 / 100')
  expect(host.textContent).toContain('Response saved')
})

it('dismisses with Escape, restores focus, and stays dismissed across a fresh mount', async () => {
  await mount()
  button('Not now').focus()
  await act(async () => auto().dispatchEvent(new Event('cancel', { cancelable: true })))
  expect(auto()).toBeNull()
  expect(document.activeElement).toBe(button('Give feedback'))
  expect(api.mock.calls.filter(([path]) => path.includes('/feedback'))).toHaveLength(0)
  await act(async () => { root.unmount(); root = createRoot(host); root.render(<ReadinessCard />) })
  expect(auto()).toBeNull()
})

it('waits for the sheet, workout and deep link guards and offers manual feedback after noon', async () => {
  useUI.setState({ sheets: [{}] })
  useStore.setState(s => ({ S: { ...s.S, active: {} } }))
  await mount({ blocked: true })
  expect(auto()).toBeNull()
  await act(async () => useUI.setState({ sheets: [] }))
  await mount()
  expect(auto()).toBeNull()
  await act(async () => {
    vi.setSystemTime(new Date(day + 'T15:00:00Z'))
    useStore.setState(s => ({ S: { ...s.S, active: null } }))
    window.dispatchEvent(new Event('focus'))
  })
  expect(auto()).toBeNull()
  await click(button('Give feedback'))
  expect(button('I feel better')).toBeDefined()
  expect(api.mock.calls.filter(([path]) => path.includes('/claim'))).toHaveLength(0)
})

it('reaches 06:00 without a reload and presents only after another sheet closes', async () => {
  vi.setSystemTime(new Date(day + 'T05:59:50Z'))
  useUI.setState({ sheets: [{}] })
  await mount()
  expect(auto()).toBeNull()
  await act(async () => vi.advanceTimersByTimeAsync(15_000))
  expect(auto()).toBeNull()
  await act(async () => useUI.setState({ sheets: [] }))
  expect(auto()).not.toBeNull()
})

it('keeps the score and offers a retry when feedback fails; never shows a fallback zero', async () => {
  await mount()
  denyWrite = true
  await click(button('I feel better'))
  expect(host.textContent).toContain('Your response could not be confirmed.')
  expect(host.textContent).toContain('82 / 100')
  expect(host.textContent).not.toContain('Adjusted to how you feel')
  denyWrite = false
  await click(button('I feel better'))
  expect(host.textContent).toContain('92 / 100')
  snapshot = { ...row, final_readiness: null, fused_readiness: null, status: 'stale' }
  await act(async () => window.dispatchEvent(new Event('online')))
  expect(host.textContent).toContain('Recent records are insufficient')
  expect(host.textContent).not.toContain('/ 100')
})

it('shows a valid zero, calculates hour boundaries in the athlete zone, and uses Spanish copy', async () => {
  await setLang('es')
  snapshot = { ...row, final_readiness: 0, fused_readiness: 0, classification: 'low' }
  await mount()
  expect(host.textContent).toContain('0 / 100')
  expect(auto().textContent).toContain('¿Coincide con cómo te sientes?')
  expect(button('Me siento mejor')).toBeDefined()
  expect(readinessPeriod(new Date(day + 'T05:59Z'), 'UTC')).toMatch(/early$/)
  expect(readinessPeriod(new Date(day + 'T06:00Z'), 'UTC')).toMatch(/morning$/)
  expect(readinessPeriod(new Date(day + 'T11:59Z'), 'UTC')).toMatch(/morning$/)
  expect(readinessPeriod(new Date(day + 'T12:00Z'), 'UTC')).toMatch(/late$/)
})

it('renders Sleep and numeric Demand and updates only the Readiness score after feedback', async () => {
  snapshot = { ...snapshot, components: { sleep: 64 } }
  api.mockImplementationOnce(async () => ({ ...response(), demand: { value: 360, max: 600, unit: 'UA' } }))
  await mount({ renderStatus: metrics => <VantStatus metrics={metrics} /> })
  const status = host.querySelector('[aria-label="VANT STATUS"]')
  const value = label => status.querySelector(`[aria-label^="${label},"] .vs-value`).textContent
  expect(value('Readiness')).toBe('82%')
  expect(value('Sleep')).toBe('64%')
  expect(value('Demand')).toBe('36')
  expect(status.querySelector('[aria-label^="Demand,"] .vs-arc').getAttribute('stroke-dasharray')).toBe('60 100')
  await click(button('I feel better'))
  expect(value('Readiness')).toBe('92%')
  expect(value('Sleep')).toBe('64%')
  expect(value('Demand')).toBe('36')
})

it('opens adaptive assessment once with no readiness score and writes a partial explicit answer', async()=>{
  let morning={local_date:day,input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},
    readiness:{score:null,mode:'unavailable',revision:1},pending_questions:['sleep','recovery'],can_claim:true}
  const demand_v2={value:20.37,max:21,unit:'index_0_21',status:'partial',local_date:day,timezone:'UTC'}
  api.mockImplementation(async(path,init)=>{
    if(path.includes('/morning/claim')) {
      morning={...morning,can_claim:false}
      return {claimed:true,morning_v2:morning}
    }
    if(path.includes('/morning?')) {
      const saved=JSON.parse(init.body)
      expect(saved).toEqual({date:day,revision:0,recovery:'well'})
      morning={...morning,input_revision:1,recovery:'well',readiness:{score:75,mode:'subjective',revision:2,confidence:'low'},
        pending_questions:['sleep']}
      return {morning_v2:morning}
    }
    return {...response(),morning_v2:morning,demand_v2}
  })
  await mount({renderStatus:(metrics,notice)=><VantStatus metrics={metrics}>{notice}</VantStatus>})
  expect(auto().textContent).toContain('How much did you sleep last night?')
  await click(button('Skip for today'))
  await click(button('Well'))
  expect(auto().textContent).toContain('All set')
  expect(auto().textContent).toContain('Your status reflects the data available today.')
  expect(auto().textContent).toContain('Readiness being estimated')
  expect(auto().textContent).not.toContain('Subjective estimate')
  await click(button('Go to Home'))
  expect(auto()).toBeNull()
  expect(host.textContent).toContain('75%')
  expect(host.textContent).toContain('20.37')
  const edit=button('Edit morning assessment')
  expect(edit.closest('.vs-card')).not.toBeNull()
  expect(edit.querySelector('[data-icon=pencil]')).not.toBeNull()
  expect(host.textContent).not.toContain('Demand based on available training records.')
  expect(host.textContent).not.toContain('Readiness details')
  await act(async()=>{window.dispatchEvent(new Event('focus'))})
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
  expect(auto()).toBeNull()
  await click(button('Edit morning assessment'))
  expect(auto()).not.toBeNull()
})
it('grants only Status to Free under the scoped flag; authenticated other roles remain excluded',()=>{
  const free={user:{id:'free',managedAccess:{role:'athlete'},accountBenefits:{advanced:false}},config:{adaptive_status_v2:true}}
  expect(statusAvailableOf(free)).toBe(true)
  expect(advancedOf(free)).toBe(false)
  expect(statusAvailableOf({...free,config:{}})).toBe(false)
  expect(statusAvailableOf({...free,user:{...free.user,managedAccess:{role:'coach'}}})).toBe(false)
  expect(statusAvailableOf({...free,user:null})).toBe(false)
})

it('renders a valid Demand from its own frozen timezone/date during a zone change',async()=>{
  vi.setSystemTime(new Date('2026-12-18T23:30:00Z'))
  api.mockImplementation(async()=>({...response(),local_date:'2026-12-18',timezone:'Asia/Tokyo',morning_v2:null,
    demand_v2:{value:13.14,max:21,unit:'index_0_21',status:'partial',local_date:'2026-12-19',timezone:'Asia/Tokyo'}}))
  await mount({renderStatus:(metrics,notice)=><VantStatus metrics={metrics}>{notice}</VantStatus>})
  expect(host.textContent).toContain('13.14')
})

it('offers adaptive assessment at first eligible afternoon load once even after a remount', async()=>{
  vi.setSystemTime(new Date(day+'T16:00:00Z'))
  let morning={local_date:day,input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},
    readiness:{score:null,mode:'unavailable',revision:1},pending_questions:['sleep','recovery'],can_claim:true}
  api.mockImplementation(async(path)=>{
    if(path.includes('/morning/claim')){
      morning={...morning,can_claim:false}
      return {claimed:true,morning_v2:morning}
    }
    return {...response(),morning_v2:morning}
  })
  await mount()
  expect(auto()).not.toBeNull()
  await click(host.querySelector('.morning-header button[aria-label=Close]'))
  await act(async()=>{root.unmount();root=createRoot(host);root.render(<ReadinessCard/>)})
  expect(auto()).toBeNull()
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
})

function delayedAdaptiveClaim(){
  vi.setSystemTime(new Date(day+'T16:00:00Z'))
  let morning={local_date:day,input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},
    readiness:{score:null,mode:'unavailable',revision:1},pending_questions:['sleep','recovery'],can_claim:true}
  let resolveClaim
  api.mockImplementation(async path=>{
    if(path.includes('/morning/claim'))return new Promise(resolve=>{resolveClaim=()=>{
      morning={...morning,can_claim:false}
      resolve({claimed:true,morning_v2:morning})
    }})
    return {...response(),morning_v2:morning}
  })
  return ()=>resolveClaim()
}

it('defers a late adaptive claim response until another visible dialog has closed',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  expect(auto()).toBeNull()
  const unrelated=document.createElement('div')
  unrelated.setAttribute('role','dialog');unrelated.setAttribute('aria-modal','true')
  document.body.append(unrelated)
  try{
    await act(async()=>settle())
    expect(auto()).toBeNull()
    unrelated.remove()
    await act(async()=>vi.advanceTimersByTimeAsync(1000))
    expect(auto()).not.toBeNull()
    expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
  }finally{unrelated.remove()}
})

it('a late adaptive claim cannot reopen a manually opened and dismissed assessment',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  await click(button('Morning assessment'))
  expect(auto()).not.toBeNull()
  await click(host.querySelector('.morning-header button[aria-label=Close]'))
  expect(auto()).toBeNull()
  await act(async()=>settle())
  await act(async()=>vi.advanceTimersByTimeAsync(1000))
  expect(auto()).toBeNull()
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
})

it('a granted adaptive claim waits while a workout is active and opens when it ends',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  await act(async()=>useStore.setState(s=>({S:{...s.S,active:{id:'started'}}})))
  await act(async()=>settle())
  expect(auto()).toBeNull()
  await act(async()=>useStore.setState(s=>({S:{...s.S,active:null}})))
  expect(auto()).not.toBeNull()
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
})

it('a granted response survives Home unmount while an athlete trains and is offered on return',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  await act(async()=>root.unmount())
  await act(async()=>settle())
  root=createRoot(host)
  await mount()
  expect(auto()).not.toBeNull()
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
})

it('an adaptive grant from yesterday never opens after local midnight before the date refresh',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  const unrelated=document.createElement('div')
  unrelated.setAttribute('aria-modal','true');document.body.append(unrelated)
  try{
    await act(async()=>settle())
    expect(auto()).toBeNull()
    // Clock changes but the 15-second period refresh has not fired yet.
    vi.setSystemTime(new Date('2026-12-18T00:00:01Z'))
    unrelated.remove()
    await act(async()=>vi.advanceTimersByTimeAsync(1000))
    expect(auto()).toBeNull()
  }finally{unrelated.remove()}
})

it('clears a pending adaptive claim across sign-out and sign-in even for the same athlete',async()=>{
  const settle=delayedAdaptiveClaim()
  await mount()
  await act(async()=>{root.unmount();useStore.setState({user:null});useStore.setState({user:{id:'synthetic-readiness'}})})
  await act(async()=>settle())
  root=createRoot(host)
  await mount()
  expect(auto()).toBeNull()
  expect(api.mock.calls.filter(([path])=>path.includes('/morning/claim'))).toHaveLength(1)
})

it('gives readiness priority over the optional install guide until a morning prompt is dismissed', async () => {
  await mount()
  expect(auto()).not.toBeNull()
  expect(host.querySelector('[data-vant-install-guide-priority]')).not.toBeNull()
  await click(button('Not now'))
  expect(auto()).toBeNull()
  expect(host.querySelector('[data-vant-install-guide-priority]')).toBeNull()
})

it('refreshes visible readiness for an active Actually sleep grant without waiting for a focus event',async()=>{
 useStore.setState({config:{actually_sleep_active:true}})
 claimed=true
 await mount()
 const reads=()=>api.mock.calls.filter(([path])=>path.startsWith('/api/readiness?')).length
 const before=reads()
 snapshot={...snapshot,revision:2,final_readiness:85}
 await act(async()=>vi.advanceTimersByTimeAsync(60_000))
 expect(reads()).toBeGreaterThan(before)
 expect(host.textContent).toContain('85')
 useStore.setState({config:null})
})

it('actual pencil skips previous manual sleep after a valid sleep-only wearable estimate arrives',async()=>{
 const morning={local_date:day,input_revision:2,sleep_minutes:360,sleep:{value:88,source:'wearable',method:'sleep-duration-estimate',duration_minutes:420},
  readiness:{base:76,score:76,mode:'wearable',revision:3,components:{predictive:72,sleep:88,hrv:null,rhr:null},confidence:'low'},pending_questions:[],can_claim:false}
 api.mockImplementation(async(path,init)=>{
  if(path.includes('/morning?')){
   expect(JSON.parse(init.body)).toEqual({date:day,revision:2,relative_feedback:'same',assessment_revision:3})
   return {morning_v2:{...morning,input_revision:3,relative_feedback:'same'}}
  }
  return {...response(),morning_v2:morning}
 })
 await mount({renderStatus:(metrics,notice)=><VantStatus metrics={metrics}>{notice}</VantStatus>})
 await click(button('Edit morning assessment'))
 expect(auto().querySelector('input[type=range]')).toBeNull()
 expect(auto().textContent).toContain('Matches how I feel')
 expect(auto().textContent).toContain('76%')
 expect(auto().querySelector('[role=progressbar]').getAttribute('aria-valuemax')).toBe('2')
 await click(button('Matches how I feel'))
 expect(api.mock.calls.some(([path])=>path.includes('/morning?'))).toBe(true)
})

it('actual pencil checks fresh readiness before opening so late sleep delivery supersedes cached manual fallback',async()=>{
 useStore.setState({config:{actually_sleep_active:true}})
 const cached={local_date:day,input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},readiness:{score:60,mode:'predictive',revision:1},pending_questions:['sleep','recovery'],can_claim:false}
 const fresh={...cached,sleep:{value:88,source:'wearable',method:'sleep-duration-estimate',duration_minutes:420},readiness:{base:67,score:67,mode:'wearable',revision:2,components:{predictive:60,sleep:88,hrv:null,rhr:null}},pending_questions:['relative']}
 let answer=cached, resolve
 api.mockImplementation(async(path)=>{
  if(path.startsWith('/api/readiness?')&&answer===fresh)return new Promise(r=>resolve=()=>r({...response(),morning_v2:fresh}))
  return {...response(),morning_v2:answer}
 })
 await mount({renderStatus:(metrics,notice)=><VantStatus metrics={metrics}>{notice}</VantStatus>})
 answer=fresh
 await click(button('Morning assessment'))
 expect(auto()).toBeNull()
 expect(resolve).toBeTypeOf('function')
 await act(async()=>resolve())
 expect(auto().querySelector('input[type=range]')).toBeNull()
 expect(auto().textContent).toContain('Matches how I feel')
 expect(auto().textContent).toContain('67%')
 useStore.setState({config:null})
})

it('actual pencil uses absolute recovery if valid imported sleep cannot establish a readiness score',async()=>{
 const morning={local_date:day,input_revision:1,sleep_minutes:360,sleep:{value:88,source:'wearable',method:'sleep-duration-estimate',duration_minutes:420},
  readiness:{base:null,score:null,mode:'unavailable',revision:3,components:{sleep:88}},pending_questions:['recovery'],can_claim:false}
 api.mockImplementation(async()=>({...response(),morning_v2:morning}))
 await mount({renderStatus:(metrics,notice)=><VantStatus metrics={metrics}>{notice}</VantStatus>})
 await click(button('Edit morning assessment'))
 expect(auto().querySelector('input[type=range]')).toBeNull()
 expect(auto().textContent).toContain('How recovered do you feel?')
 expect(auto().textContent).not.toContain('Matches how I feel')
})

it('actual pencil preserves manual fallback when the fresh server response has no valid synced sleep',async()=>{
 const morning={local_date:day,input_revision:1,sleep_minutes:360,sleep:{value:70,source:'manual'},readiness:{score:65,mode:'adaptive',revision:3},pending_questions:['recovery'],can_claim:false}
 api.mockImplementation(async()=>({...response(),morning_v2:morning}))
 await mount()
 await click(button('Edit morning assessment'))
 expect(auto().querySelector('input[type=range]').value).toBe('360')
 expect(auto().textContent).toContain('How much did you sleep last night?')
})

it('actual pencil times out without opening stale questions, then can retry',async()=>{
 vi.useFakeTimers({toFake:['Date','setInterval','clearInterval','setTimeout','clearTimeout']})
 vi.setSystemTime(new Date(day+'T07:30:00Z'))
 const morning={local_date:day,input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},readiness:{score:60,mode:'predictive',revision:1},pending_questions:['sleep','recovery'],can_claim:false}
 let hang=false,signal
 api.mockImplementation(async(path,opts)=>{
  if(hang&&path.startsWith('/api/readiness?')){signal=opts?.signal;return new Promise(()=>{})}
  return {...response(),morning_v2:morning}
 })
 await mount()
 hang=true
 await click(button('Morning assessment'))
 expect(button('Morning assessment').disabled).toBe(true)
 expect(host.textContent).toContain('Checking current readiness…')
 await act(async()=>vi.advanceTimersByTimeAsync(8000))
 expect(signal.aborted).toBe(true)
 expect(auto()).toBeNull()
 expect(button('Morning assessment').disabled).toBe(false)
 expect(host.textContent).toContain('Readiness is temporarily unavailable.')
 hang=false
 await click(button('Morning assessment'))
 expect(auto().textContent).toContain('How much did you sleep last night?')
})
