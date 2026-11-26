// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sheet = vi.hoisted(() => ({ create: vi.fn(), remove: vi.fn() }))
const catalogue = [
  { id: 'bench', n: 'Bench press', bp: 'chest', eq: 'barbell', gif: 'bench.mp4' },
  { id: 'row', n: 'Cable row', bp: 'back', eq: 'cable' },
  { id: 'squat', n: 'Goblet squat', bp: 'legs', eq: 'dumbbell' },
]

vi.mock('../../sheets.jsx', () => ({
  customExSheet: sheet.create,
  deleteCustomEx: sheet.remove,
}))
vi.mock('../../lib/exercises.js', async importOriginal => {
  const actual = await importOriginal()
  return {
    ...actual,
    BODYPARTS: ['back', 'chest', 'legs'],
    allExercises: state => [...(Array.isArray(state?.customEx) ? state.customEx : []), ...catalogue],
    equipmentOf: list => [...new Set(list.map(exercise => exercise.eq).filter(Boolean))].sort(),
    isCustomEx: exercise => exercise?.custom === true,
    searchExercises: (list, query) => {
      const needle = query.trim().toLowerCase()
      return needle ? list.filter(exercise => [exercise.n, exercise.bp, exercise.eq].some(value => value?.toLowerCase().includes(needle))) : list
    },
  }
})

import TrainerLibrary from './TrainerLibrary.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounted = []
const own = [
  { id: 'custom-a', n: 'My incline press', bp: 'chest', eq: 'dumbbell', custom: true },
  { id: 'custom-b', n: 'My cable pull', bp: 'back', eq: 'cable', custom: true },
]

const clone = value => JSON.parse(JSON.stringify(value))
function render() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<TrainerLibrary />))
  return host
}
const click = element => act(() => element.click())
const input = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
})
const change = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event('change', { bubbles: true }))
})

beforeEach(() => {
  document.body.innerHTML = ''
  sheet.create.mockReset()
  sheet.remove.mockReset()
  const S = clone(DEF)
  S.customEx = clone(own)
  useStore.setState({ S, ready: true })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerLibrary', () => {
  it('shows personal exercises before the read-only catalogue and opens native actions only for personal rows', () => {
    const host = render()
    expect(host.textContent).toContain('Biblioteca del entrenador')
    expect(host.textContent).toContain('Nuevo ejercicio')
    expect(host.textContent).toContain('Mis ejercicios')
    expect(host.textContent).toContain('Catálogo')
    expect(host.querySelector('#tr-catalogue-exercises').textContent).toBe('Catálogo de openGym')
    const rows = [...host.querySelectorAll('[data-library-exercise]')]
    expect(rows.map(row => row.dataset.libraryExercise)).toEqual(['custom-a', 'custom-b', 'bench', 'row', 'squat'])
    expect(rows.slice(0, 2).every(row => row.dataset.source === 'own')).toBe(true)
    expect(rows.slice(2).every(row => row.dataset.source === 'catalogue')).toBe(true)

    click(host.querySelector('[data-action="new-exercise"]'))
    expect(sheet.create).toHaveBeenCalledWith(null, expect.any(Function), '')

    click(host.querySelector('[data-library-exercise="custom-a"] [data-action="edit-exercise"]'))
    expect(sheet.create).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'custom-a' }), expect.any(Function))
    click(host.querySelector('[data-library-exercise="custom-a"] [data-action="delete-exercise"]'))
    expect(sheet.remove).toHaveBeenCalledWith(expect.objectContaining({ id: 'custom-a' }))

    expect(host.querySelector('[data-library-exercise="bench"] [data-action="edit-exercise"]')).toBeNull()
    expect(host.querySelector('[data-library-exercise="bench"] [data-action="delete-exercise"]')).toBeNull()
  })

  it('combines search, source, body-part and equipment filters', () => {
    const host = render()
    click(host.querySelector('[data-source-filter="own"]'))
    input(host.querySelector('[data-field="library-query"]'), 'pull')
    change(host.querySelector('[data-field="library-body-part"]'), 'back')
    change(host.querySelector('[data-field="library-equipment"]'), 'cable')

    expect([...host.querySelectorAll('[data-library-exercise]')].map(row => row.dataset.libraryExercise)).toEqual(['custom-b'])
    expect(host.querySelector('[data-library-exercise="row"]')).toBeNull()
  })

  it('survives malformed personal state and explains the empty personal section', () => {
    useStore.setState(state => ({ S: { ...state.S, customEx: { broken: true } } }))
    const host = render()
    expect(host.querySelector('[data-empty-own]')).not.toBeNull()
    expect(host.querySelectorAll('[data-library-exercise]')).toHaveLength(3)
  })
})
