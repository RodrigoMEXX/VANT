// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import Greeting from './Greeting.jsx'
vi.mock('../lib/api.js', () => ({ api: vi.fn(async (path, opts) => path === '/api/greetings' && !opts?.method ? { history: [{ day: new Date().toLocaleDateString('en-CA'), id: 'GEN-004' }] } : {}) }))
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove() })
it('renders the complete registered name as text in the supplied order', async () => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await act(async () => { root.render(<Greeting user={{ id: 'a', name: 'María $& <b>' }} />); await new Promise(r => setTimeout(r, 10)) })
  const h = host.querySelector('h1')
  expect(h.getAttribute('aria-label')).toBe('María $& <b>, haz que suceda')
  expect(h.querySelector('b')).toBeNull()
})
it('replays the same greeting after reopening without replaying on a rerender', async () => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const user = { id: 'reopen-athlete', name: 'Rodrigo' }
  await act(async () => { root.render(<Greeting user={user} />); await new Promise(r => setTimeout(r, 10)) })
  const first = host.querySelector('.vant-greeting__part')
  expect(first).not.toBeNull()
  await act(async () => { root.render(<Greeting user={user} />) })
  expect(host.querySelector('.vant-greeting__part')).toBe(first)
  await act(async () => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })) })
  expect(host.querySelector('.vant-greeting__part')).not.toBe(first)
  expect(host.querySelector('h1').getAttribute('aria-label')).toBe('Rodrigo, haz que suceda')
})
it('uses the preferred name in the greeting', async () => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await act(async () => { root.render(<Greeting user={{ id: 'preferred-athlete', name: 'Ariadna Fernandez', preferredName: 'Ari' }} />); await new Promise(r => setTimeout(r, 10)) })
  expect(host.querySelector('h1').getAttribute('aria-label')).toBe('Ari, haz que suceda')
})
