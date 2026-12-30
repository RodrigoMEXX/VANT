// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { PILOT_HOST, pilotKey } from '../lib/connect-sync-pilot.js'
const mock = vi.hoisted(() => ({ store: { user: { id:'pilot' }, config:{healthsync:true}, S:{workouts:[]} }, read:vi.fn(), refresh:vi.fn() }))
vi.mock('../store/useStore.js',()=>({ useStore:Object.assign(fn=>fn(mock.store), {getState:()=>mock.store}) }))
vi.mock('../lib/healthsync-freshness.js',()=>({isHealthSyncIPhone:()=>true}))
vi.mock('../lib/i18n.js',async importOriginal=>({...await importOriginal(),getLang:()=> 'en'}))
vi.mock('../lib/api.js',()=>({api:vi.fn().mockResolvedValue({connected:true,verifiedAt:1,scopes:['workouts']})}))
vi.mock('../lib/use-healthsync-workouts.js',()=>({dayOffset:()=> '2026-12-29',readHealthWorkouts:mock.read,refreshHealthWorkouts:mock.refresh}))
import { WorkoutSyncPilot, ConnectSyncPilot } from './ConnectSyncPilot.jsx'
import { api } from '../lib/api.js'
const start=Date.parse('2026-12-29T17:00:00Z'),end=start+20*60_000
const workout={ id:'workout-1',d:'2026-12-29',start,end,entries:[{id:'0025',sets:[{done:true,w:60,r:5}]}] }
let root,host,rows
beforeEach(()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  vi.useFakeTimers({now:end+5000})
  vi.stubGlobal('location',{hostname:PILOT_HOST})
  vi.spyOn(document,'hidden','get').mockReturnValue(false)
  localStorage.clear(); localStorage.setItem(pilotKey('pilot'),'1'); mock.store.user={id:'pilot'}
  mock.store.S={workouts:[workout],unit:'kg'}
  rows=[]
  mock.read.mockReset().mockImplementation(async()=>rows)
  mock.refresh.mockClear()
  host=document.createElement('div');document.body.append(host);root=createRoot(host)
  host.addEventListener('click',event=>event.preventDefault())
})
afterEach(()=>{
  act(()=>root.unmount());host.remove();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()
})
const paint=component=>act(async()=>root.render(component))
const click=()=>act(async()=>host.querySelector('a[href^="shortcuts:"]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})))
const tick=ms=>act(async()=>vi.advanceTimersByTimeAsync(ms))
it('measures only the matching strength workout, and never launches or polls before the athlete taps',async()=>{
  await paint(<WorkoutSyncPilot session={workout}/>)
  expect(mock.read).not.toHaveBeenCalled()
  rows=[{id:'different',sport:'run',start,end,seconds:1200,kcal:100}]
  await click()
  expect(host.textContent).not.toContain('Workout data detected')
  rows=[...rows,{id:'correct',sport:'strength',start,end,seconds:1200,kcal:135,avgHr:123}]
  await tick(3000)
  expect(host.textContent).toContain('Workout data detected')
  expect(host.textContent).toContain('3.0 s')
  expect(mock.refresh).toHaveBeenCalledTimes(1)
})
it('standalone pilot cannot count old records or an unrelated historical upload', async()=>{
  rows=[{id:'old',sport:'strength',start,end,seconds:1200}]
  await paint(<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />)
  await click()
  rows=[...rows,{id:'past',sport:'run',end:end-86400000,seconds:1200}]
  await tick(3000)
  expect(host.textContent).not.toContain('New recent workout detected')
  rows=[...rows,{id:'fresh',sport:'run',end,seconds:1200}]
  await tick(3000)
  expect(host.textContent).toContain('New recent workout detected')
  expect(host.textContent).toContain('6.0 s')
  expect(mock.refresh).toHaveBeenCalledTimes(1)
})

it('shows watch-end to server and tap to server separately from visual detection',async()=>{
  await paint(<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />)
  expect(host.querySelector('a[href^="shortcuts://x-callback-url/"]')).not.toBeNull()
  await click()
  rows=[{id:'fresh',sport:'run',end,seconds:1200,receivedAt:end+6200}]
  await tick(3000)
  expect(host.textContent).toContain('New recent workout detected')
  expect(host.textContent).toContain('3.0 s')
  expect(host.textContent).toContain('Workout end → server: 6.2 s')
  expect(host.textContent).toContain('Shortcut tap → server: 1.2 s')
})

it('restores an in-flight standalone measurement after the panel remounts, then retains the result', async()=>{
  const panel=<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />
  await paint(panel)
  await click()
  await paint(null)
  rows=[{id:'fresh-after-return',sport:'run',end,seconds:1200,receivedAt:end+6200}]
  await tick(15_000)
  await paint(panel)
  expect(host.textContent).toContain('Workout end → server: 6.2 s')
  expect(host.textContent).toContain('Shortcut tap → server: 1.2 s')
  expect(host.textContent).toContain('15.0 s')
  await paint(null)
  await paint(panel)
  expect(host.textContent).toContain('Shortcut tap → server: 1.2 s')
  expect(host.textContent).toContain('Refresh baseline for next test')
  await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent.includes('Refresh baseline')).click())
  await paint(null)
  await paint(panel)
  expect(host.textContent).not.toContain('Shortcut tap → server')
  expect(host.textContent).toContain('Run test shortcut')
})

