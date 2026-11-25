// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getMembers: vi.fn() }))
vi.mock('../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), getMembers: mocks.getMembers }))

import TrainerHome from './TrainerHome.jsx'
import { DEF, useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []
const program = {
  id: 'p1', version: 1,
  published: { version: 1, weeks: [{ id: 'w1', sessions: [{ id: 'am', weekday: 1, slot: 'AM', name: 'Pierna AM', exercises: [] }] }] },
}
const assignments = { a1: { id: 'a1', programId: 'p1', version: 1, memberId: 'ana', startDate: '2026-11-23', initialWeek: 1, status: 'active' } }
const members = [
  { member: { id: 'ana', name: 'Ana' }, levels: { metrics: 'view', plans: 'view' }, summary: { shares: ['metrics', 'plans'], week: { done: 2, planned: 4 }, flags: [{ kind: 'missed', n: 1 }] } },
  { member: { id: 'sol', name: 'Sol' }, levels: { metrics: 'view', plans: 'view' }, summary: { shares: ['metrics', 'plans'], week: { done: 1, planned: 2 }, flags: [{ kind: 'pr', n: 1 }] } },
  { member: { id: 'privada', name: 'Privada' }, levels: { metrics: 'off', bodyweight: 'off', plans: 'view' }, summary: { shares: ['plans'], flags: [{ kind: 'weight', delta: -5 }] } },
]

function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<MemoryRouter><TrainerHome /></MemoryRouter>))
  return host
}
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

beforeEach(() => {
  document.body.innerHTML = ''; mocks.getMembers.mockReset()
  const S = clone(DEF); S.trainerPrograms = { p1: program }; S.trainerProgramAssignments = assignments
  useStore.setState({ S, ready: true, user: { id: 'trainer' } })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerHome', () => {
  it('shows loading, four summaries, attention, today agenda and athlete links without leaking unshared flags', async () => {
    let resolve
    mocks.getMembers.mockReturnValue(new Promise(done => { resolve = done }))
    const host = mount()
    expect(host.textContent).toContain('Cargando panel')
    await act(async () => resolve({ today: '2026-11-23', members }))
    expect([...host.querySelectorAll('[data-summary]')]).toHaveLength(4)
    expect(host.textContent).toContain('3')
    expect(host.textContent).toContain('50%')
    expect(host.textContent).toContain('Pierna AM')
    expect(host.querySelector('a[href="/trainer/athletes/ana"]')).toBeTruthy()
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).not.toContain('-5 kg')
    expect(host.textContent).not.toContain('Privada')
  })

  it('renders empty and error states', async () => {
    mocks.getMembers.mockResolvedValueOnce({ today: '2026-11-23', members: [] })
    const empty = mount(); await settle()
    expect(empty.textContent).toContain('Todavía no tienes clientes conectados')

    mocks.getMembers.mockRejectedValueOnce(new Error('offline'))
    const failed = mount(); await settle()
    expect(failed.querySelector('[data-state="error"]')).toBeTruthy()
    expect(failed.textContent).toContain('No pudimos cargar el panel')
  })
})
