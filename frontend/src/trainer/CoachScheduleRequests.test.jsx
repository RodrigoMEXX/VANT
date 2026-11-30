// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api } from '../lib/api.js'
import CoachScheduleRequests from './CoachScheduleRequests.jsx'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('lets the coach approve safe moves and routes other requests to the programme editor', async () => {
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
