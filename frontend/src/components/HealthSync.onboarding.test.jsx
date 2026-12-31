// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mocks = vi.hoisted(() => ({
  user: { id: 'athlete' }, config: { healthsync: true }, api: vi.fn(), sheet: vi.fn(), sheets: [], closeSheet: vi.fn(),
}))

vi.mock('../store/useStore.js', () => {
  const snapshot = () => ({ user: mocks.user, config: mocks.config })
  const useStore = select => select(snapshot())
  useStore.getState = snapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snapshot = () => ({ openSheet: mocks.sheet, toast: vi.fn(), sheets: mocks.sheets, closeSheet: mocks.closeSheet })
  const useUI = select => select(snapshot())
  useUI.getState = snapshot
  return { useUI }
})
vi.mock('../lib/api.js', () => ({ api: mocks.api }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/i18n.js', () => ({ t: label => label, getLang: () => 'en' }))

import * as HealthSync from './HealthSync.jsx'
import Modals from './Modals.jsx'
import HealthSyncWizard from './HealthSyncWizard.jsx'
const openLegacyWizard=onConnect=>HealthSync.openHealthWorkoutDay(close=><HealthSyncWizard close={close} onConnect={onConnect} useHealthSync={HealthSync.useHealthSync} request={(path,method,body)=>mocks.api('/api/healthsync'+path,{method,...(body&&{body:JSON.stringify(body)})})}/>)

let host, root
beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'iPhone'})
  mocks.api.mockReset().mockResolvedValue({ connected: false })
  mocks.sheet.mockReset()
  mocks.sheets = []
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
const button = label => [...host.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') || item.textContent) === label)

it('offers Actually setup on the installed iPhone web app', async () => {
  mocks.config={healthsync:true,actually_healthsync:true}
  await render()
  expect(mocks.api).toHaveBeenCalledWith('/api/healthsync?status=1', expect.anything())
  expect(host.textContent).not.toContain('HealthySync')
  await act(async () => button('Connect Actually').click())
  expect(mocks.sheet).toHaveBeenCalledOnce()
})

it('remembers dismissal for this athlete and still offers setup to a different one', async () => {
  mocks.config={healthsync:true,actually_healthsync:true}
  await render()
  await act(async () => button('Set up later').click())
  expect(button('Connect Actually')).toBeUndefined()
  await act(async () => root.render(null))
  await render()
  expect(button('Connect Actually')).toBeUndefined()
  mocks.user = { id: 'second-athlete' }
  await render()
  expect(button('Connect Actually')).toBeTruthy()
})

it('skips a browser tab, Android, a guest, and an already connected athlete', async () => {
  mocks.config={healthsync:true,actually_healthsync:true}
  await render({ standalone: false })
  await render({ userAgent: 'Android' })
  mocks.user = null
  await render()
  expect(mocks.api).not.toHaveBeenCalled()
  mocks.user = { id: 'athlete' }
  mocks.api.mockResolvedValue({ connected: true })
  await render()
  expect(button('Connect Actually')).toBeUndefined()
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

it('unmounts the connection wizard on account switch and ignores late issuance', async () => {
  const { saveGuide, readGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'consent', baseline: null })
  let issue
  mocks.api.mockImplementation(path => path.endsWith('/connect')
    ? new Promise(resolve => { issue = resolve })
    : Promise.resolve({ connected: false }))
  const onConnect = vi.fn()
  openLegacyWizard(onConnect)
  const paint = mocks.sheet.mock.calls[0][0]
  const close = vi.fn()
  await act(async () => root.render(paint(close)))
  await act(async () => button('Accept and continue').click())
  expect(typeof issue).toBe('function')

  mocks.user = { id: 'second-athlete' }
  await act(async () => root.render(paint(close)))
  expect(host.textContent).toBe('')
  await act(async () => issue({ token: 'SYNTHETIC_LATE', url: 'https://synthetic.invalid' }))
  expect(onConnect).not.toHaveBeenCalled()
  expect(readGuide(localStorage, 'athlete').step).toBe('consent')
  expect(readGuide(localStorage, 'second-athlete')).toBeNull()
  expect(JSON.stringify(localStorage)).not.toContain('SYNTHETIC_LATE')
})

it('waits for a fresh status on entering verify instead of promoting a cached receipt', async () => {
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'sync', baseline: 10, pasted: true })
  const cached = { connected: true, lastSync: 11, verifiedAt: 11, lastData: 9, scopes: ['activity'] }
  let reply
  mocks.api.mockResolvedValueOnce(cached).mockImplementation(() => new Promise(resolve => { reply = resolve }))
  openLegacyWizard()
  await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
  await act(async () => button('Check in VANT').click())
  expect(host.querySelector('h3').textContent).toBe('Checking your connection')
  expect(host.textContent).not.toContain('All set')
  await act(async () => reply({ connected: false, disconnected: true }))
  expect(host.querySelector('h3').textContent).toBe('Connection inactive')
  expect(button('Review consent')).toBeTruthy()
})

