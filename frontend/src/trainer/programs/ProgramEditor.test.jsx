// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

vi.mock('../../lib/api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }), setRemoteAuth: vi.fn() }))
vi.mock('../../lib/exercises.js', async importOriginal => {
  const actual = await importOriginal()
  const catalogue = [
    { id: 'bench', n: 'press banca con barra', bp: 'chest', eq: 'barbell', gif: 'bench.mp4' },
    { id: 'row', n: 'remo sentado', bp: 'back', eq: 'cable' },
  ]
  return {
    ...actual,
    allExercises: state => [...(state?.customEx || []), ...catalogue],
    searchExercises: (list, query) => list.filter(ex => (ex.n || '').toLowerCase().includes(query.toLowerCase())),
  }
})

import ProgramEditor from './ProgramEditor.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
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
  const S = clone(DEF)
  S.trainerPrograms = { p1: initialProgram() }
  useStore.setState({ S, user: null, ready: true })
})
afterEach(() => {
  for (const root of mounted.splice(0)) act(() => root.unmount())
  vi.restoreAllMocks()
})

describe('ProgramEditor', () => {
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
    click(host.querySelector('[data-exercise-row="e1"] [data-action="delete-exercise"]'))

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

  it('selects rows, creates a labelled superset, reorders it, and keeps delete beside the name', () => {
    const host = mount()
    const first = host.querySelector('[data-exercise-row="e1"]')
    const second = host.querySelector('[data-exercise-row="e2"]')
    expect(first.querySelector('.tr-exercise-name-cell [data-action="delete-exercise"]')).not.toBeNull()
    expect(first.getAttribute('draggable')).toBe('true')

    click(first.querySelector('[data-action="select-exercise"]'))
    click(second.querySelector('[data-action="select-exercise"]'))
    expect(host.querySelector('.tr-selection-toolbar').textContent).toContain('2 seleccionados')
    click(host.querySelector('[data-action="group-exercises"]'))

    let rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows[0].group).toBeTruthy()
    expect(rows[1].group).toBe(rows[0].group)
    expect(host.querySelector('[data-exercise-row="e1"] .tr-group-badge').textContent).toBe('A1')
    expect(host.querySelector('[data-exercise-row="e2"] .tr-group-badge').textContent).toBe('A2')

    click(host.querySelector('[data-exercise-row="e2"] [data-action="move-exercise-up"]'))
    rows = useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises
    expect(rows.map(row => row.id)).toEqual(['e2', 'e1'])

    click(host.querySelector('[data-action="toggle-preview"]'))
    const preview = host.querySelector('.tr-athlete-preview')
    expect([...preview.querySelectorAll('.tr-preview-group')].map(node => node.textContent)).toEqual(['A1', 'A2'])
  })

  it('supports long-press selection on touch and drag-and-drop row ordering', () => {
    vi.useFakeTimers()
    try {
      const host = mount()
      const first = host.querySelector('[data-exercise-row="e1"]')
      const second = host.querySelector('[data-exercise-row="e2"]')
      const handle = first.querySelector('[data-action="select-exercise"]')
      const pointer = type => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperties(event, { pointerType: { value: 'touch' }, clientX: { value: 20 }, clientY: { value: 20 } })
        return event
      }
      act(() => handle.dispatchEvent(pointer('pointerdown')))
      act(() => vi.advanceTimersByTime(430))
      expect(handle.getAttribute('aria-pressed')).toBe('true')
      act(() => handle.dispatchEvent(pointer('pointerup')))

      const transfer = { value: '', setData: (_, value) => { transfer.value = value }, getData: () => transfer.value }
      const drag = new Event('dragstart', { bubbles: true, cancelable: true })
      Object.defineProperty(drag, 'dataTransfer', { value: transfer })
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: transfer })
      act(() => first.dispatchEvent(drag))
      act(() => second.dispatchEvent(drop))
      expect(useStore.getState().S.trainerPrograms.p1.weeks[0].sessions[0].exercises.map(row => row.id)).toEqual(['e2', 'e1'])
    } finally { vi.useRealTimers() }
  })

  it('offers fast-save or a form for a new exercise and only shows play when video exists', () => {
    const host = mount()
    const blank = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    input(blank, 'Sentadilla artesanal')
    expect(host.textContent).toContain('Guardar solo el nombre')
    expect(host.textContent).toContain('Completar ficha')
    click([...host.querySelectorAll('button')].find(button => button.textContent.includes('Guardar solo el nombre')))
    expect(host.textContent).toContain('Ficha pendiente')
    const pendingRow = [...host.querySelectorAll('[data-exercise-row]')].find(row => row.querySelector('[data-field="name"]')?.value === 'Sentadilla artesanal')
    expect(pendingRow.querySelector('[aria-label^="Reproducir"]')).toBeNull()

    const next = host.querySelector('[data-smart-row="true"] input[data-field="name"]')
    input(next, 'Salto especial')
    click([...host.querySelectorAll('button')].find(button => button.textContent.includes('Completar ficha')))
    const dialog = host.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    input(dialog.querySelector('[name="video"]'), 'https://video.example/salto.mp4')
    click([...dialog.querySelectorAll('button')].find(button => button.textContent.includes('Guardar ejercicio')))
    const completed = [...host.querySelectorAll('[data-exercise-row]')].find(row => row.querySelector('[data-field="name"]')?.value === 'Salto especial')
    expect(completed.textContent).not.toContain('Ficha pendiente')
    expect(completed.querySelector('[aria-label^="Reproducir"]')).not.toBeNull()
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

  it('uses shared theme variables and turns the grid into cards at the narrow breakpoint', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/trainer/trainer.css'), 'utf8')
    expect(css).toMatch(/\.tr-program-editor[^{]*\{[^}]*background:\s*var\(--bg\)/s)
    expect(css).toMatch(/\.tr-exercise-grid[^{]*\{[^}]*background:\s*var\(--card\)/s)
    expect(css).toMatch(/color:\s*var\(--text\)/)
    expect(css).toMatch(/border[^;]*var\(--line\)/)
    expect(css).toMatch(/@media\s*\(max-width:\s*700px\)[\s\S]*\.tr-exercise-grid/)
  })

  it('keeps spreadsheet boundaries visible across themes and narrow fields', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/trainer/trainer.css'), 'utf8')
    expect(css).toMatch(/\.trainer-workspace[^{]*\{[^}]*--text:\s*var\(--label\)[^}]*--muted:\s*var\(--label-2\)[^}]*--line:\s*var\(--sep\)[^}]*--card:\s*var\(--surface\)/s)
    expect(css).toMatch(/--tr-grid-line:\s*color-mix\([^;]+var\(--text\)[^;]+var\(--line\)[^;]*\)/)
    expect(css).toMatch(/\.tr-session-card[^{]*\{[^}]*min-width:\s*0[^}]*width:\s*100%/s)
    expect(css).toMatch(/\.tr-exercise-grid[^{]*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/s)
    expect(css).toMatch(/\.tr-exercise-grid table[^{]*\{[^}]*border:\s*1px solid var\(--tr-grid-line\)/s)
    expect(css).toMatch(/\.tr-exercise-grid td[^{]*\{[^}]*border-top:\s*1px solid var\(--tr-grid-line\)[^}]*border-right:\s*1px solid var\(--tr-grid-line\)/s)
    expect(css).toMatch(/@media\s*\(max-width:\s*700px\)[\s\S]*\.tr-exercise-grid td[^{]*\{[^}]*border:\s*1px solid var\(--tr-grid-line\)/s)
  })
})
