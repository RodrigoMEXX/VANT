// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import * as apiModule from './api.js'
import { useStudioWatch, studioPollDelay, STUDIO_WAIT_MS } from './use-studio-watch.js'
import { refreshHealthWorkouts } from './use-healthsync-workouts.js'
import { PILOT_HOST } from './connect-sync-pilot.js'

const start = Date.parse('2026-12-29T11:00:00Z')
const workout = { id:'finished', d:'2026-12-29', start, end:start+3600000,
  reportedDurationMin:50, sessionRpe:{value:7}, entries:[{id:'0025', sets:[{done:true,w:60,r:5}]}] }
const record = {id:'receipt', start, end:workout.end, sport:'strength', seconds:3600, kcal:315, avgHr:132}
let host, root, old, latest, rows, hidden, read, status
function Probe({ enabled = true, session = workout }) {
  latest = useStudioWatch(session, enabled)
  return <div>{latest.status}:{latest.watch?.kcal}</div>
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  old = useStore.getState()
  useStore.setState({S:{unit:'kg',workouts:[workout]},user:{id:'qa-account'},config:{healthsync:true}})
  host=document.createElement('div'); document.body.append(host); root=createRoot(host)
  rows=[]; hidden=false; status={connected:true,verifiedAt:100,scopes:['workouts']}
  vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden)
  read=vi.spyOn(apiModule,'api').mockImplementation(async path=>{
    if(path==='/api/healthsync?status=1') return status
    if(path.startsWith('/api/healthsync/workouts?')) return {workouts:rows}
    throw new Error('Unexpected request')
  })
})
afterEach(()=> {
  act(()=>root.unmount()); host.remove()
  useStore.setState({S:old.S,user:old.user,config:old.config})
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals()
})
const mount = () => act(async()=>root.render(<Probe/>))
const advance = ms => act(async()=>vi.advanceTimersByTimeAsync(ms))
const count = () => read.mock.calls.filter(([path])=>path.startsWith('/api/healthsync/workouts?')).length

it('polls automatically until an exact receipt arrives, retaining local workout data and stopping on success', async()=>{
  const saved=structuredClone(useStore.getState().S.workouts)
  await mount()
  expect(host.textContent).toBe('pending:')
  expect(count()).toBe(1)
  rows=[{...record,start:start+180*1000,end:workout.end+180*1000}]
  await advance(3000)
  expect(latest.watch).toBeUndefined()
  rows=[record]
  await advance(3000)
  expect(host.textContent).toBe('ready:315')
  expect(useStore.getState().S.workouts).toEqual(saved)
  const before=count()
  await advance(STUDIO_WAIT_MS)
  expect(count()).toBe(before)
})
it('times out, leaves sharing usable, checks once on retry and respects disconnected scopes', async()=>{
  await mount()
  await advance(STUDIO_WAIT_MS)
  expect(host.textContent).toBe('waiting:')
  const before=count()
  await advance(STUDIO_WAIT_MS)
  expect(count()).toBe(before)
  rows=[record]
  await act(async()=>latest.retry())
  expect(host.textContent).toBe('ready:315')
})
it('does not poll a disconnected or recovery-only connection',async()=>{
  status={connected:true,verifiedAt:100,scopes:['recovery']}
  await mount()
  expect(host.textContent).toBe('idle:')
  await advance(STUDIO_WAIT_MS)
  expect(count()).toBe(1)
})
it('pauses when hidden and performs one fresh read on return',async()=>{
  await mount()
  hidden=true
  await advance(STUDIO_WAIT_MS+1000)
  expect(count()).toBe(1)
  rows=[record]; hidden=false
  await act(async()=>document.dispatchEvent(new Event('visibilitychange')))
  expect(host.textContent).toBe('ready:315')
})
it('accepts verified Actually connection and ignores another account result',async()=>{
  status={actuallyConnected:true,actuallyVerifiedAt:100}
  await mount()
  expect(host.textContent).toBe('pending:')
  let done
  read.mockImplementation(async path=>path.includes('workouts?')?new Promise(resolve=>{done=resolve}):status)
  await advance(3000)
  await act(async()=>useStore.setState({user:null}))
  await act(async()=>done({workouts:[record]}))
  expect(latest.watch).toBeUndefined()
  expect(host.textContent).toBe('idle:')
})
it('receives exact matches from the normal update event',async()=>{
  await mount()
  rows=[record]
  await act(async()=>refreshHealthWorkouts())
  expect(host.textContent).toBe('ready:315')
})
it('bounds the poll delay and uses slower checks later',()=>{
  expect(studioPollDelay(0)).toBe(3000)
  expect(studioPollDelay(45_000)).toBe(10000)
  expect(studioPollDelay(150_000)).toBe(15000)
  expect(studioPollDelay(179_999)).toBe(1)
  expect(studioPollDelay(STUDIO_WAIT_MS)).toBeNull()
})