it('keeps the integration behind the existing advanced entitlement and feature flag', async () => {
  const draw = () => act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  mocks.user = { id: 'athlete', accountBenefits: { advanced: false } }
  await draw()
  expect(host.textContent).toBe('')
  mocks.user = { id: 'athlete', accountBenefits: { advanced: true }, managedAccess: { role: 'athlete' } }
  mocks.api.mockResolvedValue({connected:true})
  await draw()
  expect(host.textContent).toContain('HealthySync')
  mocks.config = { healthsync: false }
  await draw()
  expect(host.textContent).toBe('')
  expect(mocks.api.mock.calls).toHaveLength(1)
})

it('protects a resumed activity-only guide through delayed status, failure, navigation and retry', async () => {
  const { saveGuide, readGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'fitness', baseline: 10, pasted: true })
  let rejectStatus, resolveStatus
  mocks.api
    .mockImplementationOnce(() => new Promise((_, reject) => { rejectStatus = reject }))
    .mockImplementationOnce(() => new Promise(resolve => { resolveStatus = resolve }))
  openLegacyWizard()
  await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
  const assertBlocked = () => {
    expect(host.textContent).not.toMatch(/Sessions, duration|resting heart rate|Steps, active calories/)
    expect(button('I selected the data')).toBeUndefined()
    expect(button('Copy private code')).toBeUndefined()
    expect(button('Continue')).toBeUndefined()
  }
  assertBlocked()
  expect(readGuide(localStorage, 'athlete').step).toBe('fitness')
  await act(async () => button('Back').click())
  assertBlocked()
  await act(async () => rejectStatus(new Error('synthetic failed GET')))
  assertBlocked()
  expect(host.querySelector('[role="alert"]')).toBeTruthy()
  await act(async () => button('Retry').click())
  assertBlocked()
  await act(async () => resolveStatus({ connected: true, scopes: ['activity'] }))
  expect(button('Continue')).toBeTruthy()
  await act(async () => button('Continue').click())
  expect(host.textContent).toContain('Steps, active calories')
  expect(host.textContent).not.toMatch(/Sessions, duration|resting heart rate/)
  for (let i = 0; i < 5; i++) await act(async () => button('Back').click())
  expect([...host.querySelectorAll('input:checked')].map(input => input.closest('label').querySelector('strong').textContent)).toEqual(['Daily activity'])
  expect(mocks.api.mock.calls.map(([path]) => path)).toEqual(Array(2).fill('/api/healthsync?status=1'))
})

it('keeps copy and scope instructions gated until the queued foreground status arrives', async () => {
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'consent', baseline: null })
  const stale = Promise.withResolvers(), fresh = Promise.withResolvers()
  const oldScope = { connected: true, scopes: ['workouts', 'recovery'] }
  let remote = oldScope, captured
  mocks.api
    .mockResolvedValueOnce({ connected: false })
    .mockResolvedValueOnce({ token: 'SYNTHETIC_CODE', url: 'https://synthetic.invalid' })
    .mockImplementationOnce(() => { captured = remote; return stale.promise })
    .mockImplementationOnce(() => fresh.promise)
  openLegacyWizard()
  await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
  await act(async () => button('Accept and continue').click())
  const assertBlocked = () => {
    expect(host.textContent).not.toMatch(/Sessions, duration|resting heart rate|Steps, active calories|paste the VANT address/)
    expect(button('Copy VANT address')).toBeUndefined()
    expect(button('Address pasted')).toBeUndefined()
    expect(button('I selected the data')).toBeUndefined()
  }
  expect(captured).toBe(oldScope)
  assertBlocked()
  remote = { connected: true, scopes: ['activity'] }
  await act(async () => window.dispatchEvent(new Event('focus')))
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(mocks.api).toHaveBeenCalledTimes(3)
  expect(mocks.api.mock.calls[2][1].signal.aborted).toBe(false)
  await act(async () => stale.resolve(captured))
  assertBlocked()
  expect(mocks.api).toHaveBeenCalledTimes(4)
  await act(async () => fresh.resolve(remote))
  expect(button('Copy VANT address')).toBeTruthy()
  for (const label of ['Address pasted', 'Code pasted', 'The green confirmation appeared', 'Continue']) {
    await act(async () => button(label).click())
  }
  expect(host.textContent).toContain('Steps, active calories')
  expect([...host.querySelectorAll('.vhs-native-row strong')].map(label => label.textContent)).toEqual(['Daily activity'])
  expect(mocks.api.mock.calls.map(([path]) => path)).toEqual([
    '/api/healthsync?status=1', '/api/healthsync/connect', '/api/healthsync?status=1', '/api/healthsync?status=1',
  ])
})

