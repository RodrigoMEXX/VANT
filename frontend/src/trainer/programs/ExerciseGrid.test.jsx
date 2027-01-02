// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileTrainerProgram } from '../../../../api/trainers/program-compile.js'
import { EXDB } from '../../lib/exercises.js'
import { exerciseNameText } from '../../lib/format.js'
import { DEF, useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import ExerciseGrid from './ExerciseGrid.jsx'
import { setLang } from '../../lib/i18n.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounted = []
function render(props) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<ExerciseGrid exercises={[]} catalogue={[]} {...props} />))
  return host
}
const input = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
})
const clickText = (host, text) => act(() => [...host.querySelectorAll('button')].find(button => button.textContent.includes(text)).click())

function renderPicker() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}

beforeEach(async () => {
  await setLang('es')
  useUI.setState({ sheets: [] })
  useStore.setState({ S: structuredClone(DEF), user: null })
})

afterEach(async () => {
  await setLang('en')
  document.body.innerHTML = ''
  for (const root of mounted.splice(0)) act(() => root.unmount())
})

it('uses English for the exercise grid labels and keeps the exercise data untouched', async () => {
  await setLang('en')
  const row = { id: 'press', name: 'Press banca', kind: 'strength', sets: 3, reps: 8 }
  const onChange = vi.fn()
  const host = render({ exercises: [row], onChange })
  expect(host.querySelector('[aria-label="Exercise spreadsheet"]')).not.toBeNull()
  expect(host.querySelector('th').textContent).toBe('Exercise')
  expect(host.querySelector('[data-field="kind"]').value).toBe('strength')
  expect(host.querySelector('[data-field="kind"] option[value="strength"]').textContent).toBe('Strength')
  expect(host.querySelector('[data-action="select-exercise"]').getAttribute('aria-label')).toBe('Select Press banca')
  expect(host.querySelector('.tr-catalogue-button').textContent).toContain('Search the library')
  expect(host.querySelector('[data-exercise-row="press"] [data-field="name"]').value).toBe('Press banca')
  act(() => host.querySelector('[data-action="select-exercise"]').click())
  expect(host.querySelector('[data-action="create-circuit"]').textContent).toBe('Create circuit')
  act(() => host.querySelector('[data-action="variable-sets"]').click())
  expect(host.querySelector('.tr-variable-heading h3').textContent).toBe('Variable sets · Press banca')
  expect(host.querySelector('[data-action="save-variable-sets"]').textContent).toBe('Save blocks')
  clickText(host.querySelector('.tr-variable-actions'), 'Cancel')
  input(host.querySelector('[data-smart-row] input'), 'QA nonexistent drill X9')
  expect(host.querySelector('.tr-exercise-autocomplete').getAttribute('aria-label')).toBe('Exercise suggestions')
  expect(host.querySelector('.tr-custom-actions').textContent).toContain('Save name only')
  expect(onChange).not.toHaveBeenCalled()
})

it('does not expose missing exercise names in the variable sets panel or accessible row labels', async () => {
  await setLang('en')
  const host = render({ exercises: [{ id: 'unnamed', kind: 'strength', sets: 3, reps: 8 }] })
  expect(host.querySelector('[data-field="kind"]').getAttribute('aria-label')).toBe('Exercise type')
  act(() => host.querySelector('[data-action="select-exercise"]').click())
  act(() => host.querySelector('[data-action="variable-sets"]').click())
  expect(host.querySelector('.tr-variable-heading h3').textContent).toBe('Variable sets')
  expect(host.querySelector('.tr-variable-sets').getAttribute('aria-label')).toBe('Variable sets')
})

it('switches exercise layout without replacing inputs or losing the row selection', () => {
  const onChange = vi.fn()
  const host = render({ exercises: [{ id: 'press', name: 'Press', kind: 'strength', sets: 3, reps: 8 }], onChange })
  const grid = host.querySelector('.tr-exercise-grid')
  const field = host.querySelector('[data-exercise-row="press"] [data-field="reps"]')
  clickText(host, 'Hoja de cálculo')
  expect(grid.dataset.layout).toBe('table')
  act(() => host.querySelector('[data-action="select-exercise"]').click())
  clickText(host, 'Por ejercicio')
  expect(grid.dataset.layout).toBe('fields')
  expect(host.querySelector('[data-exercise-row="press"] [data-field="reps"]')).toBe(field)
  expect(host.querySelector('[data-exercise-row="press"]').dataset.selected).toBe('true')
  input(field, '9')
  expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'press', reps: 9 })])
})

