// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import RoutineEdit from './RoutineEdit.jsx'
import PersonalRoutineEditor from './PersonalRoutineEditor.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { exercisePicker, confirmSheet } from '../sheets.jsx'
import { buildSessionEntries } from '../lib/session-start.js'
import { exOr } from '../lib/exercises.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn(async () => ({})) }))
vi.mock('../sheets.jsx', () => ({ confirmSheet: vi.fn(), exercisePicker: vi.fn(), exConfigSheet: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const click = (el, label) => [...el.querySelectorAll('button')].find(button => button.textContent.trim() === label).click()
const saved = () => useStore.getState().S
const type = (el, label, value) => {
  const input = el.querySelector(`input[aria-label="${label}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
function Path() {
  const location = useLocation()
  return <output>{location.pathname + location.search}</output>
}
const fixture = {
  ...structuredClone(DEF),
  routines: [
    { id: 'prescribed', name: 'Professional', origin: { kind: 'trainer' }, ex: [{ id: '0025', sets: 3, reps: 8 }] },
    { id: 'personal', name: 'Personal', ex: [{ id: '0025', sets: 2, reps: 6 }] },
  ],
  workouts: [{ id: 'history', d: '2026-01-01', start: 100, routineId: 'personal', entries: [] }],
}

it('keeps selection in a draft until Apply, and removing a personal routine keeps its workouts and the prescription', async () => {
  const S = structuredClone(fixture)
  useStore.setState({ S, user: { id: 'athlete', managedAccess: { role: 'athlete', required: false }, accountBenefits: { complementary: true } } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /></MemoryRouter>))
    act(() => click(el, 'Add exercise'))
    const [, picker] = exercisePicker.mock.calls.at(-1)
    act(() => picker.onConfirmSelection([exOr('0025')]))
    expect(saved().routines[1].ex).toHaveLength(1)
    act(() => {
      type(el, 'Sets', '4')
      type(el, 'Reps', '12')
      type(el, 'Load (kg)', '45')
      const select = el.querySelector('select[aria-label="Target RPE (6–10)"]')
      select.value = '8.5'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => click(el, 'Apply changes'))
    expect(saved().routines[1].ex).toHaveLength(2)
    expect(saved().routines[1].ex[0]).toMatchObject({ sets: 4, reps: 12, weight: 45, targetRpe: 8.5 })
    expect(saved().routines[0]).toEqual(S.routines[0])
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor key="delete" id="personal" /></MemoryRouter>))
    act(() => click(el, 'Delete routine'))
    await act(async () => confirmSheet.mock.calls.at(-1)[0].onConfirm())
    expect(saved().routines.map(r => r.id)).toEqual(['prescribed'])
    expect(saved().workouts).toEqual(S.workouts)
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor key="protected" id="prescribed" /></MemoryRouter>))
    expect(el.textContent).toContain('This routine is unavailable.')
    expect(el.textContent).not.toContain('Delete routine')
  } finally { await act(async () => root.unmount()); el.remove() }
})

it('opens the full editor for the exact personal routine', async () => {
  useStore.setState({ S: structuredClone(fixture), user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /><Path /></MemoryRouter>))
    act(() => click(el, 'Open full editor'))
    expect(el.querySelector('output').textContent).toBe('/plan/r/personal?editor=full')
  } finally { await act(async () => root.unmount()); el.remove() }
})

function select(el, label, value) {
  const input = el.querySelector(`select[aria-label="${label}"]`)
  input.value = value
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

it('saves RIR zero without RPE and starts a running session with the exact interval dose', async () => {
  const S = structuredClone(fixture)
  S.routines[1].ex[0].targetRpe = 8
  useStore.setState({ S, user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /></MemoryRouter>))
    act(() => select(el, 'Intensity scale', 'rir'))
    act(() => select(el, 'Target RIR (0–10)', '0'))
    act(() => click(el, 'Add exercise'))
    const [, picker] = exercisePicker.mock.calls.at(-1)
    act(() => picker.onConfirmSelection([exOr('0685')]))
    expect(el.querySelector('select[aria-label="Measure intervals by"]')).toBeTruthy()
    act(() => select(el, 'Measure intervals by', 'distance'))
    const run = el.querySelectorAll('li')[1]
    act(() => {
      type(run, 'Sets', '4')
      type(run, 'Reps', '3')
      type(run, 'Distance (m)', '500')
    })
    act(() => select(run, 'Running target', 'pace'))
    act(() => type(run, 'Pace (min/km)', '4:30'))
    await act(async () => click(el, 'Apply changes'))
    const routine = saved().routines[1]
    expect(routine.ex[0]).toHaveProperty('targetRir', 0)
    expect(routine.ex[0]).not.toHaveProperty('targetRpe')
    expect(routine.ex[1]).toMatchObject({ mode: 'distance', sets: 4, reps: 3, m: 500, pace: '4:30' })
    expect(routine.ex[1]).not.toHaveProperty('sec')
    expect(routine.ex[1]).not.toHaveProperty('targetRpe')
    const [strength, intervals] = buildSessionEntries(saved(), routine)
    expect(strength.target.targetRir).toBe(0)
    expect(intervals.sets).toEqual(Array.from({ length: 4 }, () => ({ m: 500, targetReps: 3, pace: '4:30', done: false })))
    expect(saved().routines[0]).toEqual(S.routines[0])
  } finally { await act(async () => root.unmount()); el.remove() }
})

it('adapts a legacy running entry on edit, saving time and RPE without touching its history', async () => {
  const S = structuredClone(fixture)
  S.routines[1].ex = [{ id: '0685', sets: 1, min: 12, speed: 10 }]
  useStore.setState({ S, user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /></MemoryRouter>))
    expect(el.querySelector('input[aria-label="Time (s)"]').value).toBe('720')
    expect(el.querySelector('input[aria-label="Pace (min/km)"]').value).toBe('6:00')
    expect(saved().routines[1].ex[0]).not.toHaveProperty('quickRun')
    act(() => select(el, 'Running target', 'rpe'))
    act(() => {
      select(el, 'Target RPE (6–10)', '7')
      type(el, 'Time (s)', '90')
      type(el, 'Sets', '2')
      type(el, 'Reps', '5')
    })
    await act(async () => click(el, 'Apply changes'))
    const routine = saved().routines[1]
    expect(routine.ex[0]).toMatchObject({ mode: 'time', sets: 2, reps: 5, sec: 90, targetRpe: 7 })
    expect(routine.ex[0]).not.toHaveProperty('pace')
    expect(routine.ex[0]).not.toHaveProperty('min')
    const [intervals] = buildSessionEntries(saved(), routine)
    expect(intervals.sets).toEqual(Array.from({ length: 2 }, () => ({ sec: 90, targetReps: 5, targetRpe: 7, done: false })))
    expect(saved().workouts).toEqual(S.workouts)
  } finally { await act(async () => root.unmount()); el.remove() }
})

it('reaches the real advanced editor after applying a new routine, without a confirmation sheet', async () => {
  useStore.setState({ S: structuredClone(fixture), user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={['/plan/r/new']}><Routes>
      <Route path="/plan/r/:id" element={<RoutineEdit />} />
    </Routes><Path /></MemoryRouter>))
    act(() => {
      const field = el.querySelector('#personal-routine-name')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Tempo day')
      field.dispatchEvent(new Event('input', { bubbles: true }))
      click(el, 'Add exercise')
    })
    act(() => exercisePicker.mock.calls.at(-1)[1].onConfirmSelection([exOr('0685')]))
    await act(async () => click(el, 'Apply and open full editor'))
    const savedRoutine = saved().routines.find(row => row.name === 'Tempo day')
    expect(el.querySelector('output').textContent).toBe('/plan/r/' + savedRoutine.id + '?editor=full')
    expect(el.querySelector('h1').textContent).toBe('Full routine editor')
    expect(el.textContent).toContain('Routine type')
    expect(confirmSheet.mock.calls.some(([options]) => options.title === 'Apply changes and open full editor?')).toBe(false)
  } finally { await act(async () => root.unmount()); el.remove() }
})

it('uses native cardio duration, rest and RPE fields and carries a planned HR zone into the exact sets', async () => {
  const S = structuredClone(fixture)
  S.routines[1].ex = [{ id: '0685', quickRun: true, prescriptionKind: 'running', mode: 'time', sec: 90, sets: 2, reps: 3, pace: '5:10' }]
  useStore.setState({ S, user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /></MemoryRouter>))
    act(() => select(el, 'Exercise format', 'cardio'))
    expect(el.querySelector('input[aria-label="Duration (min)"]').value).toBe('1.5')
    act(() => {
      type(el, 'Duration (min)', '25')
      type(el, 'Rest (s)', '60')
      select(el, 'Target heart-rate zone', '2')
      select(el, 'Target RPE (6–10)', '7.5')
    })
    await act(async () => click(el, 'Apply changes'))
    const routine = saved().routines[1]
    expect(routine.ex[0]).toMatchObject({
      id: '0685', sets: 2, mode: 'cardio', prescriptionKind: 'cardio', min: 25, speed: 0,
      targetHrZone: 2, targetRpe: 7.5, restSec: 60,
    })
    expect(routine.ex[0]).not.toHaveProperty('pace')
    expect(routine.ex[0]).not.toHaveProperty('reps')
    const [cardio] = buildSessionEntries(saved(), routine)
    expect(cardio.sets).toEqual(Array.from({ length: 2 }, () => ({
      min: 25, speed: 0, targetHrZone: 2, targetRpe: 7.5, restSec: 60, done: false,
    })))
    expect(saved().routines[0]).toEqual(S.routines[0])
    expect(saved().workouts).toEqual(S.workouts)
  } finally { await act(async () => root.unmount()); el.remove() }
})

it.each([
  ['plyometric', { Reps: '6', 'Rest (s)': '45' }, {}, { reps: 6 }, { done: false, restSec: 45 }],
  ['ballistic', { Reps: '4', 'Load (kg)': '12', 'Rest (s)': '0' }, {}, { reps: 4, weight: 12, restOff: true }, { done: false, restSec: 0 }],
  ['isometric', { 'Time (s)': '35', 'Load (kg)': '10' }, { 'Target RPE (6–10)': '7' },
    { sec: 35, weight: 10, targetRpe: 7 }, { sec: 35, w: 10, targetRpe: 7, done: false }],
  ['sprint', { Reps: '4', 'Distance (m)': '75', 'Load (kg)': '5', 'Intensity (%)': '90', 'Velocity loss (%)': '8' }, {},
    { reps: 4, m: 75, weight: 5, intensityPct: 90, velocityLossPct: 8 },
    { targetReps: 4, m: 75, w: 5, intensityPct: 90, velocityLossPct: 8, done: false }],
  ['distance', { 'Distance (m)': '18', 'Load (kg)': '24' }, { 'Target RPE (6–10)': '8.5' },
    { m: 18, weight: 24, targetRpe: 8.5 }, { m: 18, w: 24, targetRpe: 8.5, done: false }],
])('offers %s on a strength exercise and carries its matching dose to the session', async (kind, numbers, selections, plan, row) => {
  const S = structuredClone(fixture)
  useStore.setState({ S, user: { id: 'athlete', managedAccess: { role: 'athlete' }, accountBenefits: {} } })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<MemoryRouter><PersonalRoutineEditor id="personal" /></MemoryRouter>))
    const format = el.querySelector('select[aria-label="Exercise format"]')
    expect([...format.options].map(option => option.value)).toEqual([
      'strength', 'plyometric', 'ballistic', 'isometric', 'sprint', 'running', 'distance', 'cardio',
    ])
    act(() => select(el, 'Exercise format', kind))
    expect(!!el.querySelector('input[aria-label="Reps"]')).toBe(['plyometric', 'ballistic', 'sprint'].includes(kind))
    expect(!!el.querySelector('select[aria-label="Target RPE (6–10)"]')).toBe(['isometric', 'distance'].includes(kind))
    act(() => {
      for (const [label, value] of Object.entries(numbers)) type(el, label, value)
      for (const [label, value] of Object.entries(selections)) select(el, label, value)
    })
    if (kind === 'sprint') act(() => el.querySelector('[role="switch"][aria-label="Track rep times"]').click())
    await act(async () => click(el, 'Apply changes'))
    const routine = saved().routines[1]
    expect(routine.ex[0]).toMatchObject({ prescriptionKind: kind, sets: 2, ...plan })
    expect(saved().routines[0]).toEqual(S.routines[0])
    const [entry] = buildSessionEntries(saved(), routine)
    expect(entry.target).toMatchObject({ prescriptionKind: kind, ...plan })
    expect(entry.sets).toEqual([row, row])
    if (kind === 'sprint') expect(entry.target.trackRepTime).toBe(true)
  } finally { await act(async () => root.unmount()); el.remove() }
})
