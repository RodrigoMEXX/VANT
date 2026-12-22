// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mocks = vi.hoisted(() => ({
  user: { id: 'athlete' }, config: { healthsync: true }, api: vi.fn(), sheet: vi.fn(),
}))

vi.mock('../store/useStore.js', () => {
  const snapshot = () => ({ user: mocks.user, config: mocks.config })
  const useStore = select => select(snapshot())
  useStore.getState = snapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snapshot = () => ({ openSheet: mocks.sheet, toast: vi.fn() })
  const useUI = select => select(snapshot())
  useUI.getState = snapshot
  return { useUI }
})
vi.mock('../lib/api.js', () => ({ api: mocks.api }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/i18n.js', () => ({ t: label => label, getLang: () => 'en' }))

import * as HealthSync from './HealthSync.jsx'

let host, root
beforeEach(() => {
  localStorage.clear()
  mocks.api.mockReset().mockResolvedValue({ connected: false })
  mocks.sheet.mockReset()
  mocks.user = { id: 'athlete' }
  mocks.config = { healthsync: true }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
async function render({ standalone = true, userAgent = 'iPhone' } = {}) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent })
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone })
  await act(async () => root.render(<HealthSync.HealthSyncWelcome />))
}
const button = label => [...host.querySelectorAll('button')].find(item => item.textContent === label)

it('offers setup on the installed iPhone web app and opens the existing connection sheet', async () => {
  await render()
  expect(mocks.api).toHaveBeenCalledWith('/api/healthsync?setup=1', expect.anything())
  await act(async () => button('Connect Apple Health').click())
  expect(mocks.sheet).toHaveBeenCalledOnce()
})

it('remembers dismissal for this athlete and still offers setup to a different one', async () => {
  await render()
  await act(async () => button('Set up later').click())
  expect(button('Connect Apple Health')).toBeUndefined()
  await act(async () => root.render(null))
  await render()
  expect(button('Connect Apple Health')).toBeUndefined()
  mocks.user = { id: 'second-athlete' }
  await render()
  expect(button('Connect Apple Health')).toBeTruthy()
})

it('skips a browser tab, Android, a guest, and an already connected athlete', async () => {
  await render({ standalone: false })
  await render({ userAgent: 'Android' })
  mocks.user = null
  await render()
  expect(mocks.api).not.toHaveBeenCalled()
  mocks.user = { id: 'athlete' }
  mocks.api.mockResolvedValue({ connected: true })
  await render()
  expect(button('Connect Apple Health')).toBeUndefined()
})

it('refreshes the recovery history when the athlete returns from HealthySync', async () => {
  const initial = [{ d: '2026-12-04', sleep: 21600 }]
  const imported = [{ d: '2026-12-03', sleep: 25200 }, ...initial]
  mocks.api.mockResolvedValueOnce({ daily: initial }).mockResolvedValueOnce({ daily: imported })
  function Recovery() {
    const result = HealthSync.useHealthSync(true, 7)
    return <div>{result?.data?.daily.length}</div>
  }
  await act(async () => root.render(<Recovery />))
  expect(host.textContent).toBe('1')
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(host.textContent).toBe('2')
})

it('keeps the notice until a foreground recheck confirms a recent upload', async () => {
  const lastSync = Date.now() - 24 * 3600_000
  const stale = {
    connected: true, verifiedAt: lastSync, lastSync, lastData: lastSync,
    scopes: ['recovery'], daily: [{ d: '2026-12-04', hrv: 48 }],
  }
  const recent = { ...stale, lastSync: Date.now() - 60_000 }
  mocks.api.mockResolvedValueOnce(stale).mockResolvedValueOnce(stale).mockResolvedValueOnce(recent)
  const userAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent')
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' })
  try {
    const notice = () => host.querySelector('.vant-healthsync-freshness')
    await act(async () => root.render(<HealthSync.HealthSyncRecoveryLink />))
    expect(notice()).not.toBeNull()
    expect(mocks.api).toHaveBeenCalledTimes(1)
    const metrics = host.querySelector('.kpis').textContent

    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(mocks.api).toHaveBeenCalledTimes(2)
    expect(notice()).not.toBeNull()

    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(mocks.api).toHaveBeenCalledTimes(3)
    expect(notice()).toBeNull()
    expect(host.querySelector('.kpis').textContent).toBe(metrics)
  } finally {
    if (userAgent) Object.defineProperty(navigator, 'userAgent', userAgent)
    else delete navigator.userAgent
  }
})


it('opens an explicit guest activity day but not after switching owner', async () => {
  mocks.user = null
  localStorage.setItem('gym_guest', '1')
  HealthSync.openHealthWorkoutDay(() => <div>Local activity day</div>, { allowLocal: true })
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Local activity day')
  mocks.user = { id: 'other' }
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).not.toContain('Local activity day')
})

it('hides a cached local activity sheet after the cached profile changes without login', async () => {
  mocks.user = null
  localStorage.setItem('gym_owner', 'synthetic-a')
  HealthSync.openHealthWorkoutDay(() => <div>Local activity day</div>, { allowLocal: true })
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Local activity day')
  localStorage.setItem('gym_owner', 'synthetic-b')
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).not.toContain('Local activity day')
})


it('does not render an unknown ownerless local copy as a guest', async () => {
  mocks.user = null
  HealthSync.openHealthWorkoutDay(() => <div>Private activity day</div>, { allowLocal: true })
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).not.toContain('Private activity day')
  localStorage.setItem('gym_guest', '1')
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'gym_guest', newValue: '1' })))
  expect(host.textContent).not.toContain('Private activity day')
})

it('invalidates an open guest sheet across tabs when a new owner appears and then signs out', async () => {
  mocks.user = null
  localStorage.setItem('gym_guest', '1')
  HealthSync.openHealthWorkoutDay(() => <div>Guest activity day</div>, { allowLocal: true })
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Guest activity day')
  await act(async () => {
    localStorage.setItem('gym_owner', 'synthetic-b')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gym_owner', newValue: 'synthetic-b' }))
  })
  expect(host.textContent).not.toContain('Guest activity day')
  await act(async () => {
    localStorage.removeItem('gym_owner')
    window.dispatchEvent(new StorageEvent('storage', { key: 'gym_owner', oldValue: 'synthetic-b', newValue: null }))
  })
  expect(host.textContent).not.toContain('Guest activity day')
})


it('keeps a local sheet invalid after a same-tab owner change is observed and restored', async () => {
  mocks.user = null
  localStorage.setItem('gym_owner', 'synthetic-a')
  HealthSync.openHealthWorkoutDay(() => <div>Local activity day</div>, { allowLocal: true })
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Local activity day')
  localStorage.setItem('gym_owner', 'synthetic-b')
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).not.toContain('Local activity day')
  localStorage.setItem('gym_owner', 'synthetic-a')
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).not.toContain('Local activity day')
})
