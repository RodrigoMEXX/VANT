// @vitest-environment happy-dom
import React, { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TrainerShell from './TrainerShell.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  config: { trainers: { on: true, roles: { trainer: true, lead: false } } },
  S: {},
  updates: [],
}))

vi.mock('../store/useStore.js', () => {
  const snapshot = () => ({
    user: { id: 'qa-coach' },
    config: state.config,
    S: state.S,
    update: mut => {
      const next = structuredClone(state.S)
      mut(next)
      state.S = next
      state.updates.push(next)
    },
  })
  const useStore = selector => selector(snapshot())
  // schedule-drafts subscribes directly to the real Zustand store; make this
  // narrow navigation test's mock match that surface without changing product.
  useStore.getState = snapshot
  useStore.subscribe = () => () => {}
  return { useStore }
})

const mounted = []
function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname}</output>
}
function Child({ onUnmount }) {
  useEffect(() => () => onUnmount?.(), [onUnmount])
  return <div>Trainer child</div>
}
function render(path = '/trainer/home', child = <Child />) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Location />
      <Routes>
        <Route path="/trainer" element={<TrainerShell />}>
          <Route path="home" element={child} />
          <Route path="athletes" element={<div>Athletes route</div>} />
        </Route>
        <Route path="/home" element={<div>Athlete home</div>} />
      </Routes>
    </MemoryRouter>,
  ))
  return { host, root }
}

beforeEach(() => {
  state.config = { trainers: { on: true, roles: { trainer: true, lead: false } } }
  state.S = {}
  state.updates = []
  localStorage.removeItem('vant:trainer-sidebar-collapsed')
  document.body.innerHTML = ''
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerShell', () => {
  it('owns trainer navigation instead of athlete tabs', () => {
    const { host } = render()
    const labels = [...host.querySelectorAll('.trainer-nav a')].map(link => link.textContent.trim())
    expect(labels).toEqual(['Team', 'Athletes', 'Programs', 'Calendar', 'Library', 'Settings'])
    expect(host.querySelector('#tabbar')).toBeNull()
    expect(host.textContent).toContain('Trainer child')
  })

  it('collapses the desktop sidebar without unmounting the route or mobile navigation', () => {
    const onUnmount = vi.fn()
    const { host } = render('/trainer/home', <Child onUnmount={onUnmount} />)
    const toggles = () => host.querySelectorAll('button[aria-controls="trainer-sidebar"]')
    const toggle = toggles()[0]
    const sidebar = host.querySelector('#trainer-sidebar')
    expect(toggles()).toHaveLength(1)
    expect(sidebar.querySelector('.trainer-brand button')).toBe(toggle)
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.getAttribute('aria-label')).toBe('Hide sidebar')
    expect(sidebar.hidden).toBe(false)
    toggle.focus()
    act(() => toggle.click())
    const collapsedToggle = toggles()[0]
    expect(toggles()).toHaveLength(1)
    expect(host.querySelector('.trainer-content .trainer-sidebar-toggle')).toBe(collapsedToggle)
    expect(collapsedToggle.getAttribute('aria-expanded')).toBe('false')
    expect(collapsedToggle.getAttribute('aria-label')).toBe('Show sidebar')
    expect(document.activeElement).toBe(collapsedToggle)
    expect(sidebar.hidden).toBe(true)
    expect(host.querySelector('.trainer-mobile-nav a[href="/trainer/athletes"]')).toBeTruthy()
    expect(onUnmount).not.toHaveBeenCalled()
    expect(state.updates).toEqual([])
    const reopened = render().host
    expect(reopened.querySelector('#trainer-sidebar').hidden).toBe(true)
    collapsedToggle.focus()
    act(() => collapsedToggle.click())
    expect(sidebar.hidden).toBe(false)
    expect(toggles()).toHaveLength(1)
    expect(document.activeElement).toBe(sidebar.querySelector('.trainer-brand button'))
  })

  it('switches to the athlete workspace and remembers that explicit choice', () => {
    const { host } = render()
    act(() => host.querySelector('[data-workspace="athlete"]').click())
    expect(state.updates.at(-1).workspaceMode).toBe('athlete')
    expect(host.querySelector('[data-testid="location"]').textContent).toBe('/home')
  })

  it('uses the brand accent by default and respects explicit profile accents', () => {
    state.S = { accent: 'lime' }
    const original = render().host
    expect(original.querySelector('.trainer-workspace').dataset.trainerAccent).toBe('brand')
    state.S = { accent: 'lime', edited: { accent: 1 } }
    const custom = render().host
    expect(custom.querySelector('.trainer-workspace').dataset.trainerAccent).toBe('profile')
  })

  it('redirects immediately and unmounts cached trainer content when the role disappears', () => {
    const onUnmount = vi.fn()
    const { host, root } = render('/trainer/home', <Child onUnmount={onUnmount} />)
    state.config = { trainers: { on: true, roles: { trainer: false, lead: false } } }
    act(() => root.render(
      <MemoryRouter initialEntries={['/trainer/home']}>
        <Location />
        <Routes>
          <Route path="/trainer" element={<TrainerShell />}><Route path="home" element={<Child onUnmount={onUnmount} />} /></Route>
          <Route path="/home" element={<div>Athlete home</div>} />
        </Routes>
      </MemoryRouter>,
    ))
    expect(host.textContent).toContain('Athlete home')
    expect(onUnmount).toHaveBeenCalledOnce()
  })
})
