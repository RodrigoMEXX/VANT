// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api } from '../lib/api.js'
import { setLang } from '../lib/i18n.js'
import CoachScheduleRequests from './CoachScheduleRequests.jsx'

vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ user: { id: 'coach' } }) }))
vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('lets the coach approve safe moves and routes other requests to the programme editor', async () => {
  await setLang('es')
  const host = document.createElement('div')
  const root = createRoot(host)
  const onChanged = vi.fn()
  const request = { id: 'one', sourceDate: '2026-12-01', targetDate: '2026-12-03',
    routineId: 'r', routineName: 'Fuerza', member: { name: 'Ana' }, status: 'pending', sameWeek: true }
  api.mockResolvedValueOnce({ requests: [request, { ...request, id: 'two', sameWeek: false, targetDate: '2026-12-09' }] })
    .mockResolvedValueOnce({})
  try {
    await act(async () => root.render(<CoachScheduleRequests onChanged={onChanged} />))
    const actions = [...host.querySelectorAll('button')].filter(b => b.textContent === 'Aprobar')
    expect(actions).toHaveLength(1)
    expect(host.textContent).toContain('Fuera de la semana programada')
    await act(async () => actions[0].click())
    expect(api).toHaveBeenLastCalledWith('/api/trainer/schedule-requests/answer', {
      method: 'POST', body: JSON.stringify({ id: 'one', accept: true }),
    })
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(host.textContent).not.toContain('Aprobar')
  } finally {
    act(() => root.unmount())
  }
})

it('shows terminal reason, closes stale requests without offering approval, and refreshes on stale permission', async () => {
  await setLang('en')
  const host = document.createElement('div')
  const root = createRoot(host)
  const request = { id: 'old', sourceDate: '2026-12-01', targetDate: '2026-12-03', routineId: 'r', routineName: 'Strength', member: { name: 'QA Athlete' }, status: 'expired', reason: 'target-past', needsClosure: true, sameWeek: true, canApply: false }
  const live = { ...request, id: 'live', status: 'pending', reason: null, canApply: true, needsClosure: false }
  api.mockReset().mockResolvedValueOnce({ requests: [request, live] }).mockResolvedValueOnce({ request: { ...request, needsClosure: false } })
    .mockRejectedValueOnce({ data: { code: 'no-request' } }).mockResolvedValueOnce({ requests: [] })
  try {
    await act(async () => root.render(<CoachScheduleRequests />))
    expect(host.textContent).toContain('Expired requests')
    expect(host.textContent).toContain('Requested date has passed')
    const close = [...host.querySelectorAll('button')].find(button => button.textContent === 'Close request')
    expect(close).toBeTruthy()
    await act(async () => close.click())
    expect(api).toHaveBeenLastCalledWith('/api/trainer/schedule-requests/answer', { method: 'POST', body: JSON.stringify({ id: 'old', accept: false }) })
    expect(host.textContent).not.toContain('Expired requests')
    const approve = [...host.querySelectorAll('button')].find(button => button.textContent === 'Approve')
    await act(async () => approve.click())
    expect(api).toHaveBeenLastCalledWith('/api/trainer/schedule-requests', expect.objectContaining({ cache: 'no-store' }))
    expect(host.textContent).toContain('Request is no longer available')
    expect(host.textContent).not.toContain('Approve')
  } finally { act(() => root.unmount()) }
})

it('accepts only one decision even if activated twice before React commits the disabled buttons', async () => {
  await setLang('en')
  const answer = Promise.withResolvers()
  const host = document.createElement('div')
  const root = createRoot(host)
  const onChanged = vi.fn()
  const request = { id: 'one', sourceDate: '2026-12-01', targetDate: '2026-12-03', routineId: 'r',
    routineName: 'QA Strength', member: { id: 'a', name: 'QA Athlete' }, status: 'pending', sameWeek: true, canApply: true }
  api.mockReset().mockResolvedValueOnce({ requests: [request] }).mockReturnValue(answer.promise)
  try {
    await act(async () => root.render(<CoachScheduleRequests onChanged={onChanged} compact />))
    const approve = [...host.querySelectorAll('button')].find(button => button.textContent === 'Approve')
    await act(async () => { approve.click(); approve.click() })
    expect(api.mock.calls.filter(([path]) => path.endsWith('/answer'))).toHaveLength(1)
    await act(async () => answer.resolve({ request: { ...request, status: 'accepted' } }))
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(host.querySelector('details').open).toBe(true)
    expect(host.textContent).toContain('No pending requests.')
  } finally {
    act(() => root.unmount())
  }
})
