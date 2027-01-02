// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Link, Routes, Route } from 'react-router-dom'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ assignProgram: vi.fn(), putData: vi.fn() }))
vi.mock('../lib/api.js', () => ({
  api: vi.fn(async (path, options) => {
    if (path === '/api/data' && options?.method === 'PUT') return mocks.putData(JSON.parse(options.body))
    throw new Error('offline')
  }),
  apiBlob: vi.fn(), setRemoteAuth: vi.fn(), beacon: vi.fn(),
}))
vi.mock('../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), assignProgram: mocks.assignProgram }))

import { setLang } from '../lib/i18n.js'
import { applyOps } from '../../../api/trainers/ops.js'
import { compileTrainerProgram } from '../../../api/trainers/program-compile.js'
import { summarize } from '../../../api/trainers/projections.js'
import { buildCompletedWorkout } from '../lib/finish-workout.js'
import { buildSessionEntries } from '../lib/session-start.js'
import Plan from '../views/Plan.jsx'
import Workout from '../views/Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import AssignProgramSheet from './programs/AssignProgramSheet.jsx'
import ProgramEditor from './programs/ProgramEditor.jsx'
import { TrainerWorkspaceRoutes } from './TrainerShell.jsx'
import { createTrainerProgram, publishTrainerProgram } from './programs/model.js'
import { saveTrainerProgram } from './programs/store.js'
import { trainerSummary } from './dashboard/selectors.js'
import { trainerLandingPath } from './workspace.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const roots = []
const render = element => {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); roots.push(root)
  act(() => root.render(<MemoryRouter>{element}</MemoryRouter>))
  return host
}
const click = element => act(() => element.click())

beforeAll(async () => {
  await setLang('es')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-23T12:00:00Z'))
})
afterAll(async () => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  vi.useRealTimers()
  await setLang('en')
})

