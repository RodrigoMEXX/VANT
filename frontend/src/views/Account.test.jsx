// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SettingsRoute } from './Settings.jsx'
import TabBar from '../components/TabBar.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { openPreferredName } from '../components/PasswordAuth.jsx'

vi.mock('../components/PasswordAuth.jsx', async original => ({ ...await original(), openPreferredName: vi.fn() }))
vi.mock('../lib/api.js', async original => ({ ...await original(), api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../components/Avatar.jsx', () => ({ AvatarFace: () => <span aria-hidden="true">R</span> }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('opens Account from the final tab, edits the current alias and reaches a settings subpage', async () => {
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
        <Route path="/account" element={<SettingsRoute />} />
        <Route path="/settings/:page" element={<SettingsRoute />} />
      </Routes>
      <TabBar onStart={() => {}} />
    </MemoryRouter>))
    await act(async () => host.querySelector('[data-tour=tab-account]').click())
    expect(host.querySelector('h1').textContent).toBe('Account')
    expect(host.querySelector('[data-tour=tab-account]').getAttribute('aria-current')).toBe('page')
    expect(host.querySelector('.vant-account-profile').textContent).toContain('Roy')
    act(() => host.querySelector('.vant-account-profile').click())
    expect(openPreferredName).toHaveBeenCalledWith(user)
    await act(async () => host.querySelector('[data-tour=settings-units]').click())
    expect(host.querySelector('h1').textContent).toBe('Units & language')
    expect(host.querySelector('[data-tour=tab-account]').getAttribute('aria-current')).toBe('page')
  } finally {
    act(() => root.unmount())
    host.remove()
    useStore.setState(before)
  }
})

const installRow = host => [...host.querySelectorAll('button.lrow')].find(row => row.textContent.includes('Install VANT'))

it.each([
  ['supervised iPhone', true, 'iPhone', false, true, '/settings/about'],
  ['supervised Android', true, 'Android', false, true, '/account'],
  ['independent iPhone', false, 'iPhone', false, false, '/account'],
  ['supervised desktop', true, 'Macintosh', false, false, '/account'],
  ['supervised installed iPhone', true, 'iPhone', true, false, '/account'],
])('offers restricted manual install help only in a mobile browser: %s', async (_, supervisedLive, ua, installed, expected, entry) => {
  const before = useStore.getState()
  const storageKey = 'vant.install-guide.never.v1'
  const beforeOptOut = localStorage.getItem(storageKey)
  localStorage.setItem(storageKey, '1')
  const uaSpy = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  const modeSpy = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: installed && query === '(display-mode: standalone)', addEventListener() {}, removeEventListener() {},
  }))
  const requested = vi.fn()
  window.addEventListener('vant:install-guide:request', requested)
  useStore.setState({ S: DEF, user: { id: 'synthetic-qa', preferredName: 'QA' }, supervisedLive })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/account" element={<SettingsRoute />} />
        <Route path="/settings/:page" element={<SettingsRoute />} />
      </Routes>
    </MemoryRouter>))
    expect(host.querySelector('h1').textContent).toBe('Account')
    expect(!!installRow(host)).toBe(expected)
    if (expected) {
      expect(host.querySelector('[data-tour=settings-about]')).toBeNull()
      await act(async () => installRow(host).click())
      expect(requested).toHaveBeenCalledTimes(1)
      expect(localStorage.getItem(storageKey)).toBe('1')
    }
  } finally {
    act(() => root.unmount())
    host.remove()
    useStore.setState(before)
    window.removeEventListener('vant:install-guide:request', requested)
    uaSpy.mockRestore()
    modeSpy.mockRestore()
    if (beforeOptOut === null) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, beforeOptOut)
  }
})