describe('ExerciseGrid reusable creation', () => {
  it('delegates detailed creation and inserts the returned reusable programme row', () => {
    const onChange = vi.fn()
    const onCreateReusable = vi.fn((name, onCreated) => onCreated({
      id: 'row-custom', exerciseId: 'custom-native', name, personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4',
    }))
    const host = render({ onChange, onCreateReusable })
    input(host.querySelector('[data-smart-row] input'), 'Jump special')
    clickText(host, 'Completar ficha')

    expect(onCreateReusable).toHaveBeenCalledWith('Jump special', expect.any(Function))
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({
      id: 'row-custom', exerciseId: 'custom-native', name: 'Jump special', personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4',
    })])
    expect(host.querySelectorAll('[data-smart-row="true"]')).toHaveLength(1)
  })

  it('keeps a quick name-only exercise local and pending', () => {
    const onChange = vi.fn()
    const onCreateReusable = vi.fn()
    const host = render({ onChange, onCreateReusable })
    input(host.querySelector('[data-smart-row] input'), 'Temporary drill')
    clickText(host, 'Guardar solo el nombre')

    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'Temporary drill', pending: true, personal: true })])
    expect(onChange.mock.calls[0][0][0]).not.toHaveProperty('exerciseId')
    expect(onCreateReusable).not.toHaveBeenCalled()
  })

  it('compiles embedded custom metadata even after the reusable source entry is gone', () => {
    const row = {
      id: 'row-custom', exerciseId: 'custom-native', name: 'Jump special', personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4', sets: 3, reps: 6,
    }
    const program = {
      id: 'program-1', name: 'Power', version: 1,
      weeks: [{ id: 'week-1', sessions: [{ id: 'session-1', weekday: 1, slot: 'AM', name: 'Day 1', exercises: [row] }] }],
    }

    const bundle = compileTrainerProgram(program, { trainer: { id: 'trainer-1', name: 'Coach' }, startDate: '2026-11-25' })
    expect(bundle.customExercises).toEqual([expect.objectContaining({
      n: 'Jump special', custom: true, bp: 'legs', eq: 'box', gif: 'https://media.example/jump.mp4',
    })])
    expect(bundle.routines[0].ex[0].id).not.toBe('custom-native')
  })
})

it('keeps the timer with the notes, and suggestions outside the table rows', () => {
  const onChange = vi.fn()
  const row = { id: 'run', name: 'Run', kind: 'running' }
  const host = render({ onChange, exercises: [row] })
  const notes = host.querySelector('[data-exercise-row="run"] .tr-exercise-note')
  const timer = notes.querySelector('[aria-label="Tiempo por repetición"]')
  expect(timer.parentElement).toBe(notes.querySelector('input').parentElement)
  act(() => timer.click())
  expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ trackRepTime: true })])

  const blank = host.querySelector('[data-smart-row] input')
  const search = host.querySelector('[data-smart-row] .tr-catalogue-button')
  expect(blank.parentElement).toBe(search.parentElement)
  input(blank, 'New exercise')
  expect(host.querySelector('.tr-exercise-autocomplete').closest('tr')).toBeNull()
})

