// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrainerWorkspaceRoutes } from './trainer/TrainerShell.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  config: { trainers: { on: true, roles: { trainer: true, lead: false } } },
  S: {},
  user: null,
  sync: {},
}))
vi.mock('./store/useStore.js', () => {
  const snapshot = () => ({ ...state, refreshConfig: async () => {}, update: mut => mut(state.S) })
  const useStore = selector => selector(snapshot())
  useStore.getState = snapshot
  useStore.subscribe = () => () => {}
  return { useStore }
})
vi.mock('./lib/trainer-api.js', async importOriginal => ({
  ...await importOriginal(),
  getMembers: async () => ({ members: [], agenda: [] }),
}))
vi.mock('./views/Library.jsx', () => ({
  default: () => <div data-original-exercise-library>Original exercise library</div>,
}))

const mounted = []
function Location() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname}</output>
}
function TrainerView() {
  return <div>Existing trainer athlete view</div>
}
function render(path) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Location />
      <Routes>
        <Route path="/trainer/*" element={<TrainerWorkspaceRoutes TrainerView={TrainerView} />} />
      </Routes>
    </MemoryRouter>,
  ))
  return host
}

beforeEach(() => {
  state.config = { trainers: { on: true, roles: { trainer: true, lead: false } } }
  state.S = {}
  state.user = null
  state.sync = {}
  document.body.innerHTML = ''
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('trainer workspace routes', () => {
  it('redirects the old trainer root to the new trainer home', () => {
    const host = render('/trainer')
    expect(host.querySelector('[data-testid="location"]').textContent).toBe('/trainer/home')
  })

  it('redirects old member links to the athlete detail route', () => {
    const host = render('/trainer/m/u_lea')
    expect(host.querySelector('[data-testid="location"]').textContent).toBe('/trainer/athletes/u_lea')
    expect(host.textContent).toContain('Existing trainer athlete view')
  })

  it('provides the complete trainer route set', () => {
    for (const [path, text] of [
      ['/trainer/home', 'Team'],
      ['/trainer/athletes', 'Existing trainer athlete view'],
      ['/trainer/programs', 'Programs'],
      ['/trainer/calendar', 'Calendar'],
      ['/trainer/library', 'Original exercise library'],
      ['/trainer/settings', 'Settings'],
    ]) {
      const host = render(path)
      expect(host.querySelector('.trainer-content').textContent).toContain(text)
    }
  })

  it('reuses the original openGym exercise library inside the trainer workspace', () => {
    const host = render('/trainer/library')
    expect(host.querySelector('[data-original-exercise-library]')).not.toBeNull()
  })

  it('opens an offline owner’s saved drafts without mounting any athlete projections', () => {
    state.config = null
    state.user = { id: 'coach' }
    state.sync = { offline: true }
    state.S = { trainerPrograms: { p1: { id: 'p1', name: 'Plan guardado', weeks: [{ id: 'w1' }] } } }
    const host = render('/trainer/athletes')
    expect(host.textContent).toContain('Plan guardado')
    expect(host.textContent).not.toContain('Existing trainer athlete view')
    expect(host.querySelector('[data-testid="location"]').textContent).toBe('/trainer/programs')
  })
})