it('drops a prior owner’s queued foreground check when the owner changes', async () => {
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  const late = Promise.withResolvers()
  saveGuide(localStorage, 'athlete', { step: 'fitness', baseline: null })
  saveGuide(localStorage, 'second-athlete', { step: 'fitness', baseline: null })
  mocks.api.mockReturnValueOnce(late.promise).mockResolvedValueOnce({ connected: true, scopes: ['activity'] })
  openLegacyWizard()
  const previousSheet = mocks.sheet.mock.calls[0][0]
  const close = vi.fn()
  await act(async () => root.render(previousSheet(close)))
  await act(async () => window.dispatchEvent(new Event('focus')))
  mocks.user = { id: 'second-athlete' }
  await act(async () => root.render(previousSheet(close)))
  expect(host.textContent).toBe('')
  openLegacyWizard()
  await act(async () => root.render(mocks.sheet.mock.calls[1][0](vi.fn())))
  expect(mocks.api.mock.calls[0][1].signal.aborted).toBe(true)
  await act(async () => late.resolve({ connected: true, scopes: ['workouts', 'recovery'] }))
  expect(host.textContent).toContain('Steps, active calories')
  expect(host.textContent).not.toMatch(/Sessions, duration|resting heart rate/)
  expect(mocks.api).toHaveBeenCalledTimes(2)
})

it('lets an 18-second verification request settle and stops automatic polling at 90 seconds', async () => {
  vi.useFakeTimers()
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'verify', baseline: 10, pasted: true })
  const response = { connected: true, lastSync: 10, lastData: 9, verifiedAt: 10, scopes: ['activity'] }
  mocks.api.mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(Error('synthetic')), 18000)))
    .mockResolvedValue(response)
  try {
    openLegacyWizard()
    await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
    await act(async () => vi.advanceTimersByTimeAsync(15000))
    expect(mocks.api).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(3000))
    expect(button('Retry')).toBeTruthy()
    await act(async () => button('Retry').click())
    expect(mocks.api).toHaveBeenCalledTimes(2)
    expect(host.querySelector('h3').textContent).toBe('No new records yet')
    expect(host.querySelector('[data-vhs-result="failure"]')).not.toBeNull()
    for (let i = 0; i < 4; i++) await act(async () => vi.advanceTimersByTimeAsync(15000))
    expect(mocks.api).toHaveBeenCalledTimes(6)
    await act(async () => vi.advanceTimersByTimeAsync(60000))
    expect(mocks.api).toHaveBeenCalledTimes(6)
    await act(async () => button('Check again').click())
    expect(mocks.api).toHaveBeenCalledTimes(7)
  } finally {
    vi.useRealTimers()
  }
})

it('restores verify heading focus only if polling removes the focused help control', async () => {
  vi.useFakeTimers()
  try {
    const { saveGuide } = await import('../lib/healthsync-guide-state.js')
    saveGuide(localStorage, 'athlete', { step: 'verify', baseline: 10, pasted: true })
    const response = { connected: true, lastSync: 10, scopes: ['activity'] }
    const poll = Promise.withResolvers(), nextPoll = Promise.withResolvers()
    mocks.api.mockResolvedValueOnce(response).mockReturnValueOnce(poll.promise).mockReturnValueOnce(nextPoll.promise)
    openLegacyWizard()
    await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    const help = host.querySelector('summary')
    help.focus()
    expect(document.activeElement).toBe(help)
    await act(async () => vi.advanceTimersByTimeAsync(14900))
    expect(host.querySelector('summary')).toBeNull()
    expect(document.activeElement).toBe(host.querySelector('h3'))
    await act(async () => poll.resolve(response))

    const exit = button('Save and exit')
    exit.focus()
    await act(async () => vi.advanceTimersByTimeAsync(15000))
    expect(exit.isConnected).toBe(true)
    expect(document.activeElement).toBe(exit)
  } finally {
    vi.useRealTimers()
  }
})