describe('ExerciseGrid shared catalogue', () => {
  it('uses the exercise picker filters together to add a catalogue exercise', async () => {
    await setLang('en')
    const onChange = vi.fn()
    const host = render({ onChange, catalogue: EXDB })
    clickText(host, 'Search the library')
    const picker = renderPicker()
    clickText(picker, 'stretching')
    clickText(picker, 'body weight')
    const add = picker.querySelector('button[aria-label^="Add “"]')
    const picked = EXDB.find(exercise => add.getAttribute('aria-label') === `Add “${exerciseNameText(exercise)}”`)
    expect(picked).toMatchObject({ cat: 'stretching', eq: 'body weight' })
    act(() => add.click())
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ exerciseId: picked.id, name: picked.n })])
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('opens the same-muscle picker and replaces the exercise without rewriting its dose', async () => {
    await setLang('en')
    const onChange = vi.fn()
    const row = { id: 'slot', exerciseId: '0025', name: 'Bench press', kind: 'strength', sets: 3, reps: 6, load: 50, note: 'Pause', pending: true }
    const host = render({ onChange, catalogue: EXDB, exercises: [row] })
    act(() => host.querySelector('[aria-label="Find alternatives for Bench press"]').click())
    const picker = renderPicker()
    const sameMuscle = [...picker.querySelectorAll('.chips button')].find(button => button.textContent.includes('Same muscle:'))
    expect(sameMuscle?.classList.contains('on')).toBe(true)
    const replace = picker.querySelector('button[aria-label^="Find alternatives:"]')
    act(() => replace.click())
    const [next] = onChange.mock.calls.at(-1)[0]
    expect(next).toMatchObject({ id: 'slot', kind: 'strength', sets: 3, reps: 6, load: 50, note: 'Pause' })
    expect(next.exerciseId).not.toBe(row.exerciseId)
    expect(next).not.toHaveProperty('pending')
  })
})

it('the coach can approve a catalogue alternative without changing the prescribed dose', () => {
  const onChange = vi.fn()
  const row = { id: 'slot', exerciseId: '0025', name: 'Bench press', kind: 'strength', sets: 3, reps: 6 }
  const host = render({ exercises: [row], catalogue: EXDB, onChange })
  act(() => host.querySelector('[data-action="select-exercise"]').click())
  clickText(host, 'Alternativas para atleta')
  const alternatives = renderPicker()
  clickText(alternatives, 'Agregar alternativa')
  const picker = renderPicker()
  const pick = picker.querySelector('button[aria-label^="Elegir alternativa aprobada:"]')
  const exercise = EXDB.find(entry => pick.getAttribute('aria-label') === `Elegir alternativa aprobada: ${exerciseNameText(entry)}`)
  act(() => pick.click())
  clickText(alternatives, 'Guardar')

  expect(onChange).toHaveBeenCalledWith([{ ...row, approvedAlternatives: [exercise.id] }])
})

it('edits the format from the circuit badge and applies it only to that circuit', () => {
  const first = { id: 'run', name: 'Run', kind: 'running', group: 'c1', groupKind: 'circuit' }
  const second = { id: 'ski', name: 'SkiErg', kind: 'distance', group: 'c1', groupKind: 'circuit' }
  const single = { id: 'squat', name: 'Squat', kind: 'strength' }
  const onChange = vi.fn()
  const host = render({ exercises: [first, second, single], onChange })
  act(() => host.querySelector('.tr-circuit-badge').click())
  const select = host.querySelector('select[aria-label="Formato del circuito"]')
  expect(select).not.toBeNull()
  act(() => {
    select.value = 'tabata'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(onChange.mock.calls.at(-1)[0].map(row => row.circuitFormat)).toEqual(['tabata', 'tabata', undefined])
})

it('configures a one-station EMOM with explicit interval and count', () => {
  let rows = [{ id: 'a', exerciseId: 'a', name: 'A', sets: 3, reps: 8 }]
  let host
  const onChange = next => { rows = next; act(() => root.render(<ExerciseGrid exercises={rows} catalogue={[]} onChange={onChange} />)) }
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<ExerciseGrid exercises={rows} catalogue={[]} onChange={onChange} />))
  act(() => host.querySelector('[data-exercise-row="a"] [data-action="select-exercise"]').click())
  act(() => host.querySelector('[data-action="create-circuit"]').click())
  act(() => host.querySelector('.tr-circuit-badge').click())
  const select = host.querySelector('[aria-label="Formato del circuito"]')
  act(() => { select.value = 'emom'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(rows[0]).toMatchObject({ groupKind: 'circuit', circuitFormat: 'emom', circuitEverySec: 60, circuitIntervalCount: 10 })
  expect(host.querySelector('[aria-label="Número de intervalos EMOM"]')).not.toBeNull()
})
