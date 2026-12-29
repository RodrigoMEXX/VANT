// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getMembers: vi.fn(), getAgendaSession: vi.fn(), api: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), getMembers: mocks.getMembers, getAgendaSession: mocks.getAgendaSession }))

vi.mock('../../lib/api.js', async importOriginal => ({ ...(await importOriginal()), api: mocks.api }))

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
  document.body.innerHTML = ''; mocks.getMembers.mockReset(); mocks.getAgendaSession.mockReset(); mocks.api.mockReset()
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


  it.each([
    ['Approve', true, 'pending'],
    ['Reject', false, 'pending'],
    ['Close request', false, 'expired'],
  ])('keeps the calendar and request panel mounted while %s updates its agenda', async (label, accept, status) => {
    const answer = Promise.withResolvers()
    const refresh = Promise.withResolvers()
    const existing = { id: 'request-1', member: members[0].member, routineName: 'QA Fuerza', routineId: 'one',
      sourceDate: '2026-11-23', targetDate: '2026-11-24', sameWeek: true, status,
      canApply: status === 'pending', needsClosure: status === 'expired', reason: status === 'expired' ? 'target-past' : null }
    const other = { ...existing, id: 'request-2', routineName: 'QA Other', status: 'pending', canApply: true, needsClosure: false, reason: null }
    const original = { today: '2026-11-23', members, agenda }
    const updated = { ...original, agenda: accept ? agenda.map(row => row.id === 'am' ? { ...row, date: '2026-11-24' } : row) : agenda }
    mocks.getMembers.mockResolvedValueOnce(original).mockReturnValueOnce(refresh.promise)
    mocks.api.mockResolvedValueOnce({ requests: [existing, other] }).mockReturnValueOnce(answer.promise)
    const host = mount('/trainer/calendar?week=2026-11-23&athlete=ana&program=p1&panel=requests'); await settle()
    const main = host.querySelector('main')
    const calendar = host.querySelector('.trainer-calendar-days')
    const survivor = [...host.querySelectorAll('.tr-req')].find(row => row.textContent.includes('QA Other'))
    const chosen = [...host.querySelectorAll('.tr-req')].find(row => row.textContent.includes('QA Fuerza'))
    const button = [...chosen.querySelectorAll('button')].find(button => button.textContent === label)
    calendar.scrollTop = 25
    await act(async () => button.click())
    expect(mocks.api.mock.calls.filter(([path]) => path.endsWith('/answer'))).toHaveLength(1)
    expect(mocks.api).toHaveBeenLastCalledWith('/api/trainer/schedule-requests/answer', {
      method: 'POST', body: JSON.stringify({ id: 'request-1', accept }),
    })
    expect(button.disabled).toBe(true)
    await act(async () => answer.resolve({ request: { ...existing, status: accept ? 'accepted' : status === 'expired' ? 'expired' : 'rejected' } }))
    expect(main.dataset.state).toBe('ready')
    expect(main.getAttribute('aria-busy')).toBe('false')
    expect(host.querySelector('.trainer-calendar-days')).toBe(calendar)
    expect(calendar.scrollTop).toBe(25)
    expect(host.textContent).not.toContain('Loading…')
    expect(host.textContent).not.toContain('QA Fuerza')
    expect([...host.querySelectorAll('.tr-req')].find(row => row.textContent.includes('QA Other'))).toBe(survivor)
    expect(mocks.getMembers).toHaveBeenCalledTimes(2)
    await act(async () => refresh.resolve(updated))
    expect(host.querySelector('.trainer-calendar-days')).toBe(calendar)
    expect([...host.querySelectorAll('.tr-req')].find(row => row.textContent.includes('QA Other'))).toBe(survivor)
    expect([...host.querySelectorAll('select')].map(control => control.value)).toEqual(['ana', 'p1'])
    expect(host.querySelector('input[type=date]').value).toBe('2026-11-23')
    if (accept) expect(host.querySelector('article time[datetime="2026-11-24"]').closest('article').textContent).toContain('AM')
    expect(mocks.api.mock.calls.filter(([path]) => path === '/api/trainer/schedule-requests')).toHaveLength(1)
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
