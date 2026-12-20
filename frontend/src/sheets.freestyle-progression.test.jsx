// @vitest-environment happy-dom
// Freestyle progression (#910): an exercise added to a freestyle workout opens at what you did
// last time (#50), so its settings sheet must not promise "Follow the routine (Linear
// progression)" or offer rules that are never applied, and a mid-session edit of it must not
// apply a linear step nobody picked.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { EXDB } from './lib/exercises.js'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { exConfigSheet } from './sheets.jsx'
import { bindUI } from './components/ui.jsx'
import { buildSessionEntry, buildPlannedEntry } from './lib/session-start.js'
import { buildCompletedWorkout } from './lib/finish-workout.js'
import { freestyleConfig, pickedExerciseConfig } from './lib/history.js'
import { isWarmupRow } from './lib/workout-model.js'

const BENCH = '0025'
const ex = EXDB.find(e => e.id === BENCH)
const mounted = []
function render(sheet) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  host.className = 'sheet'
  const root = createRoot(host)
  mounted.push([root, host])
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const open = (cfg, opts) => {
  exConfigSheet(ex, { sets: 2, reps: 8, weight: 60, mode: 'reps', ...cfg }, vi.fn(), null, null, null, null, 'Add to this workout', opts)
  return render(useUI.getState().sheets.at(-1))
}

describe('the exercise sheet in a freestyle workout', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    bindUI(useUI)
    useUI.setState({ sheets: [] })
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg' } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() }) }) })

  it('anchors one native action that immediately confirms the seed only once', () => {
    const save = vi.fn()
    exConfigSheet(ex, null, save, null, null, { sets: 2, reps: 8, weight: 60, mode: 'reps' }, null, 'Add to this workout', { freestyle: 'add' })
    const host = render(useUI.getState().sheets.at(-1))
    const buttons = [...host.querySelectorAll('button')].filter(b => b.textContent === 'Add to this workout')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].closest('.picker-action-anchor.freestyle-add-action')).not.toBeNull()
    expect(buttons[0].classList.contains('primary')).toBe(true)
    expect(buttons[0].disabled).toBe(false)
    expect(save).not.toHaveBeenCalled()
    act(() => { buttons[0].click(); buttons[0].click() })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ sets: 2, reps: 8, weight: 60 }))
  })

  it('offers a shortcut near the exercise name to focus the configuration without adding', () => {
    const save = vi.fn()
    exConfigSheet(ex, null, save, null, null, { sets: 2, reps: 8, weight: 60, mode: 'reps' }, null, 'Add to this workout', { freestyle: 'add' })
    const host = render(useUI.getState().sheets.at(-1))
    const shortcut = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Exercise settings')
    const mode = host.querySelector('.seg-range')
    expect(shortcut).toBeDefined()
    expect(shortcut.compareDocumentPosition(mode) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    act(() => shortcut.click())
    expect(document.activeElement).toBe(mode.parentElement)
    expect(save).not.toHaveBeenCalled()
    expect(host.querySelector('.freestyle-add-action button').disabled).toBe(false)
  })

  it.each([{ mode: 'time', sec: 30 }, { mode: 'distance', m: 25 }])(
    'preserves the default $mode target when added without edits', target => {
      const save = vi.fn()
      exConfigSheet(ex, null, save, null, null, { sets: 2, ...target }, null, 'Add to this workout', { freestyle: 'add' })
      const host = render(useUI.getState().sheets.at(-1))
      act(() => host.querySelector('.freestyle-add-action button').click())
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ sets: 2, ...target }))
    },
  )

  it('does not float the action in the routine editor or a mid-session edit', () => {
    for (const opts of [{}, { freestyle: 'edit' }]) {
      expect(open({}, opts).querySelector('.freestyle-add-action')).toBeNull()
    }
  })

  it('adding one: says freestyle repeats last time, and offers no rule it would not apply', () => {
    const host = open({ prog: 'double', repsMin: 6 }, { freestyle: 'add' })
    expect(host.textContent).not.toMatch(/Follow the routine/)
    expect(host.textContent).toMatch(/Freestyle repeats what you did last time/)
    expect(host.textContent).not.toMatch(/Double progression/)
    expect(host.textContent).not.toMatch(/Reps from/)
  })

  it('its settings mid-workout: no rule unless one is picked, never "Follow the routine (Linear progression)"', () => {
    const host = open({}, { freestyle: 'edit' })
    expect(host.textContent).not.toMatch(/Follow the routine/)
    expect(host.textContent).toMatch(/No rule \(freestyle\)/)
    expect(host.textContent).toMatch(/Freestyle keeps the numbers you set/)
    const picked = open({ prog: 'double', repsMin: 6 }, { freestyle: 'edit' })
    expect(picked.textContent).toMatch(/Double progression/)
    expect(picked.textContent).toMatch(/Reps from/)
  })

  it('keeps the rule picker everywhere else', () => {
    const host = open({}, {})
    expect(host.textContent).toMatch(/Follow the routine \(Linear progression\)/)
  })
})

describe('a freestyle exercise edited mid-session', () => {
  const work = e => e.sets.filter(s => !isWarmupRow(s))
  const state = () => ({ unit: 'kg', exWeights: {}, routines: [], workouts: [], week: {}, dayPlan: {} })
  const add = (st, edit = {}) => {
    const seed = freestyleConfig(st, { id: BENCH, ...pickedExerciseConfig(BENCH) })
    return { id: BENCH, ...buildSessionEntry(st, BENCH, { ...seed, ...edit }, null, null) }
  }
  const train = (st, entry, r, w) => {
    const sets = entry.sets.map(s => (isWarmupRow(s) ? { ...s, done: true } : { ...s, r, w, done: true }))
    st.workouts.push(buildCompletedWorkout({ id: 'f', d: '2026-09-01', start: 1000, routineIds: [], name: 'Freestyle', entries: [{ ...entry, sets }] }, { end: 1001 }))
  }

  it('is rebuilt at the numbers saved, not a linear step up (the call Workout.jsx makes without a routine)', () => {
    const st = state()
    train(st, add(st, { sets: 2, reps: 8, weight: 60 }), 8, 60)
    const today = add(st)
    expect(work(today).map(s => s.w)).toEqual([60, 60])
    const rebuilt = buildPlannedEntry(st, { ...today.target, id: BENCH }, undefined, { noProg: true })
    expect(rebuilt.plan.policy).toBe('off')
    expect(work(rebuilt).map(s => [s.w, s.r])).toEqual([[60, 8], [60, 8]])
  })
})
