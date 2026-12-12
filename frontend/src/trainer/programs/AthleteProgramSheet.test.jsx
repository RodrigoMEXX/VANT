// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useStore } from '../../store/useStore.js'
import AthleteProgramSheet from './AthleteProgramSheet.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('opens assignment for the selected athlete only and offers creation beside it', () => {
  const before = useStore.getState()
  const plan = { id: 'p1', published: { version: 2, name: 'Fuerza', weeks: [{ id: 'w1' }] } }
  const athlete = { member: { id: 'a1', name: 'Atleta de prueba' }, levels: { plans: 'suggest' } }
  useStore.setState({ S: { ...before.S, trainerPrograms: { p1: plan } } })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<AthleteProgramSheet athlete={athlete} close={vi.fn()} openDraft={vi.fn()} />))
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.some(button => button.textContent === 'Crear programa')).toBe(true)
    expect(buttons.some(button => button.textContent === 'Editar entrenamiento')).toBe(false)
    act(() => buttons.find(button => button.textContent === 'Agregar Fuerza').click())
    expect([...host.querySelectorAll('[data-member-id]')].map(item => item.dataset.memberId)).toEqual(['a1'])
    expect(host.querySelector('[data-action="assign-program"]').disabled).toBe(true)
    act(() => host.querySelector('input[type="checkbox"]').click())
    expect(host.querySelector('[data-action="assign-program"]').disabled).toBe(false)
  } finally {
    act(() => root.unmount())
    useStore.setState({ S: before.S })
  }
})

it('keeps the edit entry visible when the athlete details omit sharing levels', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<AthleteProgramSheet athlete={{ member: { id: 'a1', name: 'Atleta' } }} close={vi.fn()} openDraft={vi.fn()} />))
    expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Editar entrenamiento')).toBe(false)
  } finally { act(() => root.unmount()) }
})
