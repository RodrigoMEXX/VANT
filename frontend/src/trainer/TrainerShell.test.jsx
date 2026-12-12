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

vi.mock('../store/useStore.js', () => ({
  useStore: selector => selector({
    config: state.config,
    S: state.S,
    update: mut => {
      const next = structuredClone(state.S)
      mut(next)
      state.S = next
      state.updates.push(next)
    },
  }),
}))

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
  document.body.innerHTML = ''
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('TrainerShell', () => {
  it('owns trainer navigation instead of athlete tabs', () => {
    const { host } = render()
    const labels = [...host.querySelectorAll('.trainer-nav a')].map(link => link.textContent.trim())
    expect(labels).toEqual(['Home', 'Athletes', 'Programs', 'Calendar', 'Library', 'Settings'])
    expect(host.querySelector('#tabbar')).toBeNull()
    expect(host.textContent).toContain('Trainer child')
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