describe('complete trainer programme flow', () => {
  it('moves a versioned spreadsheet programme into the unchanged athlete plan and back to trainer metrics', async () => {
    expect(trainerLandingPath({ trainers: { on: true, roles: { trainer: true, lead: false } } })).toBe('/trainer/home')

    const draft = createTrainerProgram({ id: 'flow', name: 'Fuerza de prueba', weeks: 2, now: 1 })
    draft.weeks[0].sessions = [
      { id: 'am', weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [
        { id: 'bench-row', exerciseId: '0025', name: 'Press banca', sets: 3, reps: 8 },
        { id: 'custom-row', name: 'Arrastre artesanal', sets: 2, reps: 12, pending: true },
      ] },
      { id: 'pm', weekday: 1, slot: 'PM', name: 'Día 1 PM', exercises: [{ id: 'row-row', exerciseId: '0091', name: 'Remo', sets: 3, reps: 10 }] },
    ]
    draft.weeks[1].sessions = [
      { id: 'week-two', weekday: 3, slot: 'AM', name: 'Día 3 AM', exercises: [{ id: 'squat-row', exerciseId: '0043', name: 'Sentadilla', sets: 4, reps: 6 }] },
    ]
    const trainerState = clone(DEF)
    trainerState.trainerPrograms = {}
    act(() => {
      useStore.setState({ S: trainerState, ready: true, user: { id: 'trainer' }, config: { trainers: { on: true, roles: { trainer: true, lead: false } } } })
      saveTrainerProgram(draft)
    })

    const editor = render(<ProgramEditor programId="flow" />)
    expect([...editor.querySelectorAll('[role="tab"]')].map(tab => tab.textContent.trim())).toEqual(['Semana 1', 'Semana 2'])
    expect([...editor.querySelectorAll('.tr-session-title')].map(node => node.textContent.trim())).toEqual(['Día 1 AM', 'Día 1 PM'])
    expect(editor.textContent).toContain('Ficha pendiente')

    const published = publishTrainerProgram(useStore.getState().S.trainerPrograms.flow, 2)
    act(() => saveTrainerProgram(published))
    expect(published.published.weeks[1].sessions[0].exercises[0].exerciseId).toBe('0043')

    mocks.putData.mockResolvedValue({ rev: 1 })
    mocks.assignProgram.mockResolvedValue({
      ok: true, applied: 1, suggested: 1, skipped: 1,
      results: [
        { memberId: 'ana', name: 'Ana', outcome: 'applied', assignmentId: 'apply-1' },
        { memberId: 'sol', name: 'Sol', outcome: 'suggested', assignmentId: 'suggest-1' },
        { memberId: 'olga', name: 'Olga', outcome: 'skipped', reason: 'level' },
      ],
    })
    const assignment = render(<AssignProgramSheet program={{ id: published.id, name: published.name, version: published.version, weeks: published.published.weeks }} members={[
      { member: { id: 'ana', name: 'Ana' }, levels: { plans: 'apply' } },
      { member: { id: 'sol', name: 'Sol' }, levels: { plans: 'suggest' } },
      { member: { id: 'olga', name: 'Olga' }, levels: { plans: 'off' } },
    ]} />)
    click(assignment.querySelector('[data-member-id="ana"] input'))
    click(assignment.querySelector('[data-member-id="sol"] input'))
    await act(async () => assignment.querySelector('[data-action="assign-program"]').click())
    expect(mocks.putData.mock.calls[0][0].state.trainerPrograms.flow.published.version).toBe(1)
    expect(mocks.putData.mock.invocationCallOrder[0]).toBeLessThan(mocks.assignProgram.mock.invocationCallOrder[0])
    expect(assignment.textContent).toContain('Aplicado directamente')
    expect(assignment.textContent).toContain('Sugerencia enviada')
    expect(mocks.assignProgram).toHaveBeenCalledWith(expect.objectContaining({ memberIds: ['ana', 'sol'], programId: 'flow', version: 1 }))

    const bundle = compileTrainerProgram({ id: published.id, name: published.published.name, version: published.version, weeks: published.published.weeks }, {
      trainer: { id: 'trainer', name: 'Entrenador' }, startDate: '2026-11-23', initialWeek: 1, origin: 'https://gym.example',
    })
    expect(bundle.programme.weeks[0].days[1]).toHaveLength(2)
    expect(bundle.routines.find(routine => routine.origin.sessionId === 'week-two').ex[0].id).toBe('0043')
    expect(bundle.customExercises).toHaveLength(1)
    expect(bundle.customExercises[0].gif).toBeUndefined()

    const athlete = clone(DEF)
    athlete.programmes = {}; athlete.programme = null; athlete.routines = []; athlete.customEx = []; athlete.workouts = []; athlete.week = {}
    applyOps(athlete, [{ op: 'program.install', bundle }], { by: { kind: 'trainer', id: 'trainer', name: 'Entrenador' }, t: Date.now() })
    act(() => useStore.setState({ S: athlete, ready: true, user: { id: 'ana' }, config: {} }))

    const plan = render(<Plan />)
    expect(plan.textContent).toContain('Día 1 AM')
    expect(plan.textContent).toContain('Día 1 PM')
    const workout = render(<Workout />)
    expect(workout.textContent).toContain('Plan de hoy')
    expect(workout.textContent).toContain('Día 1 AM + Día 1 PM')

    const routine = athlete.routines.find(item => item.origin.sessionId === 'am')
    const entries = buildSessionEntries(athlete, routine).map(entry => ({ ...entry, rid: routine.id, sets: entry.sets.map(set => ({ ...set, w: set.w || 0, r: set.r || 8, done: true })) }))
    const completed = buildCompletedWorkout({ id: 'workout-1', d: '2026-11-23', start: Date.parse('2026-11-23T10:00:00Z'), name: routine.name, routineIds: [routine.id], entries }, { end: Date.parse('2026-11-23T11:00:00Z') })
    athlete.workouts.push(completed)
    const row = { member: { id: 'ana', name: 'Ana' }, levels: { metrics: 'view', plans: 'view' }, summary: summarize(athlete, { metrics: 'view', plans: 'view' }, { today: '2026-11-23' }) }
    expect(row.summary.week.done).toBe(1)
    expect(trainerSummary([row])).toMatchObject({ active: 1, recorded: 1, plannedDays: 1 })
  })
})

it('does not carry a discarded scheduling draft into another template route',()=>{
  const make=(id,name)=>({id,schema:1,name,version:0,status:'draft',createdAt:1,updatedAt:1,weeks:[{id:'same-week',sessions:[1,3].map(day=>({id:id+day,weekday:day,slot:'AM',name:name+day,exercises:[]}))}]})
  const S=clone(DEF);S.trainerPrograms={A:make('A','Template A '),B:make('B','Template B ')}
  useStore.setState({S,ready:true,user:{id:'trainer'},config:{trainers:{on:true,roles:{trainer:true,lead:false}}}})
  const host=document.createElement('div');document.body.appendChild(host)
  const root=createRoot(host);roots.push(root)
  const priorConfirm=window.confirm
  const confirm=window.confirm=vi.fn(()=>true)
  try {
    act(()=>root.render(<MemoryRouter initialEntries={['/trainer/programs/A']}>
      <Link to="/trainer/programs/B">Open other template</Link>
      <Routes><Route path="/trainer/*" element={<TrainerWorkspaceRoutes/>}/></Routes>
    </MemoryRouter>))
    const handle=host.querySelector('[data-action="session-order-handle"]')
    act(()=>handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})))
    expect(host.textContent).toContain('Cambios sin guardar')
    click([...host.querySelectorAll('a')].find(a=>a.textContent==='Open other template'))
    expect(confirm).toHaveBeenCalled()
    expect(host.textContent).not.toContain('Cambios sin guardar')
    expect(host.querySelector('[data-session-id="B1"]')).not.toBeNull()
    expect(host.querySelector('[data-session-id="A1"]')).toBeNull()
  } finally {window.confirm=priorConfirm}
})
