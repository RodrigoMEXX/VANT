// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const nativeSheet = vi.hoisted(() => ({ customExSheet: vi.fn(), exerciseDetailSheet: vi.fn() }))

vi.mock('../../lib/api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }), setRemoteAuth: vi.fn() }))
vi.mock('../../lib/exercises.js', async importOriginal => {
  const actual = await importOriginal()
  const catalogue = [
    { id: 'bench', n: 'press banca con barra', bp: 'chest', eq: 'barbell', gif: 'bench.mp4' },
    { id: 'row', n: 'remo sentado', bp: 'back', eq: 'cable' },
    { id: 'plank', n: 'front plank', bp: 'waist', eq: 'body weight', hd: true },
  ]
  return {
    ...actual,
    allExercises: state => [...(state?.customEx || []), ...catalogue],
    searchExercises: (list, query) => list.filter(ex => (ex.n || '').toLowerCase().includes(query.toLowerCase())),
  }
})
vi.mock('../../sheets.jsx', () => nativeSheet)

import { setLang } from '../../lib/i18n.js'
import ProgramEditor from './ProgramEditor.jsx'
import { copyExerciseRows, reorderExerciseBlock } from './ExerciseGrid.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
beforeEach(async () => { await setLang('es') })
afterEach(async () => { await setLang('en') })
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []

const initialProgram = () => ({
  id: 'p1', schema: 1, name: 'Fuerza completa', version: 0, status: 'draft', createdAt: 1, updatedAt: 1,
  weeks: [
    {
      id: 'w1', sessions: [
        {
          id: 'am', weekday: 1, slot: 'AM', name: 'Día 1 AM',
          exercises: [
            { id: 'e1', exerciseId: 'bench', name: 'Press banca', sets: 3, reps: 8, video: 'bench.mp4' },
            { id: 'e2', name: 'Mi ejercicio', sets: 2, reps: 12, pending: true },
          ],
        },
        { id: 'pm', weekday: 1, slot: 'PM', name: 'Día 1 PM', exercises: [] },
      ],
    },
    { id: 'w2', sessions: [{ id: 'd2', weekday: 3, slot: 'AM', name: 'Día 3 AM', exercises: [] }] },
  ],
})

function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<MemoryRouter><ProgramEditor programId="p1" /></MemoryRouter>))
  return host
}

const input = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
})
const key = (element, value, options = {}) => act(() => {
  element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...options }))
})
const click = element => act(() => element.click())

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  window.confirm = vi.fn(() => true)
  nativeSheet.customExSheet.mockReset()
  nativeSheet.exerciseDetailSheet.mockReset()
  const S = clone(DEF)
  S.trainerPrograms = { p1: initialProgram() }
  useStore.setState({ S, user: null, ready: true })
})
afterEach(() => {
  for (const root of mounted.splice(0)) act(() => root.unmount())
  vi.restoreAllMocks()
})

