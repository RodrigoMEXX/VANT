// @vitest-environment happy-dom
// #887: a cardio exercise logged by distance. The heading switches Speed and Distance, the row
// takes km (or miles), and the speed is worked out from the distance and the minutes.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { buildPlannedEntry } from '../lib/session-start.js'
import { buildCompletedWorkout } from '../lib/finish-workout.js'
import { DEF, useStore } from '../store/useStore.js'

vi.mock('../lib/sound.js', () => ({ beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const BIKE = '2138'
let root, container

function mount(settings = {}, entry) {
  const S = { ...JSON.parse(JSON.stringify(DEF)), ...settings }
  S.active = { id: 'd', d: '2026-11-03', start: Date.now(), name: 'Cardio', bw: null, cur: 0,
    entries: [entry || { id: BIKE, target: { sets: 1, min: 30, speed: 8 }, sets: [{ min: 30, speed: 8, done: false }] }] }
  useStore.setState({ S, user: null })
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
afterEach(() => { act(() => root.unmount()); container.remove() })
const cellAt = n => container.querySelector('.setrow').querySelectorAll('.stp')[n]
const type = (n, value) => {
  const input = cellAt(n).querySelector('input')
  act(() => {
    Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const row = () => useStore.getState().S.active.entries[0].sets[0]

describe('cardio by distance (#887)', () => {
  it('switches the heading, shows speed × time, and works the speed out from a typed distance', () => {
    mount()
    const swap = () => container.querySelector('.sethead .hd-swap')
    expect(swap().textContent).toBe('Speed (km/h)')
    act(() => swap().click())
    expect(useStore.getState().S.cardioBy).toEqual({ [BIKE]: 'distance' })
    expect(swap().textContent).toBe('Distance (km)')
    expect(cellAt(1).querySelector('input').value).toBe('4')    // 8 km/h for 30 min
    type(1, '5')
    expect(row()).toMatchObject({ km: 5, speed: 10 })
    type(0, '25')
    expect(row()).toMatchObject({ min: 25, km: 5, speed: 12 })
    act(() => swap().click())
    expect(useStore.getState().S.cardioBy).toEqual({})
    expect(cellAt(1).querySelector('input').value).toBe('12')
  })
  it('in miles for an mph profile, stored in km', () => {
    mount({ unit: 'lb', cardioBy: { [BIKE]: 'distance' } })
    expect(container.querySelector('.sethead .hd-swap').textContent).toBe('Distance (mi)')
    type(1, '3.1')
    expect(row().km).toBeCloseTo(4.989, 3)
  })
})

it('logs each prescribed running repetition in seconds and hides the load input', () => {
  mount({}, { id: BIKE, target: { mode: 'distance', prescriptionKind: 'running', trackRepTime: true },
    sets: [{ m: 100, targetReps: 2, done: false }] })
  const interval = container.querySelector('.interval-setrow')
  expect(interval.textContent).toContain('100 m')
  expect(interval.querySelectorAll('input:not([type="checkbox"])')).toHaveLength(0)
  act(() => interval.querySelector('[data-tour="tick"]').click())
  const reps = [...interval.querySelectorAll('.rep-time-entry')]
  expect(reps).toHaveLength(2)
  for (const [index, cents] of ['20', '09'].entries()) {
    expect(reps[index].querySelectorAll('input')).toHaveLength(3)
    for (const [label, value] of [['Seconds', '11'], ['Hundredths', cents]]) {
      const input = reps[index].querySelector(`input[aria-label="${label}"]`)
      act(() => {
        Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value').set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
  }
  expect(row().repTimes).toEqual([11.2, 11.09])
  expect(row()).not.toHaveProperty('w')
})

it('offers RIR on a strength prescription even when the profile logs no effort', () => {
  mount({ effort: 'none' }, { id: '0025', target: { mode: 'reps', prescriptionKind: 'strength' },
    sets: [{ r: 8, w: 40, done: false }] })
  expect(container.querySelector('.effcell')).not.toBeNull()
})


it.each([
  ['plyometric', 'list'],
  ['ballistic', 'focus'],
])('lets an athlete check prescribed %s sets in %s without entering any metrics', (kind, workoutView) => {
  const cfg = { id: '0025', mode: 'reps', prescriptionKind: kind,
    prescribedSets: [{ r: 5, w: 4, restSec: 0 }, { r: 8, w: 6, restSec: 0 }] }
  const entry = { id: cfg.id, ...buildPlannedEntry(DEF, cfg, null) }
  mount({ effort: 'rpe', workoutView }, entry)
  expect(container.querySelector('.focus-view') !== null).toBe(workoutView === 'focus')
  expect(container.textContent).toContain('5 reps')
  expect(container.querySelectorAll('.setrow input, .focus-set input, .effcell, .rep-time-fields, .wk-add')).toHaveLength(0)
  const tick = container.querySelector('[data-tour="tick"]')
  expect(tick).not.toBeNull()
  act(() => tick.click())
  expect(row()).toMatchObject({ done: true })
  const logged = buildCompletedWorkout(useStore.getState().S.active).entries[0]
  expect(logged.target.prescriptionKind).toBe(kind)
  expect(logged.sets).toEqual([{ done: true, at: expect.any(Number) }, { done: false }])
})
