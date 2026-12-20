// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Account from './Account.jsx'
import TabBar from '../components/TabBar.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { openPreferredName } from '../components/PasswordAuth.jsx'

vi.mock('../components/PasswordAuth.jsx', async original => ({ ...await original(), openPreferredName: vi.fn() }))
vi.mock('../components/Avatar.jsx', () => ({ AvatarFace: () => <span aria-hidden="true">R</span> }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('opens Account from the final tab, edits the current alias and reaches Settings', async () => {
  const before = useStore.getState()
  const user = { id: 'qa', name: 'Registered name', preferredName: 'Roy' }
  useStore.setState({ S: DEF, user })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route path="/account" element={<Account />} />
        <Route path="/settings" element={<h1>Settings</h1>} />
      </Routes>
      <TabBar onStart={() => {}} />
    </MemoryRouter>))
    await act(async () => host.querySelector('[data-tour=tab-account]').click())
    expect(host.querySelector('h1').textContent).toBe('Account')
    expect(host.querySelector('[data-tour=tab-account]').getAttribute('aria-current')).toBe('page')
    expect(host.querySelector('.vant-account-profile').textContent).toContain('Roy')
    act(() => host.querySelector('.vant-account-profile').click())
    expect(openPreferredName).toHaveBeenCalledWith(user)
    await act(async () => host.querySelector('[data-tour=settings-gear]').click())
    expect(host.querySelector('h1').textContent).toBe('Settings')
    expect(host.querySelector('[data-tour=tab-account]').getAttribute('aria-current')).toBe('page')
  } finally {
    act(() => root.unmount())
    host.remove()
    useStore.setState(before)
  }
})
