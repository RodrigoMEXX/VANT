// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import PersonalRoutineEditor from './PersonalRoutineEditor.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { exercisePicker, confirmSheet } from '../sheets.jsx'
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
