// @vitest-environment happy-dom
// Settings → Integrations (v1.4.4): the cards by platform and server, the webhook add / test /
// retry / disconnect flow against a mocked API, and the way in from the Settings search.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  user: null, config: null, MOBILE: false, health: null, sheets: [], navs: [], toast: null, calls: [], answers: {}, confirm: null, menu: null,
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: {}, user: mocks.user, config: mocks.config, coachLocal: null })
  const useStore = selector => (selector ? selector(snap()) : snap())
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: mocks.toast, openSheet: render => { mocks.sheets.push(render); return { close: vi.fn() } } })
  const useUI = selector => (selector ? selector(snap()) : snap())
  useUI.getState = snap
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => (...a) => mocks.navs.push(a), useLocation: () => ({ pathname: '/settings/integrations', search: mocks.search || '' }) }))
vi.mock('../lib/api.js', () => ({
  api: vi.fn(async (path, opts) => {
    const body = opts?.body ? JSON.parse(opts.body) : null
    mocks.calls.push([path.split('?')[0], body])
    const a = mocks.answers[path.split('?')[0]]
    if (a instanceof Error) throw a
    return typeof a === 'function' ? a(body) : a ?? {}
  }),
  appBase: () => '/',
}))
vi.mock('../lib/mobile.js', () => ({ get MOBILE() { return mocks.MOBILE } }))
vi.mock('../lib/demo.js', () => ({ DEMO: false }))
vi.mock('../lib/health-sync.js', () => ({
  healthStatus: () => Promise.resolve(mocks.health ? { status: mocks.health.status, platform: mocks.health.platform } : { status: 'unsupported' }),
  loadHealth: () => Promise.resolve(mocks.health || {}),
  onHealthChange: () => () => {},
  disableHealth: vi.fn(async () => ({})),
  disableRead: vi.fn(async () => ({})),
}))
vi.mock('../lib/clipboard.js', () => ({ copyText: vi.fn(async () => true) }))
vi.mock('../sheets.jsx', () => ({
  importFromApp: vi.fn(), importFromHevy: vi.fn(),
  confirmSheet: o => { mocks.confirm = o },
  menuSheet: o => { mocks.menu = o },
}))
vi.mock('../components/CsvExportSheet.jsx', () => ({ csvExportSheet: vi.fn() }))

vi.mock('../components/SisterApps.jsx', () => ({
  useNutritionLink: () => mocks.nutrition ?? null,
  nutritionSheet: vi.fn(),
}))
vi.mock('../components/WebDavBackup.jsx', () => ({
  useWebdavConfig: () => mocks.webdav ?? null,
  webdavSheet: vi.fn(),
}))

import IntegrationsPage from './Integrations.jsx'
import { nutritionSheet } from '../components/SisterApps.jsx'
import { webdavSheet } from '../components/WebDavBackup.jsx'
import { searchSettings } from './settings-pages.js'

let host, root, sheetHost, sheetRoot
beforeEach(() => {
  Object.assign(mocks, { search: '', user: null, config: null, nutrition: null, webdav: null, MOBILE: false, health: null, sheets: [], navs: [], calls: [], answers: {}, confirm: null, menu: null, toast: vi.fn() })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  sheetHost = document.createElement('div'); document.body.appendChild(sheetHost); sheetRoot = createRoot(sheetHost)
})
afterEach(() => {
  act(() => { root.unmount(); sheetRoot.unmount() })
  host.remove(); sheetHost.remove()
})

