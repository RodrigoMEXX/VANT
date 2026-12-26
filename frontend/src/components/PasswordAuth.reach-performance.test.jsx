// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAgainOnceReached } from './PasswordAuth.jsx'
import { useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
// Use real Zustand selector subscriptions; only the external store data is synthetic.
vi.mock('../store/useStore.js', async () => {
  const { create } = await import('zustand')
  return { useStore: create(() => ({ sync: { lastSynced: 1 } })), hasData: () => false, DEF: {} }
})
vi.mock('../sheets.jsx', () => ({ askAddDeviceData: vi.fn() }))

let host, root
beforeEach(() => {
  useStore.setState({ sync: { lastSynced: 1 } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const reach = lastSynced => act(() => useStore.setState({ sync: { lastSynced } }))

describe('Account reach retry subscription', () => {
  it('does not render disabled rows on sync ticks, but preserves active retry semantics', () => {
    const load = vi.fn(), renders = vi.fn()
    function Probe({ waiting, enabled }) {
      renders()
      useAgainOnceReached(waiting, load, enabled)
      return <span>{waiting ? 'Waiting' : 'Healthy'}</span>
    }
    act(() => root.render(<Probe waiting={false} enabled={false} />))
    const initial = renders.mock.calls.length
    reach(2)
    expect(renders).toHaveBeenCalledTimes(initial)
    expect(load).not.toHaveBeenCalled()
    act(() => root.render(<Probe waiting enabled />))
    expect(load).not.toHaveBeenCalled() // enabling starts the caller's own request
    reach(3)
    expect(load).toHaveBeenCalledTimes(1)
    reach(4)
    expect(load).toHaveBeenCalledTimes(2)
    act(() => root.render(<Probe waiting={false} enabled />))
    reach(5)
    expect(load).toHaveBeenCalledTimes(2)
    act(() => root.render(<Probe waiting enabled={false} />))
    const closed = renders.mock.calls.length
    reach(6)
    expect(renders).toHaveBeenCalledTimes(closed)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('retries if a successful sync and first failure become visible in the same React batch', () => {
    const load = vi.fn()
    function Probe({waiting}) {
      useAgainOnceReached(waiting, load)
      return <span>{waiting ? 'Waiting' : 'Healthy'}</span>
    }
    act(() => root.render(<Probe waiting={false} />))
    act(() => {
      root.render(<Probe waiting />)
      useStore.setState({ sync: { lastSynced: 2 } })
    })
    expect(load).toHaveBeenCalledTimes(1)
  })
})