it('focuses the resumed heading and restores the real sheet opener', async () => {
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'fitness', baseline: 10, pasted: true })
  mocks.api.mockResolvedValue({ connected: true, scopes: ['activity'] })
  const push = vi.spyOn(history, 'pushState').mockImplementation(() => {})
  const go = vi.spyOn(history, 'go').mockImplementation(() => {})
  const draw = () => act(async () => root.render(<><button onClick={() => openLegacyWizard()}>Open setup</button><Modals /></>))
  try {
    await draw()
    const opener = button('Open setup')
    opener.focus()
    await act(async () => opener.click())
    mocks.sheets = [{ id: 1, kind: 'sheet', render: mocks.sheet.mock.calls[0][0] }]
    await draw()
    await act(async () => new Promise(resolve => requestAnimationFrame(resolve)))
    expect(document.activeElement).toBe(host.querySelector('.vhs-guided h3'))
    expect(document.activeElement.textContent).toBe('Select your health data')
    mocks.sheets = []
    await draw()
    expect(document.activeElement).toBe(opener)
  } finally {
    push.mockRestore()
    go.mockRestore()
  }
})

it('keeps a confirmed receipt visible when refreshing workout readers', async () => {
  const { saveGuide } = await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage, 'athlete', { step: 'verify', baseline: 10, pasted: true })
  mocks.api.mockResolvedValueOnce({ connected: true, scopes: ['activity'], verifiedAt: 12, lastSync: 12, lastData: 9 })
    .mockImplementation(() => new Promise(() => {}))
  openLegacyWizard()
  await act(async () => root.render(mocks.sheet.mock.calls[0][0](vi.fn())))
  expect(host.querySelector('[role="status"]').textContent).toBe('Your VANT account received usable Apple Health data.')
  expect(button('Back to VANT')).toBeTruthy()
  expect(mocks.api).toHaveBeenCalledTimes(1)
})

it('Android web shows device limitations instead of launching an iPhone setup or issuing a token', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/130.0 Mobile Safari/537.36' })
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  expect(host.textContent).toContain('Automatic Android sync is not available')
  host.querySelector('button').click()
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Setup requires an iPhone')
  expect(button('Connect Apple Health')).toBeUndefined()
  expect(host.querySelector('a[href*="apps.apple.com"]')).toBeNull()
  expect(mocks.api.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true)
})

it('Android web keeps existing Apple Health status and explicit revocation, without setup or history import', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android' })
  mocks.api.mockResolvedValue({ connected: true, verifiedAt: 10, lastSync: 10, lastData: 9, scopes: ['workouts', 'recovery'] })
  HealthSync.openHealthHistory()
  const render = mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toContain('Apple Health')
  expect(button('Refresh received data')).toBeTruthy()
  expect(button('Disconnect')).toBeTruthy()
  expect(button('Delete imported health data')).toBeTruthy()
  expect(button('Reconfigure connection')).toBeUndefined()
  expect(button('Import past sleep and workouts')).toBeUndefined()
  expect(mocks.api.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true)
  mocks.api.mockResolvedValue({ connected: false, disconnected: true })
  await act(async () => button('Disconnect').click())
  expect(mocks.api).toHaveBeenCalledWith('/api/healthsync/disconnect', { method: 'POST' })
  expect(button('Disconnect')).toBeUndefined()
  expect(button('Delete imported health data')).toBeTruthy()
  mocks.user = { id: 'other' }
  await act(async () => root.render(render(() => {})))
  expect(host.textContent).toBe('')
})

it('preserves active legacy connection without tempting a duplicate new setup', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' })
  mocks.config = { healthsync: true, actually_healthsync: true }
  mocks.api.mockResolvedValue({connected:true})
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  expect(host.textContent).not.toContain('Actually')
  expect(host.textContent).toContain('HealthySync')
})

