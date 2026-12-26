// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useVisibleProjection } from './useVisibleProjection.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const list = { ownerId: 'coach', budget: 'list' }
let root, host
beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

function Projection({ name, read, options = list }) {
  const { result, retry } = useVisibleProjection(name, read, options)
  return <button onClick={retry}>{result?.data ?? result?.status}</button>
}
const render = ui => act(async () => root.render(ui))
const advance = ms => act(async () => vi.advanceTimersByTimeAsync(ms))
const focus = () => act(async () => window.dispatchEvent(new Event('focus')))
function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

it('budgets gym plus roster to 60 periodic list requests in one hour, with one batch per endpoint each cycle', async () => {
  const gym = vi.fn(async () => 'Gym')
  const roster = vi.fn(async () => 'Roster')
  await render(<><Projection name="gym" read={gym} /><Projection name="roster" read={roster} /></>)
  await advance(119_999)
  expect(gym).toHaveBeenCalledTimes(1)
  expect(roster).toHaveBeenCalledTimes(1)
  await advance(3_600_000 - 119_999)
  expect(gym).toHaveBeenCalledTimes(31)
  expect(roster).toHaveBeenCalledTimes(31)
})

it('coalesces the cycle crossed by a focus read into one immediate follow-up', async () => {
  const slow = deferred()
  const read = vi.fn().mockResolvedValue('fresh').mockResolvedValueOnce('initial').mockReturnValueOnce(slow.promise)
  await render(<Projection name="crossing" read={read} />)
  await advance(115_000)
  await focus()
  expect(host.textContent).not.toContain('initial')
  await advance(6_000)
  expect(read).toHaveBeenCalledTimes(2)
  await act(async () => slow.resolve('checked before revocation'))
  expect(read).toHaveBeenCalledTimes(3)
  expect(host.textContent).toBe('fresh')
  await advance(119_999)
  expect(read).toHaveBeenCalledTimes(3)
})

it('expires a previous snapshot during a slow list read and times out without bringing it back', async () => {
  const initial = deferred()
  const slow = deferred()
  const read = vi.fn().mockReturnValueOnce(initial.promise).mockReturnValueOnce(slow.promise)
  await render(<Projection name="expiry" read={read} />)
  await advance(1)
  await act(async () => initial.resolve('private'))
  await advance(120_000)
  expect(host.textContent).toBe('private')
  await advance(5_000)
  expect(host.textContent).toBe('loading')
  await advance(2_999)
  expect(host.textContent).toBe('error')
  await act(async () => slow.resolve('expired private'))
  expect(host.textContent).toBe('error')
  expect(read).toHaveBeenCalledTimes(2)
})

it('clears on 429, suppresses automatic polls and honors Retry-After on explicit retry', async () => {
  const error = Object.assign(new Error('rate limited'), { status: 429, retryAfter: '300' })
  const read = vi.fn().mockResolvedValue('fresh').mockResolvedValueOnce('private').mockRejectedValueOnce(error)
  await render(<Projection name="limited" options={{ ...list, ownerId: 'limited' }} read={read} />)
  await advance(120_000)
  expect(host.textContent).toBe('error')
  await advance(240_000)
  await focus()
  await act(async () => host.firstChild.click())
  expect(read).toHaveBeenCalledTimes(2)
  await advance(600_000)
  expect(read).toHaveBeenCalledTimes(2)
  await act(async () => host.firstChild.click())
  expect(read).toHaveBeenCalledTimes(3)
  expect(host.textContent).toBe('fresh')
})

it('revalidates immediately on persisted pageshow and ignores both crossed and old account responses', async () => {
  const crossed = deferred()
  const oldAccount = deferred()
  const first = vi.fn().mockReturnValueOnce(crossed.promise).mockReturnValueOnce(oldAccount.promise)
  const next = vi.fn().mockResolvedValue('other account')
  await render(<Projection name="first" read={first} />)
  await act(async () => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })))
  expect(first).toHaveBeenCalledTimes(2)
  await act(async () => crossed.resolve('crossed private'))
  expect(host.textContent).not.toContain('crossed private')
  await render(<Projection name="second" options={{ ...list, ownerId: 'other' }} read={next} />)
  await act(async () => oldAccount.resolve('old account private'))
  expect(host.textContent).toBe('other account')
})