describe('ProgramEditor', () => {
  it('uses the selected English language in the template editor and client preview without renaming stored data', async () => {
    await setLang('en')
    const host = mount()
    expect(host.querySelector('[aria-label="Programme name"]').value).toBe('Fuerza completa')
    expect(host.querySelector('[data-action="toggle-preview"]').textContent).toBe('Client view')
    expect(host.querySelector('[data-action="publish-program"]').textContent).toBe('Publish')
    expect(host.querySelector('[data-action="open-assignment"]').textContent).toBe('Assign')
    expect(host.querySelector('.tr-template-empty-day').textContent).toContain('Tuesday')
    expect(host.querySelector('.tr-template-empty-day').textContent).toContain('No sessions')
    click(host.querySelector('[data-action="toggle-preview"]'))
    const preview = host.querySelector('.tr-athlete-preview')
    expect(preview.textContent).toContain('Client view')
    expect(preview.textContent).toContain('Week 1')
    expect(preview.textContent).toContain('Press banca')
    expect(preview.textContent).toContain('Load')
    expect(useStore.getState().S.trainerPrograms.p1.name).toBe('Fuerza completa')
  })
  it('shows and saves the readiness toggle state', () => {
    const host = mount()
    const toggle = () => host.querySelector('.tr-readiness-toggle')
    expect(toggle().textContent).toContain('Desactivado')
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    click(toggle())
    expect(toggle().textContent).toContain('✓ Activado')
    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].allowReadinessAdaptation).toBe(true)
    click(toggle())
    expect(toggle().textContent).toContain('Desactivado')
  })
  it('preserves spaces while typing exercise notes and when the editor rerenders', () => {
    const host = mount()
    const note = () => host.querySelector('[data-exercise-row="e1"] [data-field="note"]')
    input(note(), 'Hola')
    input(note(), 'Hola ')
    expect(note().value).toBe('Hola ')
    input(note(), 'Hola como ')
    expect(note().value).toBe('Hola como ')
    input(note(), 'Hola como estas')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0].note).toBe('Hola como estas')
  })

  it('keeps the reusable custom exercise metadata when selected from autocomplete', () => {
    const personal = { id: 'custom-sled', n: 'Sprint con trineo', bp: 'upper legs', eq: 'sled machine', custom: true }
    useStore.setState(state => ({ S: { ...state.S, customEx: [personal] } }))
    const host = mount()
    const field = host.querySelector('[data-smart-row] input')
    input(field, 'trineo')
    key(field, 'ArrowDown')
    key(field, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.at(-1)).toMatchObject({
      exerciseId: 'custom-sled', kind: 'sprint', personal: true, equipment: 'sled machine',
    })
  })

  it('detects an isometric exercise when it is picked from the catalogue', () => {
    const host = mount()
    input(host.querySelector('[data-smart-row] input'), 'plank')
    key(host.querySelector('[data-smart-row] input'), 'ArrowDown')
    key(host.querySelector('[data-smart-row] input'), 'Enter')
    const row = [...host.querySelectorAll('[data-exercise-row]')].at(-1)
    expect(row.querySelector('[data-field="kind"]').value).toBe('isometric')
    expect(row.querySelector('[data-field="duration"]')).not.toBeNull()
    expect(row.querySelector('[data-field="reps"]')).toBeNull()
  })

  it('names a programme and schedules separate AM and PM sessions on the same day', () => {
    const host = mount()
    input(host.querySelector('[aria-label="Nombre del programa"]'), 'Fuerza y velocidad')
    click(host.querySelector('.tr-add-session'))
    const newSession = [...host.querySelectorAll('[data-session-id]')].at(-1)
    const set = (field, value) => act(() => {
      field.value = value
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
    set(newSession.querySelector('[data-field="weekday"]'), '1')
    set(newSession.querySelector('[data-field="slot"]'), 'PM')
    input(newSession.querySelector('[data-field="session-name"]'), 'Sprints por la tarde')
    const latest = useStore.getState().S.trainerPrograms.p1
    expect(latest.name).toBe('Fuerza y velocidad')
    expect(latest.weeks[0].sessions.at(-1)).toMatchObject({ weekday: 1, slot: 'PM', name: 'Sprints por la tarde' })
    expect(JSON.parse(localStorage.getItem('gym_state_v1')).trainerPrograms.p1.name).toBe('Fuerza y velocidad')
  })

  it('adapts exercise fields and converts running units without changing the volume', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    const select = (field, value) => act(() => {
      field.value = value
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
    select(type, 'isometric')
    expect(row.querySelector('[data-field="reps"]')).toBeNull()
    expect(row.querySelector('[data-field="rpe"]')).not.toBeNull()
    input(row.querySelector('[data-field="duration"]'), '35')
    select(type, 'sprint')
    expect(row.querySelector('[data-field="velocityLossPct"]')).not.toBeNull()
    expect(row.querySelector('[data-field="intensityPct"]')).not.toBeNull()
    select(type, 'running')
    input(row.querySelector('[data-field="distance"]'), '1500')
    select(row.querySelector('[data-field="distanceUnit"]'), 'km')
    expect(row.querySelector('[data-field="distance"]').value).toBe('1.5')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ kind: 'running', distance: 1.5, distanceUnit: 'km' })
  })

  it('condenses physical dose fields into one typed cell without losing their meaning', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    const select = (field, value) => act(() => {
      field.value = value
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const headings = [...host.querySelectorAll('.tr-dose-table thead th')].map(cell => cell.textContent.trim())
    expect(headings).toContain('Dosis')
    expect(headings).not.toEqual(expect.arrayContaining(['Duración (s)', 'Distancia', 'Unidad', 'Carga (kg)', 'Velocidad']))

    const strengthLoad = row.querySelector('[data-dose-field="load"]')
    expect(strengthLoad.placeholder).toBe('10')
    expect(strengthLoad.closest('[data-dose-control]').textContent).toContain('kg')
    input(strengthLoad, '10')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ load: 10, loadUnit: 'kg' })

    select(type, 'isometric')
    expect(row.querySelector('[data-dose-field="duration"]').placeholder).toBe('10')
    expect(row.querySelector('[data-dose-field="duration"]').closest('[data-dose-control]').textContent).toContain('s')

    select(type, 'cardio')
    const duration = row.querySelector('[data-dose-field="duration"]')
    const durationUnit = row.querySelector('[data-dose-unit="duration"]')
    select(durationUnit, 'min')
    input(duration, '2')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ kind: 'cardio', duration: 120, durationUnit: 's', durationDisplayUnit: 'min' })
    select(durationUnit, 's')
    expect(row.querySelector('[data-dose-field="duration"]').value).toBe('120')

    select(type, 'running')
    input(row.querySelector('[data-dose-field="distance"]'), '1500')
    select(row.querySelector('[data-dose-unit="distance"]'), 'km')
    const saved = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0]
    expect(saved).toMatchObject({ kind: 'running', distance: 1.5, distanceUnit: 'km' })
    expect(saved.dose).toBeUndefined()
    expect(saved.load).toBeUndefined()
    expect(saved.loadUnit).toBeUndefined()
    expect(saved.duration).toBeUndefined()
    expect(saved.durationDisplayUnit).toBeUndefined()
  })

  it('accepts contextual units while keeping cardio duration-only and sprint in metres', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    const select = (field, value) => act(() => {
      field.value = value
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })

    select(type, 'cardio')
    expect(row.querySelector('[data-dose-field="speed"]')).toBeNull()
    const duration = row.querySelector('[data-dose-field="duration"]')
    input(duration, '2 m')
    key(duration, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ kind: 'cardio', duration: 120, durationDisplayUnit: 'min' })
    expect(duration.value).toBe('2')

    const rest = row.querySelector('[data-field="restSec"]')
    input(rest, '60 s')
    key(rest, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ restSec: 60, restDisplayUnit: 's' })
    input(rest, '2 m')
    key(rest, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ restSec: 120, restDisplayUnit: 'min' })
    expect(rest.value).toBe('2')

    select(type, 'running')
    const running = row.querySelector('[data-dose-field="distance"]')
    input(running, '2 km')
    key(running, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ kind: 'running', distance: 2, distanceUnit: 'km' })
    expect(running.value).toBe('2')
    input(running, '2 km')
    key(running, 'Enter')
    expect(running.value).toBe('2')

    select(type, 'sprint')
    const sprint = row.querySelector('[data-dose-field="distance"]')
    input(sprint, '1 km')
    key(sprint, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0])
      .toMatchObject({ kind: 'sprint', distance: 1000, distanceUnit: 'm' })
    expect(sprint.value).toBe('1000')
    expect(row.querySelector('[data-dose-unit="distance"]')).toBeNull()
    expect(sprint.closest('[data-dose-control]').textContent).toContain('m')
  })

  it('saves separate series including RIR zero and marks selected stations as one circuit', () => {
    const host = mount()
    const select = id => click(host.querySelector(`[data-exercise-row="${id}"] [data-action="select-exercise"]`))
    select('e1')
    const variables = host.querySelector('[data-action="variable-sets"]')
    expect(variables).not.toBeNull()
    click(variables)
    const first = host.querySelector('[data-variable-block="1"]')
    input(first.querySelector('[data-field="sets"]'), '1')
    input(first.querySelector('[data-field="load"]'), '100')
    click(host.querySelector('[data-action="add-variable-block"]'))
    const second = host.querySelector('[data-variable-block="2"]')
    input(second.querySelector('[data-field="sets"]'), '1')
    input(second.querySelector('[data-field="load"]'), '110')
    input(second.querySelector('[data-field="rir"]'), '0')
    click(host.querySelector('[data-action="save-variable-sets"]'))
    select('e2')
    click(host.querySelector('[data-action="create-circuit"]'))
    const [firstRow, secondRow] = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(firstRow.variableSets.slice(0, 2)).toEqual([expect.objectContaining({ load: 100 }), expect.objectContaining({ load: 110, rir: 0 })])
    expect(firstRow.groupKind).toBe('circuit')
    expect(secondRow.group).toBe(firstRow.group)
    expect(host.querySelectorAll('[data-circuit="true"]')).toHaveLength(2)
    expect(host.querySelector('[data-exercise-row="e1"]').textContent).toContain('Circuito 1')
    expect(secondRow.reps).toBe(12)
    expect(host.querySelector('[data-exercise-row="e1"] td[rowspan]').rowSpan).toBe(2)
    expect(host.querySelector('[data-exercise-row="e2"] [data-field="circuitRounds"]')).toBeNull()
    input(host.querySelector('[data-field="circuitRounds"]'), '3')
    click(host.querySelector('[data-exercise-row="e1"] .tr-circuit-badge'))
    input(host.querySelector('.tr-circuit-detail input'), "Circuito 1 - AMRAP 20'")
    const rest = host.querySelector('[aria-label="Descanso entre vueltas (s)"]')
    input(rest, '1 min')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.map(row => row.circuitRestSec)).toEqual([60, 60])
    for (const row of useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises)
      expect(row).toMatchObject({ circuitRounds: 3, circuitName: "Circuito 1 - AMRAP 20'" })
    click(host.querySelector('[data-smart-row]'))
    expect(host.querySelector('.tr-circuit-detail')).toBeNull()
  })

  it('saves variable blocks with separate rests between series and blocks', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    act(() => {
      type.value = 'running'
      type.dispatchEvent(new Event('change', { bubbles: true }))
    })
    click(row.querySelector('[data-action="select-exercise"]'))
    click(host.querySelector('[data-action="variable-sets"]'))

    const first = host.querySelector('[data-variable-block="1"]')
    input(first.querySelector('[data-field="sets"]'), '2')
    input(first.querySelector('[data-field="distance"]'), '80 m')
    input(first.querySelector('[data-field="restSec"]'), '5 m')
    click(host.querySelector('[data-action="add-variable-block"]'))
    input(first.querySelector('[data-field="blockRestSec"]'), '30 m')
    const second = host.querySelector('[data-variable-block="2"]')
    expect(second.querySelector('[data-field="blockRestSec"]')).toBeNull()
    input(second.querySelector('[data-field="sets"]'), '2')
    input(second.querySelector('[data-field="distance"]'), '120 m')
    input(second.querySelector('[data-field="restSec"]'), '15 m')
    click(host.querySelector('[data-action="save-variable-sets"]'))

    const saved = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0]
    expect(saved.variableBlocks).toEqual([
      expect.objectContaining({ sets: 2, distance: 80, restSec: 300, blockRestSec: 1800 }),
      expect.objectContaining({ sets: 2, distance: 120, restSec: 900 }),
    ])
    expect(saved.variableSets).toEqual([
      expect.objectContaining({ distance: 80, restSec: 300 }),
      expect.objectContaining({ distance: 80, restSec: 1800 }),
      expect.objectContaining({ distance: 120, restSec: 900 }),
      expect.objectContaining({ distance: 120, restSec: 900 }),
    ])
    expect(saved.sets).toBe(4)
  })

  it('keeps unsaved variable blocks when the main row changes its running unit', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    act(() => {
      type.value = 'running'
      type.dispatchEvent(new Event('change', { bubbles: true }))
    })
    click(row.querySelector('[data-action="select-exercise"]'))
    click(host.querySelector('[data-action="variable-sets"]'))
    click(host.querySelector('[data-action="add-variable-block"]'))
    expect(host.querySelectorAll('[data-variable-block]')).toHaveLength(2)

    const distance = row.querySelector('[data-dose-field="distance"]')
    input(distance, '2 km')
    key(distance, 'Enter')

    expect(host.querySelectorAll('[data-variable-block]')).toHaveLength(2)
  })

  it('converts a running block distance when its unit selector changes', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const type = row.querySelector('[data-field="kind"]')
    act(() => {
      type.value = 'running'
      type.dispatchEvent(new Event('change', { bubbles: true }))
    })
    click(row.querySelector('[data-action="select-exercise"]'))
    click(host.querySelector('[data-action="variable-sets"]'))
    const block = host.querySelector('[data-variable-block="1"]')
    const distance = block.querySelector('[data-field="distance"]')
    const unit = block.querySelector('[data-field="distanceUnit"]')
    input(distance, '1000 m')
    act(() => {
      unit.value = 'km'
      unit.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(distance.value).toBe('1')
    click(host.querySelector('[data-action="save-variable-sets"]'))
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0].variableBlocks[0])
      .toMatchObject({ distance: 1, distanceUnit: 'km' })
  })

  it('keeps variable blocks within the server limit of twenty total sets', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    click(row.querySelector('[data-action="select-exercise"]'))
    click(host.querySelector('[data-action="variable-sets"]'))
    click(host.querySelector('[data-action="add-variable-block"]'))
    const firstSets = host.querySelector('[data-variable-block="1"] [data-field="sets"]')
    input(firstSets, '20')

    expect(firstSets.value).toBe('17')
    expect(host.querySelector('[data-action="add-variable-block"]').disabled).toBe(true)
    click(host.querySelector('[data-action="save-variable-sets"]'))
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0].variableSets).toHaveLength(20)
  })

  it('keeps variable detail hidden until its owning exercise row is toggled', () => {
    const program = clone(useStore.getState().S.trainerPrograms.p1)
    const exercise = program.weeks[0].sessions[0].exercises[0]
    exercise.variableBlocks = [{ sets: 2, reps: 8, load: 100, restSec: 120 }]
    exercise.variableSets = [{ reps: 8, load: 100, restSec: 120 }, { reps: 8, load: 100, restSec: 120 }]
    useStore.setState(state => ({ S: { ...state.S, trainerPrograms: { p1: program } } }))
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')

    expect(host.querySelector('.tr-variable-sets')).toBeNull()
    expect(row.querySelector('.tr-variable-link').textContent).toBe('SV')
    expect(row.querySelector('[data-field="reps"]')).not.toBeNull()
    click(row)
    expect(row.nextElementSibling.matches('[data-variable-detail="e1"]')).toBe(true)
    expect(row.nextElementSibling.querySelector('.tr-variable-sets')).not.toBeNull()
    click(row)
    expect(host.querySelector('[data-variable-detail="e1"]')).toBeNull()
    click(row)
    click(host.querySelector('[data-exercise-row="e2"]'))
    expect(host.querySelector('[data-variable-detail="e1"]')).toBeNull()
  })

  it('copies selected exercises with independent ids and superset groups', () => {
    const rows = [
      { id: 'e1', name: 'Uno', group: 'sg-a' },
      { id: 'e2', name: 'Dos', group: 'sg-a' },
      { id: 'e3', name: 'Tres' },
    ]
    const copy = copyExerciseRows(rows, new Set(['e1', 'e2']), (source, kind) => `${source}-${kind}-copy`)
    expect(copy.map(row => row.id)).toEqual(['e1', 'e2', 'e1-exercise-copy', 'e2-exercise-copy', 'e3'])
    expect(copy[2].group).toBe('sg-a-group-copy')
    expect(copy[3].group).toBe(copy[2].group)
    expect(copy[2].group).not.toBe(rows[0].group)

    const lone = copyExerciseRows(rows, new Set(['e1']), (source, kind) => `${source}-${kind}-copy`)
    expect(lone[1]).toMatchObject({ id: 'e1-exercise-copy', name: 'Uno' })
    expect(lone[1].group).toBeUndefined()
  })

  it('moves a selected exercise block without changing its internal order', () => {
    const rows = ['e1', 'e2', 'e3', 'e4'].map(id => ({ id }))
    expect(reorderExerciseBlock(rows, new Set(['e1', 'e2']), 'e3').map(row => row.id)).toEqual(['e3', 'e1', 'e2', 'e4'])
    expect(reorderExerciseBlock(rows, new Set(['e2', 'e3']), 'e1').map(row => row.id)).toEqual(['e2', 'e3', 'e1', 'e4'])
  })

  it('shows weeks as the only tabs, stacks AM/PM sessions, and deep-duplicates a week', () => {
    const host = mount()
    expect(host.querySelector('[data-action="open-assignment"]')).not.toBeNull()
    expect([...host.querySelectorAll('[role="tab"]')].map(tab => tab.textContent.trim())).toEqual(['Semana 1', 'Semana 2'])
    expect([...host.querySelectorAll('.tr-session-title')].map(title => title.textContent.trim())).toEqual(['Día 1 AM', 'Día 1 PM'])

    click(host.querySelector('[data-action="duplicate-week"]'))
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(3)
    const weeks = useStore.getState().S.trainerPrograms.p1.weeks
    expect(weeks).toHaveLength(3)
    expect(weeks[1].id).not.toBe(weeks[0].id)
    expect(weeks[1].sessions[0].id).not.toBe(weeks[0].sessions[0].id)
    expect(weeks[1].sessions[0].exercises[0].id).not.toBe(weeks[0].sessions[0].exercises[0].id)
  })

  it('adds and selects a blank week with its spreadsheet visible immediately', () => {
    const host = mount()
    click(host.querySelector('[data-action="add-week"]'))

    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(3)
    expect([...host.querySelectorAll('[role="tab"]')][2].getAttribute('aria-selected')).toBe('true')
    expect(host.querySelectorAll('.tr-session-title')).toHaveLength(1)
    expect(host.querySelector('.tr-exercise-grid')).not.toBeNull()
    expect(host.querySelector('[data-smart-row="true"]')).not.toBeNull()
    expect(useStore.getState().S.trainerPrograms.p1.weeks[2].sessions[0]).toMatchObject({
      weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [],
    })
  })

  it('keeps week actions outside the horizontally scrollable tab strip', () => {
    const host = mount()
    const tablist = host.querySelector('[role="tablist"]')
    const actions = host.querySelector('.tr-week-actions')
    expect(tablist.querySelectorAll('[role="tab"]')).toHaveLength(2)
    expect(tablist.querySelector('[data-action="add-week"]')).toBeNull()
    expect(actions.querySelector('[data-action="add-week"]')).not.toBeNull()
    expect(actions.querySelector('[data-action="duplicate-week"]')).not.toBeNull()
    expect(actions.querySelector('[data-action="delete-week"]')).not.toBeNull()
  })

  it('opens the client preview as a dismissible right drawer and follows the expanded session', () => {
    const host = mount()
    expect(host.querySelector('.tr-athlete-preview')).toBeNull()
    click(host.querySelector('[data-action="toggle-preview"]'))
    let preview = host.querySelector('.tr-athlete-preview')
    expect(preview).not.toBeNull()
    expect(preview.textContent).toContain('Vista del cliente')
    expect(preview.textContent).toContain('Día 1 AM')
    expect(preview.textContent).toContain('Press banca')
    expect(preview.textContent).toContain('3 × 8')
    expect(preview.textContent).toContain('Mi ejercicio')
    expect(preview.textContent).not.toContain('Ficha pendiente')
    expect(preview.querySelectorAll('[aria-label^="Reproducir"]')).toHaveLength(1)

    click(host.querySelector('[data-session-id="pm"] .tr-session-toggle'))
    preview = host.querySelector('.tr-athlete-preview')
    expect(preview.textContent).toContain('Día 1 PM')
    expect(preview.textContent).toContain('Aún no hay ejercicios en esta sesión')
    expect(preview.textContent).not.toContain('Press banca')

    click(preview.querySelector('[data-action="close-preview"]'))
    expect(host.querySelector('.tr-athlete-preview')).toBeNull()
  })

  it('deletes one exercise row while preserving the smart trailing row', () => {
    const host = mount()
    click(host.querySelector('[data-exercise-row="e1"] [data-action="select-exercise"]'))
    click(host.querySelector('[data-action="delete-exercises"]'))

    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.map(row => row.id)).toEqual(['e2'])
    expect(host.querySelector('[data-exercise-row="e1"]')).toBeNull()
    expect(host.querySelectorAll('[data-smart-row="true"]')).toHaveLength(1)
  })

  it('confirms session deletion and expands a surviving session', () => {
    const host = mount()
    click(host.querySelector('[data-session-id="am"] [data-action="delete-session"]'))

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions.map(session => session.id)).toEqual(['pm'])
    expect(host.querySelector('[data-session-id="pm"].expanded')).not.toBeNull()
    expect(host.querySelector('[data-session-id="pm"] .tr-exercise-grid')).not.toBeNull()
  })

  it('confirms week deletion, selects a survivor, and protects the final week', () => {
    const host = mount()
    click(host.querySelector('[data-action="delete-week"]'))

    expect(window.confirm).toHaveBeenCalledOnce()
    expect(useStore.getState().S.trainerPrograms.p1.weeks.map(week => week.id)).toEqual(['w2'])
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(1)
    expect(host.querySelector('[role="tab"]').getAttribute('aria-selected')).toBe('true')
    expect(host.querySelector('[data-action="delete-week"]').disabled).toBe(true)

    click(host.querySelector('[data-action="delete-week"]'))
    expect(window.confirm).toHaveBeenCalledOnce()
    expect(useStore.getState().S.trainerPrograms.p1.weeks).toHaveLength(1)
  })

  it('disables creating or duplicating beyond sixteen weeks', () => {
    const S = clone(DEF)
    S.trainerPrograms = { p1: { ...initialProgram(), weeks: Array.from({ length: 16 }, (_, index) => ({ id: `w${index + 1}`, sessions: [] })) } }
    useStore.setState({ S, user: null, ready: true })
    const host = mount()
    expect(host.querySelector('[data-action="add-week"]').disabled).toBe(true)
    expect(host.querySelector('[data-action="duplicate-week"]').disabled).toBe(true)
  })

  it('shows library matches and requires an explicit result before Enter adds it', () => {
    const host = mount()
    expect(host.querySelectorAll('[data-smart-row="true"]')).toHaveLength(1)
    const blank = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    act(() => blank.focus())
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    input(blank, 'press')
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()
    expect(host.querySelector('[role="option"]').textContent).toContain('press banca con barra')
    key(blank, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises).toHaveLength(2)

    key(blank, 'ArrowDown')
    expect(host.querySelector('[role="option"]').getAttribute('aria-selected')).toBe('true')
    key(blank, 'Enter')

    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises).toHaveLength(3)
    expect(host.querySelectorAll('[data-smart-row="true"]')).toHaveLength(1)
    const next = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    expect(document.activeElement).toBe(next)
    expect(host.querySelector('[role="listbox"]')).toBeNull()
  })

  it('keeps exercise cells compact and exposes copy and delete only in the selection toolbar', () => {
    const host = mount()
    const first = host.querySelector('[data-exercise-row="e1"]')
    const second = host.querySelector('[data-exercise-row="e2"]')
    expect(first.querySelector('[data-action="move-exercise-up"]')).toBeNull()
    expect(first.querySelector('[data-action="move-exercise-down"]')).toBeNull()
    expect(first.querySelector('[data-action="delete-exercise"]')).toBeNull()
    expect(first.querySelector('.tr-exercise-name-line')).not.toBeNull()
    const firstCheck = first.querySelector('[data-action="select-exercise"]')
    expect(firstCheck.getAttribute('role')).toBe('checkbox')
    expect(firstCheck.getAttribute('aria-checked')).toBe('false')
    expect(first.getAttribute('draggable')).toBe('false')

    click(firstCheck)
    click(second.querySelector('[data-action="select-exercise"]'))
    expect(firstCheck.getAttribute('aria-checked')).toBe('true')
    expect(first.getAttribute('draggable')).toBe('true')
    expect(host.querySelector('.tr-selection-toolbar').textContent).toContain('2 seleccionados')
    expect(host.querySelector('[data-action="copy-exercises"]')).not.toBeNull()
    expect(host.querySelector('[data-action="delete-exercises"]')).not.toBeNull()
    click(host.querySelector('[data-action="group-exercises"]'))

    let rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows[0].group).toBeTruthy()
    expect(rows[1].group).toBe(rows[0].group)
    expect(host.querySelector('[data-exercise-row="e1"] .tr-group-badge').textContent).toBe('A1')
    expect(host.querySelector('[data-exercise-row="e2"] .tr-group-badge').textContent).toBe('A2')

    click(host.querySelector('[data-action="copy-exercises"]'))
    rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows).toHaveLength(4)
    expect(rows.slice(2).map(row => row.name)).toEqual(['Press banca', 'Mi ejercicio'])
    expect(rows[2].group).toBe(rows[3].group)
    expect(rows[2].group).not.toBe(rows[0].group)

    click(host.querySelector('[data-action="delete-exercises"]'))
    rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows.map(row => row.id)).toEqual(['e1', 'e2'])

    click(host.querySelector('[data-action="toggle-preview"]'))
    const preview = host.querySelector('.tr-athlete-preview')
    expect([...preview.querySelectorAll('.tr-preview-group')].map(node => node.textContent)).toEqual(['A1', 'A2'])
  })

  it('selects with checkboxes or a sustained sweep, then drags only the selected rows', () => {
    vi.useFakeTimers()
    try {
      const host = mount()
      const first = host.querySelector('[data-exercise-row="e1"]')
      const second = host.querySelector('[data-exercise-row="e2"]')
      const firstHandle = first.querySelector('[data-action="select-exercise"]')
      const secondHandle = second.querySelector('[data-action="select-exercise"]')
      const transfer = { value: '', setData: (_, value) => { transfer.value = value }, getData: () => transfer.value }
      const drag = type => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: transfer })
        return event
      }

      click(firstHandle)
      act(() => first.dispatchEvent(drag('dragstart')))
      act(() => second.dispatchEvent(drag('drop')))
      expect(firstHandle.getAttribute('aria-checked')).toBe('true')
      expect(secondHandle.getAttribute('aria-checked')).toBe('false')
      expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.map(row => row.id)).toEqual(['e2', 'e1'])

      click(firstHandle)
      const pointer = (type, pointerType = 'mouse') => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperties(event, { pointerType: { value: pointerType }, clientX: { value: 20 }, clientY: { value: 20 }, button: { value: 0 } })
        return event
      }
      act(() => second.dispatchEvent(pointer('pointerdown')))
      act(() => vi.advanceTimersByTime(320))
      act(() => first.dispatchEvent(pointer('pointerover')))
      act(() => first.dispatchEvent(pointer('pointerup')))
      expect(firstHandle.getAttribute('aria-checked')).toBe('true')
      expect(secondHandle.getAttribute('aria-checked')).toBe('true')
    } finally { vi.useRealTimers() }
  })

  it('copies selected rows with the keyboard and pastes independent copies at the bottom', () => {
    const host = mount()
    click(host.querySelector('[data-exercise-row="e1"] [data-action="select-exercise"]'))
    click(host.querySelector('[data-exercise-row="e2"] [data-action="select-exercise"]'))
    const field = host.querySelector('[data-exercise-row="e1"] [data-field="name"]')

    key(field, 'c', { ctrlKey: true })
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises).toHaveLength(2)
    key(field, 'v', { ctrlKey: true })

    const rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows.map(row => row.name)).toEqual(['Press banca', 'Mi ejercicio', 'Press banca', 'Mi ejercicio'])
    expect(new Set(rows.map(row => row.id)).size).toBe(4)
  })

  it('keeps fast-save local and sends a completed exercise through the reusable native library', () => {
    const host = mount()
    const initialOwn = useStore.getState().S.customEx.length
    const blank = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    input(blank, 'Sentadilla artesanal')
    expect(host.textContent).toContain('Guardar solo el nombre')
    expect(host.textContent).toContain('Completar ficha')
    click([...host.querySelectorAll('button')].find(button => button.textContent.includes('Guardar solo el nombre')))
    expect(host.textContent).toContain('Ficha pendiente')
    const pendingRow = [...host.querySelectorAll('[data-exercise-row]')].find(row => row.querySelector('[data-field="name"]')?.value === 'Sentadilla artesanal')
    expect(pendingRow.querySelector('[aria-label^="Reproducir"]')).toBeNull()
    expect(useStore.getState().S.customEx).toHaveLength(initialOwn)

    const next = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    input(next, 'Salto especial')
    nativeSheet.customExSheet.mockImplementationOnce((existing, onDone, prefill) => {
      const exercise = { id: 'custom-salto', n: prefill, bp: 'legs', eq: 'box', url: 'https://video.example/salto.mp4', custom: true }
      useStore.setState(state => ({ S: { ...state.S, customEx: [...state.S.customEx, exercise] } }))
      onDone(exercise)
    })
    click([...host.querySelectorAll('button')].find(button => button.textContent.includes('Completar ficha')))
    expect(nativeSheet.customExSheet).toHaveBeenCalledWith(null, expect.any(Function), 'Salto especial')
    const completed = [...host.querySelectorAll('[data-exercise-row]')].find(row => row.querySelector('[data-field="name"]')?.value === 'Salto especial')
    expect(completed.textContent).not.toContain('Ficha pendiente')
    expect(completed.querySelector('[aria-label^="Reproducir"]')).not.toBeNull()
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.at(-1)).toMatchObject({
      exerciseId: 'custom-salto', name: 'Salto especial', personal: true, muscle: 'legs', equipment: 'box', video: 'https://video.example/salto.mp4',
    })
    expect(useStore.getState().S.customEx.at(-1).id).toBe('custom-salto')
  })

  it('supports Tab, Shift+Tab, Escape, and switching week tabs', () => {
    const host = mount()
    const row = host.querySelector('[data-exercise-row="e1"]')
    const name = row.querySelector('[data-field="name"]')
    const sets = row.querySelector('[data-field="sets"]')
    act(() => name.focus())
    key(name, 'Tab')
    expect(document.activeElement).toBe(sets)
    key(sets, 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(name)

    const blank = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    input(blank, 'press')
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()
    key(blank, 'Escape')
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    click([...host.querySelectorAll('[role="tab"]')][1])
    expect(host.textContent).toContain('Día 3 AM')
    expect(host.textContent).not.toContain('Día 1 PM')
  })

  it('navigates spreadsheet cells with arrow keys without changing their values', () => {
    const host = mount()
    const first = host.querySelector('[data-exercise-row="e1"]')
    const second = host.querySelector('[data-exercise-row="e2"]')
    const name = first.querySelector('[data-field="name"]')
    const sets = first.querySelector('[data-field="sets"]')
    const secondSets = second.querySelector('[data-field="sets"]')
    const originalSets = sets.value

    act(() => name.focus())
    key(name, 'ArrowRight')
    expect(document.activeElement).toBe(sets)
    key(sets, 'ArrowDown')
    expect(document.activeElement).toBe(secondSets)
    key(secondSets, 'ArrowUp')
    expect(document.activeElement).toBe(sets)
    key(sets, 'ArrowLeft')
    expect(document.activeElement).toBe(name)
    key(name, 'ArrowUp')
    expect(document.activeElement).toBe(name)
    expect(sets.value).toBe(originalSets)
  })

  it('commits with Enter, advances across the row, then wraps to the next row', () => {
    const host = mount()
    const firstName = host.querySelector('[data-exercise-row="e1"] [data-field="name"]')
    const firstSets = host.querySelector('[data-exercise-row="e1"] [data-field="sets"]')
    const firstNote = host.querySelector('[data-exercise-row="e1"] [data-field="note"]')
    const secondName = host.querySelector('[data-exercise-row="e2"] [data-field="name"]')

    input(firstName, 'Press banca editado')
    key(firstName, 'Enter')
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises[0].name).toBe('Press banca editado')
    expect(document.activeElement).toBe(firstSets)

    key(firstNote, 'Enter')
    expect(document.activeElement).toBe(secondName)
    key(secondName, 'Enter', { shiftKey: true })
    expect(document.activeElement).toBe(firstNote)
  })

  it('uses the same arrow and Enter navigation inside the variable-series editor', () => {
    const host = mount()
    click(host.querySelector('[data-exercise-row="e1"] [data-action="select-exercise"]'))
    click(host.querySelector('[data-action="variable-sets"]'))
    click(host.querySelector('[data-action="add-variable-block"]'))
    const first = host.querySelector('[data-variable-block="1"]')
    const second = host.querySelector('[data-variable-block="2"]')
    const firstReps = first.querySelector('[data-field="reps"]')
    const firstLoad = first.querySelector('[data-field="load"]')
    const firstBlockRest = first.querySelector('[data-field="blockRestSec"]')
    const secondSets = second.querySelector('[data-field="sets"]')
    const secondLoad = second.querySelector('[data-field="load"]')

    act(() => firstReps.focus())
    key(firstReps, 'ArrowRight')
    expect(document.activeElement).toBe(firstLoad)
    key(firstLoad, 'ArrowDown')
    expect(document.activeElement).toBe(secondLoad)
    key(firstBlockRest, 'Enter')
    expect(document.activeElement).toBe(secondSets)
    key(secondSets, 'Enter', { shiftKey: true })
    expect(document.activeElement).toBe(firstBlockRest)
  })

  it('uses shared theme variables and preserves the scrollable table on narrow screens', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/trainer/trainer.css'), 'utf8')
    expect(css).toMatch(/\.tr-program-editor[^{]*\{[^}]*background:\s*var\(--bg\)/s)
    expect(css).toMatch(/\.tr-exercise-grid[^{]*\{[^}]*background:\s*var\(--card\)/s)
    expect(css).toMatch(/color:\s*var\(--text\)/)
    expect(css).toMatch(/border[^;]*var\(--line\)/)
    expect(css).toMatch(/\.tr-exercise-grid\s*\{[^}]*overflow:\s*auto/)
    expect(css).toMatch(/\.tr-exercise-name-line[^{]*\{[^}]*flex-wrap:\s*nowrap/)
    expect(css).not.toMatch(/\.tr-exercise-grid tr\s*\{[^}]*display:\s*grid/)
  })

  it('keeps spreadsheet boundaries visible across themes and narrow fields', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/trainer/trainer.css'), 'utf8')
    expect(css).toMatch(/\.trainer-workspace[^{]*\{[^}]*--text:\s*var\(--label\)[^}]*--muted:\s*var\(--label-2\)[^}]*--line:\s*var\(--sep\)[^}]*--card:\s*var\(--surface\)/s)
    expect(css).toMatch(/--tr-grid-line:\s*color-mix\([^;]+var\(--text\)[^;]+var\(--line\)[^;]*\)/)
    expect(css).toMatch(/\.tr-session-card[^{]*\{[^}]*min-width:\s*0[^}]*width:\s*100%/s)
    expect(css).toMatch(/\.tr-exercise-grid[^{]*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/s)
    expect(css).toMatch(/\.tr-exercise-grid table[^{]*\{[^}]*border:\s*1px solid var\(--tr-grid-line\)/s)
    expect(css).toMatch(/\.tr-exercise-grid td[^{]*\{[^}]*border-top:\s*1px solid var\(--tr-grid-line\)[^}]*border-right:\s*1px solid var\(--tr-grid-line\)/s)
    expect(css).toMatch(/\.tr-variable-link[^{]*\{[^}]*white-space:\s*nowrap/s)
    expect(css).toMatch(/\.tr-variable-sets table[^{]*\{[^}]*width:\s*100%[^}]*table-layout:\s*fixed/s)
    expect(css).toMatch(/\.tr-dose-table th:nth-child\(2\)[^{]*\{[^}]*width:\s*8\dpx/s)
    expect(css).toMatch(/\.tr-dose-pack[^{]*\{[^}]*flex-wrap:\s*nowrap/s)
  })

  it('uses fixed compact columns for mixed exercise kinds instead of one column per metric', () => {
    const host = mount()
    const rows = [...host.querySelectorAll('[data-exercise-row]')]
    const setKind = (row, kind) => act(() => {
      const field = row.querySelector('[data-field="kind"]')
      field.value = kind
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
    setKind(rows[0], 'sprint')
    setKind(rows[1], 'cardio')

    const headings = [...host.querySelectorAll('.tr-dose-table > thead th')].map(cell => cell.textContent.trim())
    expect(headings).toEqual(['Ejercicio', 'Series', 'Reps', 'Dosis', 'Objetivo sprint', 'Esfuerzo', 'Descanso', 'Notas'])
    expect(rows[0].querySelector('[data-field="intensityPct"]')).not.toBeNull()
    expect(rows[0].querySelector('[data-field="velocityLossPct"]')).not.toBeNull()
    expect(rows[1].querySelector('[data-field="rpe"]')).not.toBeNull()

    const css = readFileSync(resolve(process.cwd(), 'src/trainer/trainer.css'), 'utf8')
    expect(css).toMatch(/#app:has\(\.trainer-workspace\)[^{]*\{[^}]*max-width:\s*none/s)
    expect(css).toMatch(/\.tr-col-exercise[^{]*\{[^}]*width:\s*\d+px/s)
    expect(css).toMatch(/\.tr-group-badge[^{]*\{[^}]*white-space:\s*nowrap/s)
    expect(css).toMatch(/\.tr-variable-link[^{]*\{[^}]*background:\s*var\(--acc\)[^}]*color:\s*var\(--on-acc/s)
    expect(css).toMatch(/\.tr-variable-detail-row\s*>\s*td[^{]*\{[^}]*padding:\s*0/s)
  })
})

it('moves template session content into occupied weekday and turn slots only on applying draft', () => {
  const base=initialProgram()
  base.weeks[0].sessions.push({id:'fri',weekday:5,slot:'custom',slotLabel:'Noche',name:'Viernes',exercises:[]})
  useStore.setState(state=>({S:{...state.S,trainerPrograms:{p1:base}}}))
  const host=mount()
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  expect(button('Reordenar sesiones')).toBeUndefined()
  const handles=()=>[...host.querySelectorAll('[data-action="session-order-handle"]')]
  key(handles()[2],'ArrowUp'); key(handles()[1],'ArrowUp')
  expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions.map(s=>s.id)).toEqual(['am','pm','fri'])
  click(button('Guardar cambios'))
  const rows=useStore.getState().S.trainerPrograms.p1.weeks[0].sessions
  expect(rows.map(s=>[s.id,s.weekday,s.slot,s.slotLabel])).toEqual([['fri',1,'AM',undefined],['am',1,'PM',undefined],['pm',5,'custom','Noche']])
  expect(rows[1].exercises).toEqual(base.weeks[0].sessions[0].exercises.map(row=>row.pending ? {...row,exerciseId:''} : row))
})

it('moves a single template card to an empty weekday only after applying the draft', async () => {
  const base=initialProgram()
  base.weeks[0].sessions=base.weeks[0].sessions.slice(0,1)
  useStore.setState(state=>({S:{...state.S,trainerPrograms:{p1:base}}}))
  const host=mount()
  const handle=()=>host.querySelector('[data-action="session-order-handle"]')
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  const zone=(day=3)=>host.querySelector('[data-session-empty-key="'+day+'"]')
  const hit=vi.spyOn(document,'elementFromPoint').mockImplementation(()=>zone())
  const drop=async(day=3)=>{
    hit.mockImplementation(()=>zone(day))
    const source=handle()
    const emit=type=>source.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'touch',button:0,clientX:20,clientY:20}))
    await act(()=>emit('pointerdown'));await act(()=>emit('pointerup'))
  }
  try {
    expect(handle()).toBeTruthy()
    expect(host.querySelector('[aria-label="Subir Día 1 AM"]')).toBeNull()
    expect(zone()).toBeTruthy()
    await drop()
    expect(host.querySelector('[data-field="weekday"]').value).toBe('3')
    expect(document.activeElement).toBe(handle())
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].weekday).toBe(1)
    await drop(5)
    expect(host.querySelector('[data-field="weekday"]').value).toBe('5')
    click(button('Deshacer'))
    expect(host.querySelector('[data-field="weekday"]').value).toBe('3')
    click(button('Deshacer'))
    expect(host.querySelector('[data-field="weekday"]').value).toBe('1')
    expect(document.activeElement).toBe(handle())
    await drop()
    click(button('Guardar cambios'))
    const row=useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0]
    expect([row.id,row.weekday,row.slot]).toEqual(['am',3,'AM'])
  } finally {hit.mockRestore()}
})

it.each([true,false])('keeps the whole template order draft and undo after quota failure (offline=%s)', offline => {
  const base=initialProgram()
  base.weeks[0].sessions.push({id:'fri',weekday:5,slot:'AM',name:'Viernes',exercises:[]})
  useStore.setState(state=>({S:{...state.S,trainerPrograms:{p1:base}},sync:{...state.sync,offline,pending:false,auth:false,held:false,lastError:null},workoutStorage:null}))
  localStorage.setItem('gym_state_v1',JSON.stringify(useStore.getState().S))
  const before=localStorage.getItem('gym_state_v1')
  const host=mount()
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  const handles=()=>[...host.querySelectorAll('[data-action="session-order-handle"]')]
  const visible=()=>[...host.querySelectorAll('[data-session-id]')].map(node=>node.dataset.sessionId)
  key(handles()[2],'ArrowUp'); key(handles()[1],'ArrowUp')
  expect(visible()).toEqual(['fri','am','pm'])
  const realSet=localStorage.setItem.bind(localStorage)
  const fail=vi.spyOn(localStorage,'setItem').mockImplementation(function(k,v){
    if(k==='gym_state_v1') throw new DOMException('quota','QuotaExceededError')
    return realSet(k,v)
  })
  try {
    click(button('Guardar cambios'))
    expect(fail).toHaveBeenCalledWith('gym_state_v1',expect.any(String))
    expect(localStorage.getItem('gym_state_v1')).toBe(before)
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions.map(s=>s.id)).toEqual(['am','pm','fri'])
    expect(visible()).toEqual(['fri','am','pm'])
    expect(button('Guardar cambios')).toBeTruthy()
    expect(button('Deshacer')).toBeTruthy()
    expect(host.querySelector('.tr-save-state').textContent).toContain('No se guardaron los cambios')
    expect(host.querySelector('.tr-save-state').textContent).not.toContain('guardado aquí')
    click(button('Deshacer'))
    expect(visible()).toEqual(['am','fri','pm'])
    key(handles()[1],'ArrowUp')
    expect(visible()).toEqual(['fri','am','pm'])
  } finally {fail.mockRestore()}
  click(button('Guardar cambios'))
  expect(button('Guardar cambios')).toBeUndefined()
  expect(button('Deshacer')).toBeUndefined()
  expect(JSON.parse(localStorage.getItem('gym_state_v1')).trainerPrograms.p1.weeks[0].sessions.map(s=>s.id)).toEqual(['fri','am','pm'])
  expect(host.querySelector('.tr-save-state').textContent).toContain(offline?'Sin conexión · guardado aquí':'Guardado')
})

it.each(['same','changed','other-account','discarded'])('recovers an uncommitted template move on reopening (%s)', scenario=>{
  const coach={id:'qa-template-back'}
  const base=initialProgram()
  base.weeks[0].sessions.push({id:'fri',weekday:5,slot:'AM',name:'Viernes',exercises:[]})
  useStore.setState(state=>({S:{...state.S,trainerPrograms:{p1:base}},user:coach}))
  const host=mount()
  const move=()=>key(host.querySelector('[data-session-id="fri"] [data-action="session-order-handle"]'),'ArrowUp')
  move();move()
  const visible=node=>[...node.querySelectorAll('[data-session-id]')].map(row=>row.dataset.sessionId)
  expect(visible(host)).toEqual(['fri','am','pm'])
  expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions.map(s=>s.id)).toEqual(['am','pm','fri'])
  if(scenario==='discarded'){
    const link=document.createElement('a');link.href='#/trainer/home';host.append(link)
    act(()=>link.dispatchEvent(new MouseEvent('click',{button:0,bubbles:true,cancelable:true})))
  }
  act(()=>mounted.pop().unmount());host.remove()
  if(scenario==='changed')useStore.setState(state=>({S:{...state.S,trainerPrograms:{p1:{...base,updatedAt:99}}}}))
  if(scenario==='other-account')useStore.setState({user:{id:'new-template-coach'}})
  const reopened=mount()
  const button=label=>[...reopened.querySelectorAll('button')].find(btn=>btn.textContent===label)
  if(scenario==='same'){
    expect(visible(reopened)).toEqual(['fri','am','pm'])
    expect(button('Guardar cambios')).toBeTruthy()
    click(button('Deshacer'))
    expect(visible(reopened)).toEqual(['am','fri','pm'])
    click(button('Guardar cambios'))
    expect(button('Guardar cambios')).toBeUndefined()
    expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions.map(s=>s.id)).toEqual(['am','fri','pm'])
  }else{
    expect(visible(reopened)).toEqual(['am','pm','fri'])
    expect(button('Guardar cambios')).toBeUndefined()
  }
})