it('does not restore a standalone test for a different account or after its expiry',async()=>{
  const panel=<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />
  await paint(panel); await click(); await paint(null)
  mock.store.user={id:'other'}; localStorage.setItem(pilotKey('other'),'1')
  await paint(panel)
  expect(host.textContent).not.toContain('Return to VANT to check')
  await paint(null)
  mock.store.user={id:'pilot'}
  await paint(panel); await click(); await paint(null)
  await tick(31*60_000)
  await paint(panel)
  expect(host.textContent).not.toContain('Still waiting')
  expect(host.textContent).not.toContain('Return to VANT to check')
})

it('renders nothing while the owner is unavailable',async()=>{
  mock.store.user=null
  await paint(<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />)
  expect(host.textContent).toBe('')
})

it('observes a fresh upload silently from any Apple Health source, beyond the manual timeout', async()=>{
  const panel=<ConnectSyncPilot status={{connected:true,verifiedAt:1,scopes:['workouts']}} />
  await paint(panel)
  const button=[...host.querySelectorAll('button')].find(b=>b.textContent.includes('Test background sync'))
  expect(button).toBeTruthy()
  await act(async()=>button.click())
  expect(host.querySelector('a[href^="shortcuts:"]')).toBeNull()
  expect(host.textContent).toContain('Waiting for a new workout')
  await tick(35_000)
  rows=[{id:'late-old',sport:'run',end:end-1000,receivedAt:Date.now()}]
  await tick(5000)
  expect(host.textContent).not.toContain('New recent workout detected')
  await paint(null)
  const finished=Date.now()+1000
  await tick(10_000)
  rows=[...rows,{id:'third-party',source:'Garmin',sport:'run',end:finished,receivedAt:finished+2000}]
  await paint(panel)
  expect(host.textContent).toContain('New recent workout detected')
  expect(host.textContent).toContain('Workout end → server: 2.0 s')
  expect(host.textContent).not.toContain('Shortcut tap → server')
  expect(host.textContent).not.toContain('Already on the server when tapped')
  expect(mock.refresh).toHaveBeenCalledTimes(1)
})

it('does not launch the old shortcut pilot when Actually is connected',async()=>{
 api.mockResolvedValueOnce({connected:true,verifiedAt:1,scopes:['workouts'],actuallyConnected:true})
 await paint(<WorkoutSyncPilot session={workout}/>)
 expect(host.querySelector('a[href^="shortcuts:"]')).toBeNull()
 expect(mock.read).not.toHaveBeenCalled()
})
