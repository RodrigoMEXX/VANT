// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Settings from './Settings.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// The launch privacy contract exposes this destructive action only for genuinely local,
// unowned copies. Account deletion has its own verified path; a stale sign-in state or
// confirmation opened before an account change must never wipe an account or its Coach.
const mocks = vi.hoisted(() => {
  const state = { S: null, user: null, coachLocal: null, config: null }
  state.replaceState = vi.fn()
  state.resetEverything = vi.fn()
  state.confirmSheet = vi.fn()
  state.forgetCoach = vi.fn(() => Promise.resolve({ ok: true }))
  state.api = vi.fn(() => Promise.resolve({ ok: true }))
  state.toast = vi.fn()
  state.snapshot = () => ({
    S: state.S,
    user: state.user,
    coachLocal: state.coachLocal,
    config: state.config,
    update: mut => {
      const next = structuredClone(state.S)
      mut(next)
      state.S = next
    },
    replaceState: state.replaceState, resetEverything: state.resetEverything, setUser: vi.fn(), pullState: vi.fn(), pushState: vi.fn(),
    signOut: vi.fn(), signOutAll: vi.fn(), resetDemo: vi.fn(), disconnectServer: vi.fn(),
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore, DEF: { reminder: { time: '17:30' }, workouts: [] }, hasData: () => false }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: (...a) => mocks.toast(...a), openSheet: vi.fn() })
  const useUI = selector => selector ? selector(snap()) : snap()
  useUI.getState = snap
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../lib/api.js', () => ({
  api: (...a) => mocks.api(...a), webauthnOK: () => false, passkeyLogin: vi.fn(), passkeyRegister: vi.fn(), IS_ANDROID: false,
}))
vi.mock('../lib/push.js', () => ({ pushSupported: () => false, enablePush: vi.fn(), disablePush: vi.fn(), sendTestPush: vi.fn() }))
vi.mock('../lib/wakelock.js', () => ({ wakeLockSupported: () => false }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false, isAndroid: () => Promise.resolve(false), shareExport: vi.fn(), syncReminder: vi.fn() }))
vi.mock('../lib/coach-api.js', () => ({ forgetCoach: (...a) => mocks.forgetCoach(...a) }))
vi.mock('./MobileOnboarding.jsx', () => ({ ConnectSheet: () => null }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), confirmSheet: (...a) => mocks.confirmSheet(...a), importFromApp: vi.fn(),
  importFromHevy: vi.fn(), equipmentProfileSheet: vi.fn(), menuSheet: vi.fn(),
}))

globalThis.__APP_VERSION__ ??= 'test'