const mount = async (props = {}) => {
  await act(async () => { root.render(<IntegrationsPage {...props} />) })
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}
const card = id => host.querySelector(`[data-card="${id}"]`)
const pill = id => card(id)?.querySelector('.intg-pill')?.textContent
const action = id => card(id)?.querySelector('.intg-act')
const closeSheet = vi.fn()
const showSheet = async () => {
  await act(async () => { sheetRoot.render(<>{mocks.sheets.at(-1)(closeSheet)}</>) })
  await act(async () => { await Promise.resolve() })
}
const sheetBtn = text => [...sheetHost.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const type = (input, v) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

describe('the cards', () => {
  it('does not advertise legacy integrations or duplicate CSV exports, and still offers file import', async () => {
    await mount()
    for (const id of ['apple-health', 'health-connect', 'hevy', 'opennutrition', 'webdav', 'strava', 'csv']) expect(card(id)).toBeNull()
    expect(host.textContent).not.toMatch(/Works with|openRunning/)
    expect(action('files')).toBeTruthy()
    expect(host.querySelector('input[type=file]').accept).toContain('.csv')
    expect(pill('webhook')).toBe('Needs your server')
    expect(action('webhook')).toBeNull()
    expect(card('coach')).toBeNull()
    expect(card('webhook').querySelector('.intg-open').getAttribute('aria-label')).toBe('Webhooks, Needs your server')
  })

  it('retains access to existing openNutrition and WebDAV links, even when a link needs attention', async () => {
    mocks.nutrition = { error: 'revoked' }
    mocks.webdav = { foreign: true }
    await mount()
    expect(pill('opennutrition')).toBe('Needs attention')
    expect(pill('webdav')).toBe('Needs attention')
    expect(host.textContent).not.toContain('openRunning')
    act(() => { action('opennutrition').click(); action('webdav').click() })
    expect(nutritionSheet).toHaveBeenCalled()
    expect(webdavSheet).toHaveBeenCalled()
  })

  it('does not offer new native Health Connect links on Android', async () => {
    mocks.MOBILE = true
    mocks.health = { status: 'available', platform: 'android', on: false }
    await mount({ android: true })
    expect(card('health-connect')).toBeNull()
    expect(card('apple-health')).toBeNull()
  })

  it('on iPhone, connected Apple Health offers Disconnect, which asks what happens to what it wrote', async () => {
    mocks.MOBILE = true
    mocks.health = { status: 'available', platform: 'ios', on: true, at: Date.now() - 60000 }
    await mount({ ios: true })
    expect(card('health-connect')).toBeNull()
    expect(pill('apple-health')).toBe('Connected')
    act(() => card('apple-health').querySelector('.intg-open').click())
    await showSheet()
    act(() => sheetBtn('Disconnect').click())
    expect(mocks.menu.title).toBe('Disconnect Apple Health?')
    expect(mocks.menu.items.map(i => i.label)).toEqual(['Stop, keep what it wrote', 'Stop and remove what it wrote'])
  })

  it('signed in on a server without webhooks: no card, unless you run the place', async () => {
    mocks.user = { id: 'u1' }
    await mount()
    expect(card('webhook')).toBeNull()
    mocks.user = { id: 'u1', admin: true }
    await mount()
    expect(pill('webhook')).toBe('Off')
    act(() => action('webhook').click())
    await showSheet()
    expect(sheetHost.textContent).toContain('INTEGRATIONS=webhook')
  })
})

describe('webhooks', () => {
  const conn = over => ({ id: 'c_1', provider: 'webhook', label: 'Home Assistant', events: ['workout.finished'], paused: false, status: 'connected', info: { url: 'https://ha.example.com/api/webhook/…7f3a' }, lastOk: Date.now() - 3600_000, lastError: null, failed: 0, ...over })
  beforeEach(() => {
    mocks.user = { id: 'u1', name: 'Dana' }
    mocks.config = { integrations: { providers: ['webhook'] } }
  })

  it('connect: the URL is checked here first, then the server answers with the secret, shown once', async () => {
    mocks.answers['/api/integrations'] = { providers: [{ id: 'webhook', max: 10 }], connections: [] }
    mocks.answers['/api/integrations/connect'] = { connection: conn(), reveal: { secret: 'ogwh_abc123' } }
    await mount()
    expect(pill('webhook')).toBe('Off')
    expect(action('webhook').textContent).toBe('Connect')
    act(() => action('webhook').click())
    await showSheet()
    const [url, name] = sheetHost.querySelectorAll('input')
    await type(url, 'http://192.168.1.5:8123/api/webhook/x')
    await act(async () => { sheetBtn('Add webhook').click() })
    expect(sheetHost.querySelector('[role="alert"]').textContent).toBe('It has to start with https://.')
    expect(mocks.calls.some(c => c[0] === '/api/integrations/connect')).toBe(false)
    // The problem sits under the URL it is about and is tied to it (Integrations pass, I8).
    expect(url.getAttribute('aria-invalid')).toBe('true')
    expect(url.getAttribute('aria-describedby')).toBe(sheetHost.querySelector('[role="alert"]').id)
    expect(url.nextElementSibling.getAttribute('role')).toBe('alert')
    expect(sheetHost.querySelector('label[for="intg-url"]').textContent).toBe('Webhook URL')
    await type(url, 'https://ha.example.com/api/webhook/opengym-7f3a')
    await type(name, 'Home Assistant')
    // Records too, on top of the default.
    act(() => [...sheetHost.querySelectorAll('.lrow')].find(r => r.textContent.includes('New personal record')).querySelector('[role="switch"]').click())
    await act(async () => { sheetBtn('Add webhook').click() })
    const sent = mocks.calls.find(c => c[0] === '/api/integrations/connect')[1]
    expect(sent).toEqual({ provider: 'webhook', url: 'https://ha.example.com/api/webhook/opengym-7f3a', label: 'Home Assistant', events: ['workout.finished', 'workout.pr'] })
    expect(sheetHost.querySelector('.intg-secret').textContent).toBe('ogwh_abc123')
    expect(sheetHost.textContent).toContain('You will see it only now')
  })

  it('the server refusing a URL is said in plain words', async () => {
    mocks.answers['/api/integrations'] = { providers: [{ id: 'webhook', max: 10 }], connections: [] }
    mocks.answers['/api/integrations/connect'] = Object.assign(new Error('url points at a private address (your admin can allow the home network)'), { status: 400, code: 'url' })
    await mount()
    act(() => action('webhook').click())
    await showSheet()
    await type(sheetHost.querySelector('input'), 'https://10.0.0.5/hook')
    await act(async () => { sheetBtn('Add webhook').click() })
    expect(sheetHost.querySelector('[role="alert"]').textContent).toBe('Your server said no to that URL: url points at a private address (your admin can allow the home network)')
  })

  it('a webhook that needs attention: test, retry and disconnect from its sheet', async () => {
    const broken = conn({ status: 'attention', failed: 2, lastError: { at: Date.now() - 60000, msg: 'The receiver answered 503.' } })
    mocks.answers['/api/integrations'] = { providers: [{ id: 'webhook', max: 10 }], connections: [broken] }
    mocks.answers['/api/integrations/retry'] = { requeued: 2, connection: conn() }
    mocks.answers['/api/integrations/test'] = { ok: true, status: 204, connection: conn() }
    mocks.answers['/api/integrations/disconnect'] = { ok: true }
    await mount()
    expect(pill('webhook')).toBe('Needs attention')
    expect(action('webhook').textContent).toBe('Manage')
    act(() => action('webhook').click())
    await showSheet()
    expect(sheetHost.textContent).toContain('ha.example.com/api/webhook/…7f3a')
    act(() => [...sheetHost.querySelectorAll('.lrow')].find(r => r.textContent.includes('Home Assistant')).click())
    await showSheet()
    expect(sheetHost.textContent).toContain('The receiver answered 503.')
    await act(async () => { sheetBtn('Retry').click() })
    expect(mocks.calls.find(c => c[0] === '/api/integrations/retry')[1]).toEqual({ id: 'c_1' })
    expect(mocks.toast).toHaveBeenCalledWith('Sending again')
    expect(sheetHost.textContent).not.toContain('The receiver answered 503.')
    await act(async () => { sheetBtn('Send test event').click() })
    expect(mocks.toast).toHaveBeenCalledWith('Test event delivered')
    // Disconnect is the last thing in the sheet, a red row in a group of its own (P4, P6).
    const btns = [...sheetHost.querySelectorAll('button')]
    expect(btns[btns.length - 1]).toBe(sheetBtn('Disconnect'))
    expect(sheetBtn('Disconnect').closest('.intg-end')).toBeTruthy()
    expect(sheetBtn('Disconnect').classList.contains('danger')).toBe(true)
    act(() => sheetBtn('Disconnect').click())
    expect(mocks.confirm.title).toBe('Disconnect this webhook?')
    await act(async () => { await mocks.confirm.onConfirm() })
    expect(mocks.calls.find(c => c[0] === '/api/integrations/disconnect')[1]).toEqual({ id: 'c_1' })
    expect(mocks.toast).toHaveBeenCalledWith('Webhook removed')
  })

  it('switching the last event off is refused here, before it reaches the server', async () => {
    mocks.answers['/api/integrations'] = { providers: [{ id: 'webhook', max: 10 }], connections: [conn()] }
    await mount()
    act(() => action('webhook').click())
    await showSheet()
    act(() => [...sheetHost.querySelectorAll('.lrow')].find(r => r.textContent.includes('Home Assistant')).click())
    await showSheet()
    act(() => [...sheetHost.querySelectorAll('.lrow')].find(r => r.textContent.includes('Workout finished')).querySelector('[role="switch"]').click())
    expect(mocks.toast).toHaveBeenCalledWith('Pick at least one thing to send.')
    expect(mocks.calls.some(c => c[0] === '/api/integrations/update')).toBe(false)
  })
})

describe('the Settings search', () => {
  it('finds the page and its cards by what people type', () => {
    const ctx = { user: null, mobile: false, demo: false }
    const tr = s => s
    expect(searchSettings('integrations', ctx, tr)[0]).toMatchObject({ page: 'integrations', isPage: true })
    expect(searchSettings('home assistant', ctx, tr).map(h => h.title)).toContain('Webhooks')
    expect(searchSettings('garmin', ctx, tr).map(h => h.title)).not.toContain('Garmin')
    expect(searchSettings('csv', ctx, tr).map(h => h.title)).toContain('Export as spreadsheet (CSV)')
    expect(searchSettings('csv', ctx, tr).map(h => h.title)).not.toContain('Spreadsheet (CSV)')
    expect(searchSettings('webhook', { user: { id: 'u' }, mobile: false, integrations: [] }, tr).map(h => h.title)).not.toContain('Webhooks')
    expect(searchSettings('Import from Hevy', ctx, tr).map(h => h.title)).not.toContain('Import from Hevy')
    expect(searchSettings('Get the Android app', ctx, tr).map(h => h.title)).not.toContain('Get the Android app')
  })

  it('hides new Strava connections but preserves management when already connected', async () => {
    mocks.user = { id: 'u1' }
    mocks.config = { integrations: { providers: ['strava'] } }
    mocks.answers['/api/integrations'] = { providers: [{ id: 'strava', kind: 'oauth', max: 1 }], connections: [] }
    await mount()
    expect(card('strava')).toBeNull()
    act(() => root.unmount()); root = createRoot(host)
    const strava = { id: 'c_s', provider: 'strava', label: 'Ana Lift', info: { athlete: 'Ana Lift', strength: 'off' }, events: ['workout.finished'], status: 'connected', paused: false }
    mocks.answers['/api/integrations'] = { providers: [{ id: 'strava', kind: 'oauth', max: 1 }], connections: [strava] }
    mocks.answers['/api/integrations/update'] = b => ({ connection: { ...strava, info: { ...strava.info, strength: b.strength ? 'on' : 'off' } } })
    mocks.search = '?intg=strava&connected=1'
    await mount()
    expect(mocks.toast).toHaveBeenCalledWith('Strava connected. Your next workout goes up by itself.')
    expect(mocks.navs.at(-1)).toEqual(['/settings/integrations', { replace: true }])
    expect(pill('strava')).toBe('Connected')
    act(() => action('strava').click())
    await showSheet()
    expect(sheetHost.textContent).toContain('Ana Lift')
    await act(async () => { sheetHost.querySelector('[aria-label="Strength workouts too"]').click() })
    expect(mocks.calls.find(c => c[0] === '/api/integrations/update')[1]).toEqual({ id: 'c_s', strength: true })
  })
})

describe('VANT Connect', () => {
  it('shows the private HealthySync setup for an enabled session and requires consent', async () => {
    mocks.user = { id: 'test-member' }
    mocks.config = { healthsync: true }
    mocks.answers['/api/healthsync'] = { connected: false, scopes: [] }
    mocks.answers['/api/healthsync/connect'] = body => {
      mocks.answers['/api/healthsync'] = { connected: true, scopes: body.scopes }
      return { url: 'https://vant.example.test', token: 'fixture-token' }
    }
    await mount()
    const button = [...host.querySelectorAll('button')].find(item => item.textContent.includes('HealthySync'))
    expect(button).toBeTruthy()
    await act(async () => button.click())
    await showSheet()
    expect(sheetHost.textContent).toContain('Connect Apple Health')
    expect(mocks.calls.some(([url]) => url === '/api/healthsync/connect')).toBe(false)
    await act(async () => sheetBtn('Get started').click())
    await act(async () => sheetBtn('Continue').click())
    expect(sheetHost.querySelector('a[href*="id6776575569"]')).toBeTruthy()
    await act(async () => sheetBtn('HealthySync is installed').click())
    await act(async () => sheetBtn('Continue').click())
    expect(sheetHost.textContent).toContain('My own backend')
    await act(async () => sheetBtn('I selected it').click())
    expect([...sheetHost.querySelectorAll('input[type="checkbox"]')].map(input => input.checked)).toEqual([true, true, false, false, false])
    expect(mocks.calls.some(([url]) => url === '/api/healthsync/connect')).toBe(false)
    await act(async () => sheetBtn('Accept and continue').click())
    expect(mocks.calls).toContainEqual(['/api/healthsync/connect', { consent: true, scopes: ['workouts', 'recovery'] }])
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    try {
      expect(sheetHost.textContent).not.toContain('fixture-token')
      await act(async () => sheetBtn('Copy VANT address').click())
      expect(write).toHaveBeenLastCalledWith('https://vant.example.test')
      await act(async () => sheetBtn('Address pasted').click())
      expect(sheetHost.innerHTML).not.toContain('fixture-token')
      await act(async () => sheetBtn('Copy private code').click())
      expect(write).toHaveBeenLastCalledWith('fixture-token')
    } finally {
      write.mockRestore()
      localStorage.clear()
    }

  })
})

it('hides provisioned AI and MCP without hiding Calendar feed or API tokens', async () => {
  mocks.user = { id: 'owner', admin: true }
  mocks.config = { api_tokens: true, mcp: true, coach: { enabled: true } }
  await mount()
  expect(card('coach')).toBeNull()
  expect(card('mcp')).toBeNull()
  expect(card('calendar')).not.toBeNull()
  expect(host.textContent).toContain('API tokens')
})

it('shows a managed athlete only how to disconnect their existing webhook', async () => {
  mocks.user = { id: 'qa', admin: true }
  mocks.config = { managed_access: true, legacy_webhooks: true }
  mocks.answers['/api/integrations'] = { providers: [], connections: [
    { id: 'qa-old', provider: 'webhook', label: 'QA old link', paused: false, status: 'connected' },
  ] }
  await mount({ cleanupOnly: true })
  expect(action('webhook')).toBeTruthy()
  act(() => action('webhook').click())
  await showSheet()
  expect(sheetBtn('Add a webhook')).toBeUndefined()
  act(() => [...sheetHost.querySelectorAll('.lrow')].find(row => row.textContent.includes('QA old link')).click())
  await showSheet()
  expect(sheetBtn('Disconnect')).toBeTruthy()
  expect(sheetBtn('Send test event')).toBeUndefined()
})

it('keeps Calendar Feed discoverable when generic token creation is unavailable', () => {
  const ctx = { user: { id: 'qa' }, apiTokens: true, tokenPage: false }
  expect(searchSettings('calendar feed', ctx, s => s).map(hit => hit.title)).toContain('Calendar feed')
  expect(searchSettings('api tokens', ctx, s => s).map(hit => hit.title)).not.toContain('API tokens')
})
