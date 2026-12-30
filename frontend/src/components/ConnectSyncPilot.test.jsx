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
const start=Date.parse('2026-12-29T17:00:00Z'),end=start+20*60_000
const workout={ id:'workout-1',d:'2026-12-29',start,end,entries:[{id:'0025',sets:[{done:true,w:60,r:5}]}] }
let root,host,rows
beforeEach(()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  vi.useFakeTimers({now:end+5000})
  vi.stubGlobal('location',{hostname:PILOT_HOST})
  vi.spyOn(document,'hidden','get').mockReturnValue(false)
  localStorage.clear(); localStorage.setItem(pilotKey('pilot'),'1')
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
