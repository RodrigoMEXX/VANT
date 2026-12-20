// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ManagedSession } from './ManagedAccess.jsx'
import { api } from '../lib/api.js'
import { hideBoot } from '../lib/boot.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
const context = vi.hoisted(() => ({ user: { id: 'test' }, setUser: vi.fn() }))
vi.mock('../store/useStore.js', () => ({
  useStore: Object.assign(select => select({ config: {} }), {
    getState: () => ({ user: context.user, canTrainOffline: id => context.user.id === id && context.user.managedAccess?.role === 'athlete' &&
      context.user.managedAccess.required === false && localStorage.getItem('gym_owner') === id, setUser: context.setUser, updateManagedUser: vi.fn(), refreshConfig: vi.fn() }),
  }),
}))
vi.mock('./PasswordAuth.jsx', () => ({ ProveOwner: () => null }))
vi.mock('./DeleteAccount.jsx', () => ({ DeleteAccountSheet: () => null }))
vi.mock('./Modals.jsx', () => ({ default: () => <div data-modal-host /> }))
vi.mock('./Toast.jsx', () => ({ default: () => null }))
vi.mock('./BrandLogo.jsx', () => ({ default: () => 'VANT' }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/boot.js', () => ({ hideBoot: vi.fn(), holdBootForAccess: vi.fn() }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ({ closeAll: vi.fn() }) } }))

afterEach(() => { api.mockReset(); context.setUser.mockClear(); vi.restoreAllMocks(); localStorage.clear() })

it('keeps the app unmounted while verifying, pending, or offline', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  let answer
  api.mockImplementationOnce(() => new Promise(resolve => { answer = resolve }))
  const user = { id: 'test', managedAccess: { required: true, state: 'needs_coach' } }
  try {
    await act(async () => root.render(<ManagedSession user={user}><div data-shell /></ManagedSession>))
    expect(host.querySelector('[data-shell]')).toBeNull()
    await act(async () => answer({ user }))
    expect(host.textContent).toContain('Conecta con tu coach')
    expect(host.querySelector('[data-modal-host]')).not.toBeNull()
    expect(host.querySelector('[data-shell]')).toBeNull()
    await act(async () => window.dispatchEvent(new Event('offline')))
    expect(host.querySelector('[data-shell]')).toBeNull()
    expect(host.textContent).toContain('No se pudo verificar el acceso')
  } finally {
    await act(async () => root.unmount())
  }
})

it('keeps one branded startup screen until the initial access check resolves', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  const user = { id: 'test', managedAccess: { required: false, state: 'independent', role: 'athlete' } }
  context.user = user
  hideBoot.mockClear()
  let answer
  api.mockImplementationOnce(() => new Promise(resolve => { answer = resolve }))
  try {
    await act(async () => root.render(<ManagedSession user={user}><div data-shell /></ManagedSession>))
    expect(api).toHaveBeenCalledWith('/api/me', { cache: 'no-store' })
    expect(host.textContent).not.toMatch(/Verificando acceso|Ayuda, privacidad y baja|Cerrar sesión/)
    expect(host.querySelector('[data-shell]')).toBeNull()
    expect(hideBoot).not.toHaveBeenCalled()
    await act(async () => answer({ user }))
    expect(host.querySelector('[data-shell]')).not.toBeNull()
    expect(hideBoot).toHaveBeenCalledOnce()
  } finally { await act(async () => root.unmount()) }
})

it.each([['athlete', 'test', true], ['athlete', 'other-account', false], ['coach', 'test', false], ['owner', 'test', false]])(
  'offline access for role %s with local owner %s', async (role, owner, allowed) => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  const user = { id: 'test', managedAccess: { required: false, state: 'active_athlete', role } }
  context.user = user
  localStorage.setItem('gym_owner', owner)
  api.mockRejectedValueOnce(new TypeError('network unavailable'))
  try {
    await act(async () => root.render(<ManagedSession user={user}><div data-shell /></ManagedSession>))
    expect(!!host.querySelector('[data-shell]')).toBe(allowed)
    if (!allowed) return
    const shell = host.querySelector('[data-shell]')
    api.mockResolvedValueOnce({ user })
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(host.querySelector('[data-shell]')).toBe(shell)
    api.mockRejectedValueOnce(Object.assign(new Error('session ended'), { status: 401 }))
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(context.setUser).toHaveBeenCalledWith(null)
    await act(async () => window.dispatchEvent(new Event('offline')))
    expect(host.querySelector('[data-shell]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    localStorage.removeItem('gym_owner')
  }
})

it('opens directly in airplane mode, preserves the shell on reconnect, then honors a revocation', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  const user = { id: 'test', managedAccess: { required: false, state: 'independent', role: 'athlete' } }
  context.user = user
  localStorage.setItem('gym_owner', 'test')
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    await act(async () => root.render(<ManagedSession user={user}><div data-shell /></ManagedSession>))
    const shell = host.querySelector('[data-shell]')
    expect(shell).not.toBeNull()
    expect(api).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    api.mockResolvedValueOnce({ user })
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(api).toHaveBeenCalledWith('/api/me', { cache: 'no-store' })
    expect(host.querySelector('[data-shell]')).toBe(shell)
    api.mockRejectedValueOnce(Object.assign(new Error('revoked'), { status: 403 }))
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(context.setUser).toHaveBeenCalledWith(null)
    online.mockReturnValue(false)
    await act(async () => window.dispatchEvent(new Event('offline')))
    expect(host.querySelector('[data-shell]')).toBeNull()
  } finally { await act(async () => root.unmount()) }
})
