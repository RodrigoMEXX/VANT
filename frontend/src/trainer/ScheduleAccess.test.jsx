// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../lib/api.js'
import { useStore } from '../store/useStore.js'
import { useAssignedScheduleRequests } from '../components/AssignedScheduleRequest.jsx'
import CoachScheduleRequests from './CoachScheduleRequests.jsx'

vi.mock('../lib/api.js', async original => ({ ...await original(), api: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const result = { requests: [{ id: 'one', status: 'pending', routineName: 'Synthetic lift', sameWeek: true,
  member: { id: 'athlete', name: 'QA Athlete' }, sourceDate: '2026-12-01', targetDate: '2026-12-02' }] }
let host, root
const render = node => act(async () => root.render(node))
const click = text => act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === text).click())
const grants = grantId => [{ member: { id: 'athlete' }, grantId, levels: { plans: 'apply' } }]
function Athlete({ enabled = true, refresh }) {
  const { requests } = useAssignedScheduleRequests(enabled, refresh)
  return <div>{requests.map(r => r.routineName)}</div>
}
beforeEach(() => {
  host = document.createElement('div')
  root = createRoot(host)
  useStore.setState({ user: { id: 'one' }, supervisedLive: true })
  api.mockReset().mockResolvedValueOnce(result)
})
afterEach(() => act(() => root.unmount()))

it.each([401, 403, 404])('L2 clears coach and athlete rows on GET %i', async status => {
  await render(<CoachScheduleRequests />)
  expect(host.textContent).toContain('QA Athlete')
  api.mockRejectedValueOnce({ status })
  await click('Refresh requests')
  expect(host.textContent).not.toContain('QA Athlete')
  expect(host.textContent).not.toContain('Approve')
  api.mockResolvedValueOnce(result)
  await render(<Athlete refresh={1} />)
  expect(host.textContent).toContain('Synthetic lift')
  api.mockRejectedValueOnce({ status })
  await render(<Athlete refresh={2} />)
  expect(host.textContent).not.toContain('Synthetic lift')
})

it('L2 ignores old GET success after a newer denial', async () => {
  const slow = Promise.withResolvers()
  api.mockReset().mockReturnValueOnce(slow.promise).mockRejectedValueOnce({ status: 403 })
  await render(<CoachScheduleRequests />)
  await click('Refresh requests')
  await act(async () => slow.resolve(result))
  expect(host.textContent).not.toContain('QA Athlete')
  expect(host.querySelector('[role=alert]')).toBeTruthy()
})

it.each(['user', 'grant'])('L2 clears on %s change and ignores prior POST and GET', async change => {
  const pending = Promise.withResolvers(), changed = vi.fn()
  const show = id => render(<CoachScheduleRequests members={grants(id)} onChanged={changed} />)
  await show('g1')
  api.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ requests: [] })
  await click('Reject')
  if (change === 'user') await act(async () => useStore.setState({ user: { id: 'two' } }))
  else await show('g2')
  expect(host.textContent).not.toContain('QA Athlete')
  await act(async () => pending.resolve({}))
  expect(changed).not.toHaveBeenCalled()
  expect(host.textContent).not.toContain('QA Athlete')
})

it('L2 hides athlete rows on disconnect, even with an older response outstanding', async () => {
  await render(<Athlete refresh={1} />)
  expect(host.textContent).toContain('Synthetic lift')
  const old = Promise.withResolvers()
  api.mockReturnValueOnce(old.promise)
  await render(<Athlete refresh={2} />)
  await act(async () => useStore.setState({ supervisedLive: false }))
  await act(async () => old.resolve(result))
  expect(host.textContent).not.toContain('Synthetic lift')
  await render(<Athlete enabled={false} />)
  expect(host.textContent).not.toContain('Synthetic lift')
})

it('L2 clears when a revoked POST is followed by an offline refresh', async () => {
  await render(<CoachScheduleRequests />)
  api.mockRejectedValueOnce({ status: 404, data: { code: 'no-request' } }).mockRejectedValueOnce(new TypeError('offline'))
  await click('Approve')
  expect(host.textContent).not.toContain('QA Athlete')
  expect(host.querySelector('[role=alert]')).toBeTruthy()
})

it.each([401, 403, 404])('L2 hides previous athlete data on GET %i', async status => {
  await render(<Athlete refresh={1} />)
  expect(host.textContent).toContain('Synthetic lift')
  api.mockRejectedValueOnce({ status })
  await render(<Athlete refresh={2} />)
  expect(host.textContent).not.toContain('Synthetic lift')
})

it('L2 does not carry athlete data into another account', async () => {
  await render(<Athlete refresh={1} />)
  expect(host.textContent).toContain('Synthetic lift')
  api.mockResolvedValueOnce({ requests: [] })
  await act(async () => useStore.setState({ user: { id: 'two' } }))
  expect(host.textContent).not.toContain('Synthetic lift')
})
