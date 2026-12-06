// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ManagedSession } from './ManagedAccess.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
vi.mock('../store/useStore.js', () => ({
  useStore: Object.assign(select => select({ config: {} }), {
    getState: () => ({ user: { id: 'test' }, updateManagedUser: vi.fn(), refreshConfig: vi.fn() }),
  }),
}))
vi.mock('./PasswordAuth.jsx', () => ({ ProveOwner: () => null }))
vi.mock('./DeleteAccount.jsx', () => ({ DeleteAccountSheet: () => null }))
vi.mock('./Modals.jsx', () => ({ default: () => <div data-modal-host /> }))
vi.mock('./Toast.jsx', () => ({ default: () => null }))
vi.mock('./BrandLogo.jsx', () => ({ default: () => 'VANT' }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/boot.js', () => ({ hideBoot: vi.fn() }))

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
