// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { DEF, useStore } from './store/useStore.js'
import { reconcileProgrammeSchedule, startProgramme } from './lib/programmes.js'
import { todayISO } from './lib/format.js'

vi.mock('./lib/programmes.js', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, reconcileProgrammeSchedule: vi.fn(actual.reconcileProgrammeSchedule) }
})
vi.mock('./lib/sound.js', async importOriginal => ({ ...(await importOriginal()), setPlayOnSilent: vi.fn(), setVibrate: vi.fn(), setAlarmBuzzer: vi.fn(), setNativeBuzzer: vi.fn() }))
vi.mock('./lib/api.js', async importOriginal => ({ ...(await importOriginal()), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, original
const state = () => JSON.parse(JSON.stringify(DEF))
beforeEach(() => {
  original = useStore.getState()
  localStorage.setItem('gym_guest', '1')
  window.location.hash = '#/account'
  window.scrollTo = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  reconcileProgrammeSchedule.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useStore.setState({ S: original.S, ready: original.ready, user: original.user, boot: original.boot })
  localStorage.removeItem('gym_guest')
})
const mount = async S => {
  useStore.setState({ S, ready: true, user: null, boot: async () => {} })
  await act(async () => { root.render(<App />) })
}

it('does not reconcile an inactive personal programme at boot or after synced programme definitions change', async () => {
  const S = state()
  S.programme = null
  await mount(S)
  await act(async () => { useStore.setState({ S: { ...S, programmes: { ...S.programmes } } }) })
  expect(reconcileProgrammeSchedule).not.toHaveBeenCalled()
})

it('still reconciles a newly active flexible programme and changes to the active definition', async () => {
  const S = state()
  S.routines = [{ id: 'A', name: 'A', ex: [] }, { id: 'B', name: 'B', ex: [] }]
  S.programmes = { P: { id: 'P', name: 'P', at: 1, days: {}, weeks: [{ days: { 1: ['A'] } }] } }
  await mount(S)
  const active = structuredClone(S)
  expect(startProgramme(active, 'P', todayISO())).toBe(true)
  await act(async () => { useStore.setState({ S: active }) })
  expect(reconcileProgrammeSchedule).toHaveBeenCalled()
  const next = structuredClone(useStore.getState().S)
  next.programmes.P.weeks[0].days = { 1: ['B'] }
  await act(async () => { useStore.setState({ S: next }) })
  expect(useStore.getState().S.week).toEqual({ 1: ['B'] })
  expect(useStore.getState().S.programme.id).toBe('P')
})
