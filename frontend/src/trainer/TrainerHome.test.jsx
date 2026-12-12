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
const agenda = [
  { id: 'a', memberId: 'ana', date: '2026-11-23', name: 'Pierna AM', routineId: 'am', revision: 'installed', status: 'scheduled' },
  { id: 'suggestion', memberId: 'ana', date: '2026-11-23', name: 'Sugerencia', pending: true, status: 'pending' },
]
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
  const S = clone(DEF)
  useStore.setState({ S, ready: true, user: { id: 'trainer' } })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerHome', () => {
  it('shows loading, independent weekly counts, attention, today agenda and athlete links without leaking unshared flags', async () => {
    let resolve
    mocks.getMembers.mockReturnValue(new Promise(done => { resolve = done }))
    const host = mount()
    expect(host.querySelector('[role=status]').textContent).toBe('Loading…')
    await act(async () => resolve({ today: '2026-11-23', members, agenda }))
    expect([...host.querySelectorAll('[data-summary] dd')].map(node => node.textContent)).toEqual(['3', '3', '6'])
    expect(host.textContent).not.toContain('%')
    expect(host.textContent).toContain('Pierna AM')
    expect(host.querySelector('a[href="/trainer/calendar/session/ana?from=home&date=2026-11-23&routine=am&revision=installed"]')).toBeTruthy()
    expect(host.querySelector('.trainer-panel-heading h2 span').textContent).toBe('1')
    expect(host.textContent).toContain('Awaiting acceptance')
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).not.toContain('-5 kg')
    expect(host.textContent).not.toContain('Privada')
  })

  it('renders empty and error states', async () => {
    mocks.getMembers.mockResolvedValueOnce({ today: '2026-11-23', members: [] })
    const empty = mount(); await settle()
    expect(empty.textContent).toContain('Nobody connected yet')

    mocks.getMembers.mockRejectedValueOnce(new Error('offline'))
    const failed = mount(); await settle()
    expect(failed.querySelector('[data-state="error"]')).toBeTruthy()
    expect(failed.textContent).toContain('Could not load the overview.')
    mocks.getMembers.mockResolvedValueOnce({ today: '2026-11-23', members: [members[2]] })
    await act(async () => failed.querySelector('button').click())
    expect(failed.querySelector('[data-summary=recorded] dd').textContent).toBe('—')
    expect(failed.querySelector('[data-summary=planned] dd').textContent).toBe('—')
    expect(failed.querySelector('#trainer-metrics-context').textContent).toContain('A dash indicates no shared value.')
  })

  it('shows a reported zero distinctly from an absent value in the same week', async () => {
    const zero = { ...members[0], summary: { ...members[0].summary, week: { done: 0 } } }
    mocks.getMembers.mockResolvedValue({ today: '2026-11-23', members: [zero, members[2]] })
    const host = mount(); await settle()
    expect(host.querySelector('[data-summary=recorded] dd').textContent).toBe('0')
    expect(host.querySelector('[data-summary=planned] dd').textContent).toBe('—')
    expect(host.querySelector('time').dateTime).toBe('2026-11-23')
  })
})
