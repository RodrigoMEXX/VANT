// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getMembers: vi.fn() }))
vi.mock('../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), getMembers: mocks.getMembers }))

import TrainerHome from './TrainerHome.jsx'
import { todayISO } from '../lib/format.js'
import { DEF, useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []
const agenda = [
  { id: 'a', memberId: 'ana', date: todayISO(), name: 'Pierna AM', routineId: 'am', revision: 'installed', status: 'scheduled' },
  { id: 'suggestion', memberId: 'ana', date: todayISO(), name: 'Sugerencia', pending: true, status: 'pending' },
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
  it('shows loading, linked count, attention, today agenda and athlete links without leaking unshared flags', async () => {
    let resolve
    mocks.getMembers.mockReturnValue(new Promise(done => { resolve = done }))
    const host = mount()
    expect(host.querySelector('[role=status]').textContent).toBe('Loading…')
    await act(async () => resolve({ today: todayISO(), members, agenda }))
    expect(host.querySelector('[data-team-metrics] dd').textContent).toBe('3')
    expect(host.textContent).not.toContain('%')
    expect(host.textContent).toContain('Pierna AM')
    expect(host.querySelector(`a[href="/trainer/calendar/session/ana?from=home&date=${todayISO()}&routine=am&revision=installed"]`)).toBeTruthy()
    expect(host.querySelector('[data-team-card=priorities] h2 span').textContent).toBe('1')
    expect(host.textContent).toContain('Awaiting acceptance')
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).not.toContain('-5 kg')
    expect(host.textContent).not.toContain('Privada')
  })

  it('shows five distinct team cards and selects real agenda dates without turning planned days into adherence', async () => {
    const today = todayISO()
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    const roster = members.map(row => ({ ...row, levels: { ...row.levels, workouts: 'view' } }))
    mocks.getMembers.mockResolvedValue({
      today, members: roster, agenda: [
        { ...agenda[0], date: today },
        { ...agenda[0], id: 'prior', date: yesterday, name: 'Upper PM', status: 'completed', occurrenceId: 'verified' },
        { ...agenda[0], id: 'prior-duplicate', date: yesterday, status: 'completed', occurrenceId: 'verified' },
        { ...agenda[0], id: 'unverified', date: yesterday, name: 'Unverified run', status: 'completed', bindingVerified: false },
        { ...agenda[0], id: 'excused', date: yesterday, name: 'Excused run', status: 'excused', occurrenceId: 'excused' },
        { ...agenda[1], date: yesterday },
      ],
    })
    const host = mount(); await settle()
    expect(host.querySelector('h1').textContent).toBe('Team')
    expect(host.querySelectorAll('[data-team-card]')).toHaveLength(5)
    expect(host.querySelector('[data-team-block=agenda] [data-team-card=sessions]')).toBeTruthy()
    expect(host.querySelector('[data-team-block=agenda] [data-team-card=agenda]')).toBeTruthy()
    expect([...host.querySelectorAll('[data-coach-stack=team-main] [data-team-card]')].map(el => el.dataset.teamCard)).toEqual(['sessions', 'agenda'])
    expect([...host.querySelectorAll('[data-coach-stack=team-side] [data-team-card]')].map(el => el.dataset.teamCard)).toEqual(['coverage', 'today', 'priorities'])
    expect(host.querySelector('[data-team-card=today] [data-team-today]')).toBeTruthy()
    expect(host.querySelector('[data-team-card=agenda] [data-team-today]')).toBeNull()
    expect(mocks.getMembers.mock.calls[0][0].to).toBe(today)
    expect(host.textContent).toContain('Team adherence is unavailable.')
    expect(host.textContent).not.toContain('Planned athlete-days')
    const previous = host.querySelector(`button[data-date="${yesterday}"]`)
    expect(previous.getAttribute('aria-pressed')).toBe('false')
    expect(previous.getAttribute('aria-label')).toContain('2 agenda sessions')
    expect(previous.getAttribute('aria-label')).toContain('1 verified completion')
    const current = host.querySelector(`button[data-date="${today}"]`)
    expect(current.getAttribute('aria-label')).toContain('Completion unverified')
    act(() => previous.focus())
    expect(host.querySelector('.trainer-chart-detail').textContent).toContain('1 verified completion')
    await act(async () => previous.click())
    expect(previous.getAttribute('aria-pressed')).toBe('true')
    expect(host.textContent).toContain('Upper PM')
    expect(host.textContent).not.toContain('Pierna AM')
  })

  it('summarizes today independently of the selected day and labels unverifiable outcomes', async () => {
    const today = todayISO()
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    const scheduled = { ...agenda[0], occurrenceId: 'scheduled' }
    const done = { ...scheduled, id: 'done', occurrenceId: 'done', status: 'completed' }
    const unknown = { ...done, id: 'unknown', occurrenceId: undefined, bindingVerified: false }
    const roster = members.map(row => ({ ...row, levels: { ...row.levels, workouts: 'view' } }))
    const unshared = { member: { id: 'unshared', name: 'Unshared' }, levels: { avatar: 'view', plans: 'off' } }
    mocks.getMembers.mockResolvedValue({
      today, members: [...roster, unshared],
      agenda: [scheduled, done, done, unknown, agenda[1], { ...scheduled, id: 'old', occurrenceId: 'old', date: yesterday }],
    })
    const host = mount(); await settle()
    const metrics = host.querySelector('[data-team-metrics]')
    expect([...metrics.querySelectorAll('dd')].map(node => node.textContent)).toEqual(['4', '–'])
    expect(metrics.textContent).not.toContain('Needs attention')
    expect(host.querySelector('[data-team-card=priorities] h2 span').textContent).toBe('1')
    const sessions = host.querySelector('[data-team-today]')
    expect(sessions.textContent).toContain('1/3')
    expect(sessions.textContent).toContain('Pending sessions1')
    expect(sessions.textContent).toContain('Other or unverified1')
    expect(host.querySelector('a[href="/trainer/athletes?filter=unshared"]').textContent).toContain('1')
    await act(async () => host.querySelector(`button[data-date="${yesterday}"]`).click())
    expect(sessions.textContent).toContain('1/3')
  })

  it('revalidates while Team is visible and replaces a revoked plan with the current roster', async () => {
    vi.useFakeTimers()
    try {
      // This tests one lease interval on the same date. Pin away from midnight:
      // crossing midnight changes the requested agenda scope and refreshes again.
      const noon = new Date()
      noon.setHours(12, 0, 0, 0)
      vi.setSystemTime(noon)
      const today = todayISO()
      mocks.getMembers.mockResolvedValue({ today, members: [members[0]], agenda: agenda.map(row => ({ ...row, date: today })) })
      const host = mount()
      await settle()
      expect(host.textContent).toContain('Pierna AM')
      mocks.getMembers.mockResolvedValue({ today,
        members: [{ ...members[0], levels: { metrics: 'view', plans: 'off' } }], agenda: [] })
      await act(async () => vi.advanceTimersByTimeAsync(120000))
      expect(mocks.getMembers).toHaveBeenCalledTimes(2)
      expect(host.textContent).not.toContain('Pierna AM')
      expect(host.textContent).toContain('No athlete plans are shared.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('refreshes the new agenda date when a visible roster lease crosses midnight without keeping revoked plans', async () => {
    vi.useFakeTimers()
    try {
      const boundary = new Date(2026, 11, 29, 23, 59, 0, 0)
      vi.setSystemTime(boundary)
      const today = todayISO()
      const revoked = [{ ...members[0], levels: { metrics: 'view', plans: 'off' } }]
      let resolveNewDate
      mocks.getMembers.mockResolvedValueOnce({ today, members: [members[0]], agenda: agenda.map(row => ({ ...row, date: today })) })
        .mockResolvedValueOnce({ today, members: revoked, agenda: [] })
        .mockImplementation(({ to }) => new Promise(resolve => {
          resolveNewDate = () => resolve({ today: to, members: revoked, agenda: [] })
        }))
      const host = mount()
      await settle()
      expect(host.textContent).toContain('Pierna AM')
      await act(async () => vi.advanceTimersByTimeAsync(120000))
      expect(mocks.getMembers).toHaveBeenCalledTimes(3)
      expect(mocks.getMembers.mock.calls.map(([range]) => range.to)).toEqual(['2026-12-29', '2026-12-29', '2026-12-30'])
      expect(host.textContent).not.toContain('Pierna AM')
      expect(host.querySelector('main').getAttribute('aria-busy')).toBe('true')
      await act(async () => resolveNewDate())
      expect(host.textContent).not.toContain('Pierna AM')
      expect(host.textContent).toContain('No athlete plans are shared.')
      expect(host.querySelector('time').dateTime).toBe('2026-12-30')
    } finally {
      vi.useRealTimers()
    }
  })

  it('displays observed zero adherence and clears aggregates when a lease refresh fails', async () => {
    vi.useFakeTimers()
    try {
      mocks.getMembers.mockResolvedValueOnce({ today: todayISO(), members, agenda, coachTeam: {
        readiness: { distribution: { favorable: 0, moderate: 0, low: 0, uncertain: 1, noData: 1 }, denominator: 2, assessed: 1 },
        adherence: { from: '2026-12-11', to: '2026-12-17', denominator: 2, permitted: 2, covered: 2,
          completed: 0, eligible: 3, percent: 0 },
      } }).mockRejectedValue(new Error('offline'))
      const host = mount()
      await settle()
      expect([...host.querySelectorAll('[data-team-metrics] dd')].at(-1).textContent).toBe('0%')
      const coverage = host.querySelector('[data-team-metrics] [aria-label="Adherence · 7 days"]')
      expect(coverage?.getAttribute('aria-valuenow')).toBe('0')
      expect(coverage?.getAttribute('aria-valuemax')).toBe('3')
      expect(host.querySelector('[data-team-card=coverage] strong').textContent).toBe('1/2')
      expect(host.querySelector('[data-team-card=coverage]').textContent).toContain('Low-confidence estimate')
      await act(async () => vi.advanceTimersByTimeAsync(120000))
      expect(host.textContent).not.toContain('0%')
      expect(host.querySelector('[data-state=error]')).toBeTruthy()
    } finally { vi.useRealTimers() }
  })

  it('counts a linked athlete once when a later gym link is paused', async () => {
    const active = { ...members[0], grantId: 'active' }
    const paused = { ...active, grantId: 'paused', paused: 'left-gym', gym: { id: 'gym2' } }
    mocks.getMembers.mockResolvedValue({ today: todayISO(), members: [active, paused], agenda })
    const host = mount(); await settle()
    expect(host.querySelector('[data-team-metrics] dd').textContent).toBe('1')
    expect(host.textContent).toContain('Shared agenda for 1 of 1 active athletes.')
  })

  it('renders empty and error states', async () => {
    mocks.getMembers.mockResolvedValueOnce({ today: todayISO(), members: [] })
    const empty = mount(); await settle()
    expect(empty.textContent).toContain('Nobody connected yet')

    mocks.getMembers.mockRejectedValueOnce(new Error('offline'))
    const failed = mount(); await settle()
    expect(failed.querySelector('[data-state="error"]')).toBeTruthy()
    expect(failed.textContent).toContain('Could not load the overview.')
    mocks.getMembers.mockResolvedValueOnce({ today: todayISO(), members: [members[2]] })
    await act(async () => failed.querySelector('button').click())
    expect(failed.querySelector('[data-team-metrics] dd').textContent).toBe('1')
    expect(failed.querySelector('[data-team-card=agenda]').textContent).toContain('Team agenda is unavailable.')
    expect(failed.querySelector('.trainer-team-chart')).toBeNull()
  })

  it('distinguishes an empty shared agenda from a refused request', async () => {
    mocks.getMembers.mockResolvedValueOnce({ today: todayISO(), members, agenda: [] })
    const empty = mount(); await settle()
    expect(empty.querySelector('button[aria-pressed=true]').getAttribute('aria-label')).toContain('0 agenda sessions')
    expect(empty.textContent).toContain('No shared agenda entries for this date.')

    mocks.getMembers.mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }))
    const denied = mount(); await settle()
    expect(denied.querySelector('[data-state="unauthorized"] [role=alert]').textContent).toBe('Team data is not shared with you.')
    expect(denied.querySelector('.trainer-team-chart')).toBeNull()
  })
})
