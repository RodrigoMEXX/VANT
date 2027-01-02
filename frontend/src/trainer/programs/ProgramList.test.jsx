// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLang } from '../../lib/i18n.js'
import { DEF, useStore } from '../../store/useStore.js'
import ProgramList from './ProgramList.jsx'
import { createBlankTrainerWeek, createTrainerProgram } from './model.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []

beforeEach(async () => {
  await setLang('es')
  document.body.innerHTML = ''
  const S = clone(DEF)
  S.trainerPrograms = {
    old: { id: 'old', name: 'Anterior', version: 1, updatedAt: 1, weeks: [{ id: 'w1', sessions: [] }] },
    recent: { id: 'recent', name: 'Reciente', version: 2, updatedAt: 2, weeks: [{ id: 'w2', sessions: [] }] },
  }
  useStore.setState({ S, ready: true })
})
afterEach(async () => { for (const root of mounted.splice(0)) act(() => root.unmount()); await setLang('en') })

describe('ProgramList', () => {
  it('groups old empty conflicts for recovery without hiding distinct, assigned or orphaned edits', () => {
    const original = createTrainerProgram({ id: 'plan', name: 'Nuevo programa', now: 10,
      weeks: [createBlankTrainerWeek({ weekId: 'w', sessionId: 's' })] })
    const oldCopy = { ...clone(original), id: 'plan-conflict-abc', name: 'Nuevo programa (conflict)', updatedAt: 12 }
    const realEdit = { ...clone(oldCopy), id: 'plan-conflict-edit', updatedAt: 14 }
    realEdit.weeks[0].sessions[0].exercises.push({ id: 'exercise', name: 'Sentadilla' })
    const assigned = { ...clone(oldCopy), id: 'plan-conflict-assigned' }
    const orphan = { ...clone(oldCopy), id: 'missing-conflict-orphan' }
    const programs = Object.fromEntries([{ ...original, name: 'Fuerza' }, oldCopy, realEdit, assigned, orphan].map(p => [p.id, p]))
    useStore.setState(state => ({ S: { ...state.S, trainerPrograms: programs,
      trainerProgramAssignments: { a: { programId: assigned.id } } } }))
    const host = document.createElement('div'); document.body.appendChild(host)
    const root = createRoot(host); mounted.push(root)
    act(() => root.render(<MemoryRouter><ProgramList /></MemoryRouter>))
    expect(host.querySelectorAll('main > .trainer-home-grid .tr-program-card')).toHaveLength(4)
    const recovery = host.querySelector('details')
    expect(recovery.open).toBe(false)
    expect(recovery.querySelectorAll('.tr-program-card')).toHaveLength(1)
    expect(useStore.getState().S.trainerPrograms[oldCopy.id]).toEqual(oldCopy)
  })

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

it('removes a program from the directory and restores it with its assignments intact', () => {
  const confirm = window.confirm
  window.confirm = vi.fn(() => true)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); mounted.push(root)
  const assignments = { a: { programId: 'recent' } }
  useStore.setState(state => ({ S: { ...state.S, trainerProgramAssignments: assignments } }))
  try {
    act(() => root.render(<MemoryRouter><ProgramList /></MemoryRouter>))
    act(() => host.querySelector('[aria-label="Eliminar Reciente"]').click())
    expect(host.querySelector('[aria-label="Eliminar Reciente"]')).toBeNull()
    expect(useStore.getState().S.trainerPrograms.recent.status).toBe('archived')
    expect(useStore.getState().S.trainerProgramAssignments).toEqual(assignments)
    act(() => [...host.querySelectorAll('button')].find(btn => btn.textContent === 'Recuperar').click())
    expect(host.querySelector('[aria-label="Eliminar Reciente"]')).not.toBeNull()
  } finally { window.confirm = confirm }
})
