// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import AssignedToday from './AssignedToday.jsx'
import { assignedToday } from '../lib/assigned-today.js'
vi.mock('react-router-dom',()=>({useNavigate:()=>vi.fn()}))
vi.mock('../lib/assigned-today.js',()=>({assignedToday:vi.fn()}))
vi.mock('../lib/supervised.js',async load=>({...await load(),statusAvailableOf:()=>true}))
vi.mock('./ReadinessCard.jsx',()=>({default:()=> <div className="home-status-slot">Status</div>}))
vi.mock('./HealthSync.jsx',()=>({openConnection:vi.fn(),openHealthHistory:vi.fn(),useHealthSyncEnabled:()=>false,useActuallySetupEnabled:()=>false,usePendingHealthGuide:()=>false,useHealthSync:()=>null}))
vi.mock('./HealthSyncFreshnessNotice.jsx',()=>({default:()=>null}))
vi.mock('./SmartSyncNotice.jsx',()=>({SmartSyncNow:()=>null}))
vi.mock('./SmartSyncLegacy.jsx',()=>({SmartSyncNow:()=>null}))
vi.mock('../sheets.jsx',()=>({startFlow:vi.fn(),exitWorkoutEdit:vi.fn(),workoutDetailSheet:vi.fn()}))
let host,root
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);useStore.setState({user:{id:'qa-eda',name:'QA EDA'}})})
afterEach(()=>{act(()=>root.unmount());host.remove()})
const mount=()=>act(()=>root.render(<AssignedToday calendar={<div className="sample-calendar">Calendar</div>}/>))
const order=()=>[...host.children].map(x=>x.className)
describe('VDS supervised Home presentation',()=>{
 it('shows Status, assigned session, calendar and recovery, without changing the start action',()=>{
  const session={ids:['a'],routines:[{id:'a',name:'Assigned QA',ex:[]}]}
  assignedToday.mockReturnValue({kind:'pending',next:session,pending:[session],completed:[]})
  mount()
  expect(order()).toEqual(['home-status-slot','card assigned-today','sample-calendar','card assigned-today-recovery'])
  expect(host.querySelectorAll('.home-status-slot')).toHaveLength(1)
  expect(host.querySelector('.assigned-session-card button')).toBeTruthy()
 })
 it('shows calendar before the rest/no-plan notice and retains the existing recovery panel',()=>{
  assignedToday.mockReturnValue({kind:'rest',pending:[],completed:[]})
  mount()
  expect(order()).toEqual(['home-status-slot','sample-calendar','card assigned-today','card assigned-today-recovery'])
  expect(host.querySelector('.assigned-session-card')).toBeNull()
 })
})
