// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getMembers: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), getMembers: mocks.getMembers }))

import TrainerCalendar from './TrainerCalendar.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []
const members = [{ member: { id: 'ana', name: 'Ana' }, levels: { plans: 'view' }, summary: { shares: ['plans'], flags: [] } }]
const programs = { p1: { id: 'p1', version: 1, published: { version: 1, weeks: [{ id: 'w1', sessions: [
  { id: 'pm', weekday: 1, slot: 'PM', name: 'PM', exercises: [] },
  { id: 'am', weekday: 1, slot: 'AM', name: 'AM', exercises: [] },
] }] } } }
const assignments = { a1: { id: 'a1', programId: 'p1', version: 1, memberId: 'ana', startDate: '2026-11-23', initialWeek: 1, status: 'active' } }

function mount() {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); mounted.push(root)
  act(() => root.render(<MemoryRouter><TrainerCalendar /></MemoryRouter>))
  return host
}
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

beforeEach(() => {
  document.body.innerHTML = ''; mocks.getMembers.mockReset()
  const S = clone(DEF); S.trainerPrograms = programs; S.trainerProgramAssignments = assignments
  useStore.setState({ S, ready: true, user: { id: 'trainer' } })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerCalendar', () => {
  it('shows the next sessions in AM/PM order and links to the athlete', async () => {
    mocks.getMembers.mockResolvedValue({ today: '2026-11-23', members })
    const host = mount(); await settle()
    const entries = [...host.querySelectorAll('[data-agenda-item]')]
    expect(entries.map(entry => entry.textContent)).toEqual([expect.stringContaining('AM'), expect.stringContaining('PM')])
    expect(host.querySelector('a[href="/trainer/athletes/ana"]')).toBeTruthy()
  })

  it('shows loading, empty and error states', async () => {
    let resolve
    mocks.getMembers.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const loading = mount(); expect(loading.textContent).toContain('Cargando calendario')
    await act(async () => resolve({ today: '2026-11-23', members: [] }))
    expect(loading.textContent).toContain('No hay sesiones programadas')

    mocks.getMembers.mockRejectedValueOnce(new Error('offline'))
    const failed = mount(); await settle()
    expect(failed.textContent).toContain('No pudimos cargar el calendario')
  })
})
