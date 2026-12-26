// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getMembers: vi.fn(), getAgendaSession: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), getMembers: mocks.getMembers, getAgendaSession: mocks.getAgendaSession }))

import TrainerSession from './TrainerSession.jsx'
import TrainerCalendar from './TrainerCalendar.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []
const members = [{ member: { id: 'ana', name: 'Ana' }, levels: { plans: 'view' }, summary: { shares: ['plans'], flags: [] } }]
const session = { memberId: 'ana', date: '2026-11-23', programId: 'p1', programName: 'Plan sintético', week: 1, total: 2, status: 'scheduled' }
const agenda = [
  { ...session, id: 'pm', name: 'PM', slotLabel: 'PM', routineId: 'two', revision: 'two-revision', position: 2 },
  { ...session, id: 'am', name: 'AM', slotLabel: 'AM', routineId: 'one', revision: 'one-revision', position: 1 },
  { ...session, id: 'another', memberId: 'sol', name: 'Sesión Sol', programId: 'p2', programName: 'Plan de Sol', status: 'unknown' },
]
function Location() {
  return <output>{useLocation().pathname + useLocation().search}</output>
}
function mount(path = '/trainer/calendar?week=2026-11-23') {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host); mounted.push(root)
  act(() => root.render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/trainer/calendar" element={<TrainerCalendar />} />
    <Route path="/trainer/calendar/session/:id" element={<TrainerSession />} />
    <Route path="/trainer/athletes/:id" element={<Location />} />
  </Routes></MemoryRouter>))
  return host
}
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

beforeEach(() => {
  document.body.innerHTML = ''; mocks.getMembers.mockReset(); mocks.getAgendaSession.mockReset()
  const S = clone(DEF)
  useStore.setState({ S, ready: true, user: { id: 'trainer' } })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerCalendar', () => {
  it('distinguishes double sessions, resolves the selected shift and keeps week and filters on return', async () => {
    mocks.getMembers.mockResolvedValue({ today: '2026-11-23', members, agenda })
    mocks.getAgendaSession.mockResolvedValue({ session: { ...agenda[0], status: 'unknown' },
      prescription: { routines: [{ id: 'two', name: 'PM', ex: [] }], customEx: [], unit: 'kg' },
      member: members[0].member, editable: false })
    const host = mount('/trainer/calendar?week=2026-11-24&athlete=ana&program=p1'); await settle()
    const entries = [...host.querySelectorAll('[data-agenda-item]')]
    expect(entries.map(entry => entry.textContent)).toEqual([expect.stringContaining('Session 1 of 2'), expect.stringContaining('Session 2 of 2')])
    expect(entries[1].getAttribute('href')).toContain('routine=two&revision=two-revision')
    await act(async () => entries[1].click())
    expect(mocks.getAgendaSession).toHaveBeenCalledWith('ana', { date: '2026-11-23', routine: 'two', revision: 'two-revision' }, expect.anything())
    expect(host.querySelector('h1').textContent).toBe('PM')
    expect(host.textContent).toContain('No training log could be verified')
    expect(host.textContent).not.toContain('Edit prescription')
    const back = host.querySelector('a[href="/trainer/calendar?week=2026-11-24&athlete=ana&program=p1"]')
    await act(async () => back.click())
    expect(host.querySelector('input[type=date]').value).toBe('2026-11-24')
    expect([...host.querySelectorAll('select')].map(filter => filter.value)).toEqual(['ana', 'p1'])
  })

  it('requests the selected week, returns to today and clears empty filters', async () => {
    mocks.getMembers.mockResolvedValue({ today: '2026-11-23', members, agenda })
    const host = mount('/trainer/calendar?week=2026-11-23&program=none'); await settle()
    expect(host.textContent).toContain('No sessions match the filters')
    await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === 'Clear filters').click())
    expect(host.querySelectorAll('[data-agenda-item]')).toHaveLength(3)
    await act(async () => host.querySelector('[aria-label="Next week"]').click())
    expect(mocks.getMembers).toHaveBeenLastCalledWith({ from: '2026-11-30', to: '2026-12-06' }, expect.any(AbortSignal))
    await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === 'Today').click())
    expect(mocks.getMembers).toHaveBeenLastCalledWith({ from: '2026-11-23', to: '2026-11-29' }, expect.any(AbortSignal))
  })

  it('falls back to the plan with date and filters when an exact session went stale', async () => {
    mocks.getAgendaSession.mockResolvedValue({ session: null })
    const host = mount('/trainer/calendar/session/ana?from=calendar&week=2026-11-23&athlete=ana&date=2026-11-23&routine=one&revision=old')
    await settle()
    expect(host.querySelector('output').textContent).toBe('/trainer/athletes/ana?from=calendar&week=2026-11-23&athlete=ana&date=2026-11-23&tab=plan&sessionChanged=1')
  })

  it('shows a revoked-permission error without revealing a prescription', async () => {
    mocks.getAgendaSession.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }))
    const host = mount('/trainer/calendar/session/ana?date=2026-11-23&routine=one&revision=old')
    await settle()
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(host.textContent).not.toContain('Prescription')
    expect(host.textContent).not.toContain('Edit prescription')
  })

  it('shows loading, empty and error states', async () => {
    let resolve
    mocks.getMembers.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const loading = mount(); expect(loading.textContent).toContain('Loading…')
    await act(async () => resolve({ today: '2026-11-23', members: [] }))
    expect(loading.textContent).toContain('No scheduled sessions')

    mocks.getMembers.mockRejectedValueOnce(new Error('offline'))
    const failed = mount(); await settle()
    expect(failed.textContent).toContain('Could not load the calendar.')
  })
})