it('Actually remains independent when HealthySync is disabled, and is hidden on Android or when its own flag is absent', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' })
  mocks.config = { actually_healthsync: true }
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  expect(host.textContent).toContain('Actually')
  expect(host.textContent).not.toContain('HealthySync')
  const row=[...host.querySelectorAll('button')].find(el=>el.textContent.includes('Actually'))
  await act(async()=>row.click())
  expect(mocks.sheet).toHaveBeenCalledOnce()
  await act(async()=>root.render(mocks.sheet.mock.calls[0][0](()=>{})))
  expect(host.textContent).toContain('Install Actually')
  expect(mocks.api.mock.calls.some(([p])=>p==='/api/healthsync/actually/status')).toBe(true)
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android' })
  mocks.config = { healthsync: true, actually_healthsync: true }
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  expect(host.textContent).not.toContain('Actually')
  expect(host.textContent).toContain('Apple Health')
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' })
  mocks.config = { healthsync: true }
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  expect(host.textContent).not.toContain('Actually')
})

it('offers owner-only Actually privacy when setup is unavailable without restoring credentials', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android' })
  mocks.user = { id: 'athlete', accountBenefits: { advanced: false } }
  mocks.config = { healthsync_history: true, actually_grant: true }
  mocks.api.mockImplementation(async path => path.endsWith('/status') ? { connected: false, hasGrant: true } : { ok: true })
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  const row=[...host.querySelectorAll('button')].find(el=>el.textContent.includes('Actually'))
  expect(row).toBeTruthy()
  await act(async () => row.click())
  await act(async () => root.render(mocks.sheet.mock.calls[0][0](()=>{})))
  expect(button('Disconnect')).toBeTruthy()
  expect(host.textContent).toContain('Previously imported workouts remain')
  expect(button('Restore private credentials')).toBeUndefined()
  await act(async () => button('Disconnect').click())
  expect(mocks.api.mock.calls.every(([p])=>!p.endsWith('/credentials')&&!p.endsWith('/connect'))).toBe(true)
  expect(button('Revoke connection')).toBeTruthy()
  await act(async () => button('Revoke connection').click())
  expect(mocks.api).toHaveBeenCalledWith('/api/healthsync/actually/disconnect', {method:'POST'})
  expect(button('Disconnect')).toBeUndefined()
  expect(mocks.api.mock.calls.every(([p])=>!p.endsWith('/credentials')&&!p.endsWith('/connect'))).toBe(true)
})

it('does not display a stale owner grant after switching accounts while privacy status is pending', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android' })
  mocks.config = { healthsync_history: true, actually_grant: true }
  let finish
  mocks.api.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  await act(async () => root.render(<HealthSync.HealthSyncIntegration />))
  const row=[...host.querySelectorAll('button')].find(el=>el.textContent.includes('Actually'))
  expect(row).toBeTruthy()
  await act(async () => row.click())
  const sheet=mocks.sheet.mock.calls[0][0]
  await act(async () => root.render(sheet(()=>{})))
  mocks.user = {id:'other'}
  mocks.config = {healthsync_history:true}
  await act(async()=>root.render(sheet(()=>{})))
  await act(async()=>finish({connected:false,hasGrant:true}))
  expect(button('Disconnect')).toBeUndefined()
  expect(mocks.api.mock.calls.some(([p])=>p.endsWith('/disconnect'))).toBe(false)
})

it('allows privacy-only sleep withdrawal after entitlement and feature withdrawal, without disconnecting workouts',async()=>{
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Android'})
  mocks.user={id:'athlete',accountBenefits:{advanced:false}}
  mocks.config={actually_grant:true,healthsync_history:true}
  mocks.api.mockImplementation(async path=>path.endsWith('/status')?{connected:false,hasGrant:true,sleepConsent:true}:{connected:false,hasGrant:true,sleepConsent:false})
  await act(async()=>root.render(<HealthSync.HealthSyncIntegration/>))
  await act(async()=>[...host.querySelectorAll('button')].find(el=>el.textContent.includes('Actually')).click())
  await act(async()=>root.render(mocks.sheet.mock.calls[0][0](()=>{})))
  await act(async()=>button('Revoke sleep permission').click())
  expect(mocks.api).toHaveBeenCalledWith('/api/healthsync/actually/sleep-consent',{method:'POST',body:JSON.stringify({consent:false})})
  expect(button('Disconnect')).toBeTruthy()
  expect(button('Revoke sleep permission')).toBeUndefined()
  expect(mocks.api.mock.calls.some(([p])=>p.endsWith('/credentials')||p.endsWith('/connect')||p.endsWith('/disconnect'))).toBe(false)
})