it.each(['run','hybrid'])('refreshes late %s data through the real canonical polling hook', async sport=>{
  const cardio = {id:'treadmill',n:'Treadmill run',target:{mode:'cardio'},sets:[{done:true,min:30,km:5}]}
  const session = {...workout,entries:sport==='hybrid'?[...workout.entries,cardio]:[cardio]}
  useStore.setState({S:{unit:'kg',workouts:[session]}})
  await act(async()=>root.render(<Probe session={session}/>))
  expect(host.textContent).toBe('pending:')
  rows=[{...record,sport,meters:5000}]
  await advance(3000)
  expect(host.textContent).toBe('ready:315')
  expect(latest.watch).toMatchObject({meters:5000,seconds:3600})
  expect(useStore.getState().S.workouts[0]).toEqual(session)
})

it('observes the first consented Actually workout until the matching receipt arrives', async()=>{
  status={actuallyConnected:true,actuallyVerifiedAt:null}
  await mount()
  expect(host.textContent).toBe('pending:')
  expect(latest.watch).toBeUndefined()
  expect(count()).toBe(1)
  await advance(3000)
  expect(host.textContent).toBe('pending:')
  expect(count()).toBe(2)
  rows=[record]
  await advance(3000)
  expect(host.textContent).toBe('ready:315')
  const before=count()
  await advance(STUDIO_WAIT_MS)
  expect(count()).toBe(before)
})

it('never offers the experimental rescue on a non-staging origin or for HealthySync alone',async()=>{
 status={actuallyConnected:true}
 vi.stubGlobal('location',{hostname:'trainvant.com'})
 await mount();await advance(15_000)
 expect(latest.rescue).toBe(false)
 await act(async()=>root.render(null))
 vi.stubGlobal('location',{hostname:PILOT_HOST})
 status={connected:true,verifiedAt:100,scopes:['workouts']}
 await mount();await advance(15_000)
 expect(latest.rescue).toBe(false)
})
it('keeps the rescue optional and performs a fresh bounded observation after a manual check',async()=>{
 vi.stubGlobal('location',{hostname:PILOT_HOST})
 status={actuallyConnected:true}
 await mount();await advance(5999)
 expect(latest.rescue).toBe(false)
 await advance(1)
 expect(latest.rescue).toBe(true)
 await advance(STUDIO_WAIT_MS)
 expect(latest.status).toBe('waiting')
 await act(async()=>latest.rescueRetry())
 expect(latest.status).toBe('pending')
 rows=[record];await advance(3000)
 expect(latest.status).toBe('ready')
 expect(latest.rescue).toBe(false)
})

it('uses near simultaneous manual starts/stops and reads status only once across rerenders',async()=>{
 status={actuallyConnected:true}
 await mount()
 rows=[{...record,start:start+18000,end:workout.end-15000,seconds:3567}]
 await advance(3000)
 expect(latest.status).toBe('ready')
 expect(latest.watch?.kcal).toBe(315)
 await mount()
 await advance(3000)
 expect(read.mock.calls.filter(([path])=>path==='/api/healthsync?status=1')).toHaveLength(1)
})
it('requires explicit preview-only choice for an ambiguous receipt and clears on owner switch',async()=>{
 status={actuallyConnected:true}
 rows=[record,{...record,id:'second',kcal:450,sport:'hybrid'}]
 // Two compatible receipts prevent automatic association; another sport may also be chosen explicitly.
 rows.push({...record,id:'third',kcal:500})
 await mount()
 expect(latest.status).toBe('choose')
 expect(latest.watch).toBeUndefined()
 expect(latest.candidates.map(r=>r.id)).toEqual(['receipt','second','third'])
 const saved=structuredClone(useStore.getState().S)
 await act(async()=>latest.choose('second'))
 expect(latest.manual).toBe(true)
 expect(latest.watch.kcal).toBe(450)
 expect(useStore.getState().S).toEqual(saved)
 await act(async()=>latest.clearChoice())
 expect(latest.watch).toBeUndefined()
 await act(async()=>latest.choose('third'))
 await act(async()=>useStore.setState({user:null}))
 expect(latest.manual).toBe(false)
 expect(latest.watch).toBeUndefined()
 expect(latest.candidates).toEqual([])
 expect(read.mock.calls.every(([,opts])=>!opts?.method || opts.method==='GET')).toBe(true)
})

it('keeps a manually confirmed real receipt through a transient read failure',async()=>{
 status={actuallyConnected:true}
 rows=[record,{...record,id:'other',kcal:480}]
 await mount()
 await act(async()=>latest.choose('other'))
 const watch=latest.watch
 read.mockImplementation(async path=>{if(path.startsWith('/api/healthsync/workouts?'))throw Error('network');return status})
 await advance(3000)
 expect(latest.watch).toBe(watch)
 expect(latest.manual).toBe(true)
 expect(latest.status).toBe('ready')
})
