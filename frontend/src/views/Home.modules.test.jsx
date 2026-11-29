// @vitest-environment happy-dom
// Settings → Modules on Home: a module switched off takes its cards with it, and brings them
// back when it is on again. Visibility only; what the cards do is their own tests'.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { plannedDayPreviewSheet } from '../components/StartSheets.jsx'
import { dayOverrideSheet } from '../sheets.jsx'
import { todayISO } from '../lib/format.js'
import { presetModules } from '../lib/modules.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../components/StartSheets.jsx', () => ({
  plannedDayPreviewSheet: vi.fn(), startOrPreview: vi.fn(), startPickerSheet: vi.fn(),
}))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const today = todayISO()
const mountWith = (modules, extra = {}) => {
  useStore.setState(s => ({
    S: { ...s.S, routines: [{ id: 'r1', name: 'Push', ex: [] }], workouts: [{ id: 'w1', d: today, start: Date.now() - 4e6, end: Date.now() - 3e6, entries: [] }],
      bodyweight: [{ d: today, w: 80, t: Date.now() }], dayPlan: {}, week: {}, active: null, modules, homeMuscleSets: false, ...extra },
    user: null,
  }))
  act(() => root.render(<Home />))
}
const heads = () => [...host.querySelectorAll('.card-head-title')].map(el => el.textContent)

describe('Home follows the modules', () => {
  it('puts the streak in the header and keeps the gym check-in off Home', () => {
    mountWith({ checkin: true })
    expect(heads()).toContain('Body weight')
    expect(heads()).not.toContain('Check in')
    expect(host.querySelector('.hdr .home-streak').getAttribute('aria-label')).toMatch(/week streak/)
  })

  it('Just training: the week strip and today row stay', () => {
    mountWith(presetModules('training'))
    expect(heads()).not.toContain('Body weight')
    expect(host.querySelector('.home-streak')).toBeNull()
    expect(host.querySelector('[data-tour="today"]')).toBeTruthy()
    expect(host.querySelector('.week')).toBeTruthy()
  })

  it('previews a day with a plan and opens day options on a rest day', () => {
    const weekday = new Date(today + 'T12:00:00').getDay()
    mountWith(undefined, { week: { [weekday]: ['r1'] } })
    act(() => host.querySelector('.wday.today').click())
    expect(plannedDayPreviewSheet).toHaveBeenCalledWith(today)
    act(() => host.querySelector('.wday:not(.today)').click())
    expect(dayOverrideSheet).toHaveBeenCalledTimes(1)
  })

  it('counts each logged or upcoming session and leaves rest days without dots', () => {
    const weekday = new Date(today + 'T12:00:00').getDay()
    mountWith(undefined, {
      weekStart: (weekday === 0 ? 0 : 1),
      routines: [{ id: 'r1', name: 'Push', ex: [] }, { id: 'r2', name: 'Run', ex: [] }],
      week: { [weekday]: ['r1', 'r2'] },
      weekApart: { [weekday]: true },
      workouts: [{ id: 'w1', d: today, routineId: 'r1', entries: [] }, { id: 'w2', d: today, entries: [] }],
    })
    const day = host.querySelector('.wday[aria-current="date"]')
    expect(day.querySelectorAll('.dot.done')).toHaveLength(2)
    expect(day.querySelectorAll('.dot.plan')).toHaveLength(1)
    expect(host.querySelectorAll('.week .dot')).toHaveLength(3)
    expect(host.querySelectorAll('.week .wday')).toHaveLength(7)
  })
})