it('new iPhone athlete sees only Actually, never a HealthySync setup entry', async () => {
  Object.defineProperty(navigator, 'userAgent', { configurable:true, value:'iPhone' })
  mocks.config = {healthsync:true, actually_healthsync:true}
  mocks.api.mockResolvedValue({connected:false,actuallyConnected:false})
  await act(async()=>root.render(<HealthSync.HealthSyncIntegration/>))
  expect(host.textContent).toContain('Actually')
  expect(host.textContent).not.toContain('HealthySync')
  expect([...host.querySelectorAll('button')]).toHaveLength(1)
})

it('ignores old legacy draft when generic iPhone CTA is opened and restores Actually exclusively', async()=>{
  mocks.config={healthsync:true,actually_healthsync:true}
  const {saveGuide}=await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage,'athlete',{step:'consent',baseline:null,pasted:false})
  mocks.api.mockResolvedValue({connected:false,actuallyConnected:false})
  HealthSync.openConnection()
  await act(async()=>root.render(mocks.sheet.mock.calls[0][0](()=>{})))
  expect(host.textContent).toContain('Install Actually')
  expect(host.textContent).not.toContain('HealthySync')
  expect(button('Accept and continue')).toBeUndefined()
  expect(mocks.api.mock.calls.every(([p])=>p!=='/api/healthsync/connect')).toBe(true)
})

it('keeps active HealthySync management and history but never starts new legacy setup after disconnect',async()=>{
  mocks.config={healthsync:true,actually_healthsync:true}
  const {saveGuide}=await import('../lib/healthsync-guide-state.js')
  saveGuide(localStorage,'athlete',{step:'consent',baseline:null,pasted:false})
  let legacy={connected:true,lastSync:10,lastData:10,verifiedAt:10,scopes:['recovery']}
  mocks.api.mockImplementation(async(path)=>{
    if(path==='/api/healthsync/disconnect'){legacy={...legacy,connected:false,disconnected:true};return {ok:true}}
    return legacy
  })
  await act(async()=>root.render(<HealthSync.HealthSyncIntegration/>))
  expect(host.textContent).toContain('HealthySync')
  expect(host.textContent).not.toContain('Actually')
  await act(async()=>host.querySelector('button').click())
  await act(async()=>root.render(mocks.sheet.mock.calls[0][0](()=>{})))
  expect(button('Disconnect')).toBeTruthy()
  expect(button('Import past sleep and workouts')).toBeTruthy()
  expect(button('Reconfigure connection')).toBeUndefined()
  expect(button('Accept and continue')).toBeUndefined()
  await act(async()=>button('Disconnect').click())
  expect(button('Connect Apple Health')).toBeUndefined()
  expect(button('Delete imported health data')).toBeTruthy()
  expect(mocks.api.mock.calls.every(([p])=>p!=='/api/healthsync/connect'&&!p.endsWith('/credentials'))).toBe(true)
})

it('hides all fresh iOS and desktop legacy entries when Actually is disabled',async()=>{
  for(const userAgent of ['iPhone','Desktop']){
    Object.defineProperty(navigator,'userAgent',{configurable:true,value:userAgent})
    mocks.config={healthsync:true}
    mocks.api.mockResolvedValue({connected:false})
    await act(async()=>root.render(<HealthSync.HealthSyncIntegration/>))
    expect(host.textContent).not.toContain('HealthySync')
    HealthSync.openConnection()
    await act(async()=>root.render(mocks.sheet.mock.calls.at(-1)[0](()=>{})))
    expect(button('Connect Apple Health')).toBeUndefined()
    expect(host.textContent).not.toContain('HealthySync')
  }
})

it('does not suggest setup on Home when Actually is already connected',async()=>{
  mocks.config={healthsync:true,actually_healthsync:true}
  mocks.api.mockResolvedValue({connected:false,actuallyConnected:true})
  await render()
  expect(button('Connect Actually')).toBeUndefined()
})