let host, root
beforeEach(() => {
  mocks.S = {
    unit: 'kg', restSec: 90, restPauseSec: 15, sound: false, effort: 'none',
    gifSize: 'full', workouts: [], routines: [], exWeights: {},
  }
  localStorage.clear()
  mocks.user = null
  mocks.coachLocal = null
  mocks.config = null
  mocks.replaceState.mockClear()
  mocks.resetEverything.mockClear()
  mocks.confirmSheet.mockClear()
  mocks.forgetCoach.mockClear()
  mocks.api.mockClear()
  mocks.toast.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const mount = () => act(() => root.render(<Settings page="data" />))
const resetRow = () => [...host.querySelectorAll('.lrow')].find(r => r.textContent.includes('Reset everything'))
const openDialog = () => {
  act(() => { resetRow().click() })
  expect(mocks.confirmSheet).toHaveBeenCalledTimes(1)
  return mocks.confirmSheet.mock.calls[0][0]
}
const serverForgetCalls = () => mocks.api.mock.calls.filter(([path]) => path === '/api/coach/forget')

describe('Settings — reset everything', () => {
  it('guest: says the wipe is local, resets to the defaults, never calls the Coach', () => {
    mount()
    const dialog = openDialog()
    expect(dialog.title).toBe('Reset everything?')
    expect(dialog.message).toBe('Deletes your plan, workouts, body weight, photos and videos on this device. This cannot be undone.')
    act(() => { dialog.onConfirm() })
    // the store's reset: the empty copy, stamped (useStore resetEverything)
    expect(mocks.resetEverything).toHaveBeenCalledTimes(1)
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.forgetCoach).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith('All data reset')
  })

  it.each([
    { id: 'u1', name: 'Ana' },
    { id: 'owner', name: 'Owner', managedAccess: { role: 'owner' } },
    { id: 'athlete', name: 'Athlete', managedAccess: { role: 'athlete', required: false } },
  ])('signed-in profile $id has no local reset, and never invokes server or device Coach deletion', user => {
    mocks.user = user
    mount()
    expect(resetRow()).toBeUndefined()
    expect(mocks.confirmSheet).not.toHaveBeenCalled()
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.forgetCoach).not.toHaveBeenCalled()
    expect(mocks.resetEverything).not.toHaveBeenCalled()
    expect(mocks.toast).not.toHaveBeenCalledWith('All data reset')
  })

  it('expired or cached account remains protected even when no user is signed in', () => {
    localStorage.setItem('gym_owner','u1')
    mount()
    expect(resetRow()).toBeUndefined()
    expect(mocks.confirmSheet).not.toHaveBeenCalled()
    localStorage.removeItem('gym_owner')
    localStorage.setItem('gym_user',JSON.stringify({id:'u1'}))
    mount()
    expect(resetRow()).toBeUndefined()
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.resetEverything).not.toHaveBeenCalled()
  })

  it('paired account with its own key cannot erase the Coach through local reset', () => {
    mocks.user = { id:'u1', name:'Ana' }
    mocks.coachLocal = { mode:'byok', provider:'anthropic' }
    mount()
    expect(resetRow()).toBeUndefined()
    expect(mocks.resetEverything).not.toHaveBeenCalled()
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.forgetCoach).not.toHaveBeenCalled()
  })

  it('confirming after a previously unowned device signs in does nothing', () => {
    mocks.coachLocal = { mode:'byok', provider:'anthropic' }
    mount()
    const dialog = openDialog()
    mocks.user = { id:'u1', name:'Ana' }
    act(() => { dialog.onConfirm() })
    expect(mocks.resetEverything).not.toHaveBeenCalled()
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.forgetCoach).not.toHaveBeenCalled()
    expect(mocks.toast).not.toHaveBeenCalledWith('All data reset')
  })

  it('own key, no server: clears the device Coach without touching the server', () => {
    mocks.coachLocal = { mode: 'byok', provider: 'anthropic' }
    mount()
    const dialog = openDialog()
    act(() => { dialog.onConfirm() })
    expect(serverForgetCalls()).toHaveLength(0)
    expect(mocks.forgetCoach).toHaveBeenCalledTimes(1)
    expect(mocks.resetEverything).toHaveBeenCalledTimes(1)
  })
})

describe('Settings — footer', () => {
  it('links the exact running VANT source commit, retaining separate upstream attribution', () => {
    const apiSha = '0123456789abcdef0123456789abcdef01234567'
    mocks.config = { source_commit: apiSha }
    act(() => root.render(<Settings page="about" />))
    const links = [...host.querySelectorAll('a')]
    const code = links.filter(a=>a.textContent.startsWith('Source code ('))
    const webSha = typeof __SOURCE_COMMIT__ === 'string' ? __SOURCE_COMMIT__ : ''
    const expected = webSha === apiSha
      ? [[`Source code (web & API · ${apiSha.slice(0,7)})`, `https://github.com/RodrigoMEXX/VANT/tree/${apiSha}`]]
      : [...(webSha ? [[`Source code (web · ${webSha.slice(0,7)})`, `https://github.com/RodrigoMEXX/VANT/tree/${webSha}`]] : []),
        [`Source code (API · ${apiSha.slice(0,7)})`, `https://github.com/RodrigoMEXX/VANT/tree/${apiSha}`]]
    expect(code.map(a=>[a.textContent,a.getAttribute('href')])).toEqual(expected)
    expect(links.find(a=>a.textContent==='openGym')?.getAttribute('href')).toBe('https://github.com/DuarteSantos8/openGym')
    expect(links.find(a=>a.textContent==='NOTICE.md')?.getAttribute('href')).toBe(`https://github.com/RodrigoMEXX/VANT/blob/${webSha || apiSha}/NOTICE.md`)
  })

  it('does not substitute upstream or a moving branch when an API source SHA is invalid', () => {
    mocks.config = { source_commit: 'main' }
    act(() => root.render(<Settings page="about" />))
    const code = [...host.querySelectorAll('a')].filter(a=>a.textContent.startsWith('Source code ('))
    const webSha = typeof __SOURCE_COMMIT__ === 'string' ? __SOURCE_COMMIT__ : ''
    expect(code.map(a=>a.getAttribute('href'))).toEqual(webSha ? [`https://github.com/RodrigoMEXX/VANT/tree/${webSha}`] : [])
    expect(host.textContent).toContain(webSha ? 'API source commit unavailable.' : 'Source code commit unavailable in this build.')
  })
})
