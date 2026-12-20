// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import Greeting from './Greeting.jsx'
vi.mock('../lib/api.js', () => ({ api: vi.fn(async (path, opts) => path === '/api/greetings?v=2' && !opts?.method ? { history: [{ day: new Date().toLocaleDateString('en-CA'), id: 'WEL-001' }] } : {}) }))
let host, root
afterEach(() => { if (root) act(() => root.unmount()); host?.remove() })
it('uses the safe first name for a legacy profile', async () => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await act(async () => { root.render(<Greeting user={{ id: 'a', name: 'María $& <b>' }} />); await new Promise(r => setTimeout(r, 10)) })
  const h = host.querySelector('h1')
  expect(h.getAttribute('aria-label')).toBe('Hola, María')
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
  expect(host.querySelector('h1').getAttribute('aria-label')).toBe('Hola, Rodrigo')
})
it('uses the preferred name in the greeting', async () => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await act(async () => { root.render(<Greeting user={{ id: 'preferred-athlete', name: 'Ariadna Fernandez', preferredName: 'Ari' }} />); await new Promise(r => setTimeout(r, 10)) })
  expect(host.querySelector('h1').getAttribute('aria-label')).toBe('Hola, Ari')
})
it('keeps an offline phrase on a second mount and does not reuse the old cache', async () => {
  const user = { id: 'offline-athlete', preferredName: 'Ángela' }
  const online = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'onLine')
  Object.defineProperty(navigator, 'onLine', { configurable:true, value:false })
  localStorage.setItem('vant-greetings:offline-athlete', JSON.stringify([{ day:new Date().toLocaleDateString('en-CA'),id:'GEN-004' }]))
  try {
    host = document.createElement('div'); document.body.append(host); root = createRoot(host)
    await act(async () => root.render(<Greeting user={user} />))
    const label = host.querySelector('h1').getAttribute('aria-label')
    expect(label).toContain('Ángela')
    expect(localStorage.getItem('vant-greetings:offline-athlete')).toBeNull()
    await act(async () => root.render(null))
    await act(async () => root.render(<Greeting user={user} training />))
    expect(host.querySelector('h1').getAttribute('aria-label')).toBe(label)
  } finally {
    delete navigator.onLine
    if (online && !Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'onLine')) Object.defineProperty(Object.getPrototypeOf(navigator), 'onLine', online)
  }
})
