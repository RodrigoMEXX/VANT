// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEF, useStore } from '../../store/useStore.js'
import ProgramList from './ProgramList.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []

beforeEach(() => {
  document.body.innerHTML = ''
  const S = clone(DEF)
  S.trainerPrograms = {
    old: { id: 'old', name: 'Anterior', version: 1, updatedAt: 1, weeks: [{ id: 'w1', sessions: [] }] },
    recent: { id: 'recent', name: 'Reciente', version: 2, updatedAt: 2, weeks: [{ id: 'w2', sessions: [] }] },
  }
  useStore.setState({ S, ready: true })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('ProgramList', () => {
  it('renders a stable sorted snapshot from the store without entering a render loop', () => {
    const host = document.createElement('div'); document.body.appendChild(host)
    const root = createRoot(host); mounted.push(root)
    act(() => root.render(<MemoryRouter><ProgramList /></MemoryRouter>))
    expect([...host.querySelectorAll('.tr-program-card strong')].map(node => node.textContent)).toEqual(['Reciente', 'Anterior'])
    expect(host.textContent).toContain('Nuevo programa')
  })

  it('creates a programme with an immediately editable blank session', () => {
    const host = document.createElement('div'); document.body.appendChild(host)
    const root = createRoot(host); mounted.push(root)
    act(() => root.render(<MemoryRouter><ProgramList /></MemoryRouter>))
    act(() => [...host.querySelectorAll('button')].find(button => button.textContent === 'Nuevo programa').click())
    const created = Object.values(useStore.getState().S.trainerPrograms).find(program => program.name === 'Nuevo programa')
    expect(created.weeks[0].sessions).toEqual([
      expect.objectContaining({ weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [] }),
    ])
  })
})
