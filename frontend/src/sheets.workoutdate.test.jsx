// @vitest-environment happy-dom
// Editing when a saved workout happened (#218). The sets are the record and are never touched;
// what moves is where the session sits in history — which is also what the PR badges and the
// legacy sync key depend on, so both are checked from the sheet, not just from the helper.
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { pickWorkoutMinutes } from './test/finish-workout-metrics.jsx'
import { workoutDateSheet, workoutDetailSheet, workoutDurationSheet } from './sheets.jsx'
import { backfillStart } from './lib/backfill.js'
import { startTimeOf } from './lib/workout-date.js'
import { pickDate } from './components/DateField.test-util.js'
import { workoutOption } from './lib/workout-options.test-util.js'

const mounted = []
function render(open) {
  open()
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const type = (el, value) => {
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const unmountAll = () => act(() => { mounted.splice(0).forEach(r => r.unmount()) })

const entry = (id, w) => ({ id, sets: [{ w, r: 5, done: true }] })
const workout = (id, d, time, min, entries, prs = []) => {
  const start = backfillStart(d, time)
  return { id, d, start, end: start + min * 60000, name: id, vol: 100, entries, prs }
}
const history = () => useStore.getState().S.workouts
const setHistory = workouts => useStore.setState(s => ({ S: { ...s.S, workouts } }))

describe('changing the date of a saved workout', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [], toasts: [], toast: vi.fn() })
    document.body.innerHTML = ''
    setHistory([
      workout('early', '2026-08-20', '18:00', 60, [entry('bench', 80)], ['bench']),
      workout('late', '2026-08-25', '07:30', 47, [entry('bench', 90)], ['bench']),
    ])
  })
  afterEach(unmountAll)

  it('is offered from the workout detail sheet and opens prefilled', () => {
    const host = render(() => workoutDetailSheet(history()[1]))
    const open = workoutOption(host, 'Change date & time')
    expect(open).toBeTruthy()
    const edit = render(() => open.click())
    expect(edit.querySelector('h3').textContent).toBe('Change date & time')
    expect(edit.querySelector('[data-datefield]').value).toBe('2026-08-25')
    expect(edit.querySelector('input[type=time]').value).toBe('07:30')
  })

  it('moves the session, keeps the length it had and re-files it in date order', () => {
    const host = render(() => workoutDateSheet(history()[1]))
    pickDate(host.querySelector('[data-datefield]'), '2026-08-18')
    act(() => { type(host.querySelector('input[type=time]'), '06:15') })
    act(() => { button(host, 'Save').click() })

    expect(history().map(w => w.id)).toEqual(['late', 'early'])
    const moved = history()[0]
    expect(moved.d).toBe('2026-08-18')
    expect(startTimeOf(moved)).toBe('06:15')
    expect(moved.end - moved.start).toBe(47 * 60000)
    expect(moved.entries).toEqual([entry('bench', 90)])
    expect(useUI.getState().toast).toHaveBeenCalledWith('Workout moved')
  })

  it('rebuilds the PR badges the new order implies', () => {
    // 90 kg was logged second, so 80 kg held the badge too. Moved first, the 80 kg session
    // is no longer a record and the 90 kg one is.
    const host = render(() => workoutDateSheet(history()[1]))
    pickDate(host.querySelector('[data-datefield]'), '2026-08-18')
    act(() => { button(host, 'Save').click() })
    expect(history().map(w => [w.id, w.prs])).toEqual([['late', ['bench']], ['early', []]])
  })

  it('does not offer a day in the future and leaves history alone', () => {
    const before = history()
    const host = render(() => workoutDateSheet(before[1]))
    // The picker greys out every day after today, so the future cannot even be picked (#809).
    expect(pickDate(host.querySelector('[data-datefield]'), '2099-01-01')).toBe(false)
    expect(host.querySelector('[data-datefield]').value).toBe('2026-08-25')
    act(() => { button(host, 'Save').click() })
    expect(history()).toEqual(before)
  })

  // At 01:42, today at 23:30 passed the date check and filed the session 22 hours ahead.
  it('refuses a time today that has not happened yet, counting the length it keeps', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 7, 26, 1, 42))
    try {
      const before = history()
      const host = render(() => workoutDateSheet(before[1]))   // 47 minutes long
      pickDate(host.querySelector('[data-datefield]'), '2026-08-26')
      for (const time of ['23:30', '01:00']) {
        act(() => { type(host.querySelector('input[type=time]'), time) })
        act(() => { button(host, 'Save').click() })
        expect(history(), time).toEqual(before)
        expect(useUI.getState().toast).toHaveBeenLastCalledWith('That’s still in the future. Try an earlier start.')
      }
      act(() => { type(host.querySelector('input[type=time]'), '00:50') })
      act(() => { button(host, 'Save').click() })
      expect(history().find(w => w.id === 'late').d).toBe('2026-08-26')
    } finally { vi.useRealTimers() }
  })

  it('saving without changing anything closes and touches nothing', () => {
    const before = history()
    const host = render(() => workoutDateSheet(before[1]))
    act(() => { button(host, 'Save').click() })
    expect(history()).toEqual(before)
    expect(useUI.getState().toast).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('leaves a second workout on the same day in start-time order', () => {
    const host = render(() => workoutDateSheet(history()[1]))
    pickDate(host.querySelector('[data-datefield]'), '2026-08-20')
    act(() => { type(host.querySelector('input[type=time]'), '21:00') })
    act(() => { button(host, 'Save').click() })
    expect(history().map(w => w.id)).toEqual(['early', 'late'])
    expect(history()).toHaveLength(2)
  })

  // The note field only writes on blur, and moving a legacy record re-keys it — so a note
  // typed and left focused has to be flushed before the move, not after it.
  it('keeps a note typed but never blurred', () => {
    const host = render(() => workoutDetailSheet(history()[1]))
    act(() => { type(host.querySelector('textarea'), 'felt strong') })
    const edit = render(() => workoutOption(host, 'Change date & time').click())
    pickDate(edit.querySelector('[data-datefield]'), '2026-08-18')
    act(() => { button(edit, 'Save').click() })
    unmountAll()
    expect(history().find(w => w.id === 'late').note).toBe('felt strong')
  })

  it('a record written before ids keeps one identity for sync', () => {
    const legacy = { d: '2026-08-25', start: 1767636000000, end: 1767639600000, name: 'Old', vol: 0, entries: [], prs: [] }
    setHistory([legacy])
    const host = render(() => workoutDateSheet(legacy))
    pickDate(host.querySelector('[data-datefield]'), '2026-08-18')
    act(() => { button(host, 'Save').click() })
    expect(history()).toHaveLength(1)
    expect(history()[0].id).toBe('2026-08-25|1767636000000')
    expect(history()[0].d).toBe('2026-08-18')
  })

  // The sheet keeps the copy it opened with. A sync that brings in the same record with its old
  // key frozen as its id (moved or edited on the other device) must not make its note and date
  // rows quietly write nowhere.
  it('keeps writing to a record from before ids after a sync froze its key as its id', () => {
    const legacy = { d: '2026-08-25', start: 1767636000000, end: 1767639600000, name: 'Old', vol: 0, entries: [], prs: [] }
    setHistory([legacy])
    const host = render(() => workoutDetailSheet(legacy))
    setHistory([{ ...legacy, id: '2026-08-25|1767636000000', d: '2026-08-24', _ts: 5 }])
    act(() => { type(host.querySelector('textarea'), 'felt strong') })
    act(() => { host.querySelector('textarea').dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(history()).toHaveLength(1)
    expect(history()[0].note).toBe('felt strong')
  })

  it('deletes only the workout it shows, also among records written before ids', () => {
    const a = { d: '2026-08-20', start: 1767200000000, end: 1767203600000, name: 'A', vol: 0, entries: [], prs: [] }
    const b = { d: '2026-08-25', start: 1767636000000, end: 1767639600000, name: 'B', vol: 0, entries: [], prs: [] }
    setHistory([a, b, history()[1]])
    const host = render(() => workoutDetailSheet(b))
    const confirm = render(() => workoutOption(host, 'Delete workout').click())
    act(() => { button(confirm, 'Delete').click() })
    expect(history().map(w => w.name)).toEqual(['A', 'late'])
  })

  it('does nothing when the workout was deleted from another sheet meanwhile', () => {
    const host = render(() => workoutDateSheet(history()[1]))
    setHistory([history()[0]])
    pickDate(host.querySelector('[data-datefield]'), '2026-08-18')
    act(() => { button(host, 'Save').click() })
    expect(history().map(w => w.id)).toEqual(['early'])
    expect(useUI.getState().toast).not.toHaveBeenCalledWith('Workout moved')
  })
})

// People forget to end a workout (Discord): a 47-minute session saved as five hours. The detail
// sheet corrects the length; the start, the day, the sets and the badges stay.
describe('changing the duration of a saved workout', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [], toasts: [], toast: vi.fn() })
    document.body.innerHTML = ''
    setHistory([
      workout('early', '2026-08-20', '18:00', 60, [entry('bench', 80)], ['bench']),
      workout('forgot', '2026-08-25', '07:30', 300, [entry('bench', 90)], ['bench']),
    ])
  })
  afterEach(unmountAll)

  it('is offered from the workout detail sheet and opens at the length it has', () => {
    const host = render(() => workoutDetailSheet(history()[1]))
    const controls = [...host.querySelectorAll('.session-metric-row button')]
    expect(controls.map(control => control.getAttribute('aria-label'))).toEqual([
      'Edit duration (minutes)', 'Rate session effort',
    ])
    const edit = render(() => controls[0].click())
    expect(edit.querySelector('h3').textContent).toBe('Change duration')
    expect(edit.querySelector('[role=spinbutton]').getAttribute('aria-valuetext')).toBe('5h')
  })

  it('corrects the session duration and leaves everything else as it was', () => {
    const before = history()[1]
    const host = render(() => workoutDurationSheet(before))
    pickWorkoutMinutes(host, 45)
    act(() => { button(host, 'Save').click() })

    const after = history()[1]
    expect(after.reportedDurationMin).toBe(45)
    expect(after.end).toBe(before.end)
    expect(after.start).toBe(before.start)
    expect(after.d).toBe(before.d)
    expect(after.entries).toEqual(before.entries)
    expect(after.prs).toEqual(['bench'])
    expect(after._ts).toBeGreaterThan(0)   // stamped: the sync keeps it over an older copy
    expect(history().map(w => w.id)).toEqual(['early', 'forgot'])
    expect(useUI.getState().toast).toHaveBeenCalledWith('Duration changed')
  })

  it('uses five-minute increments through 300 and requires a selection', () => {
    const before = history()[1]
    const host = render(() => workoutDurationSheet(before))
    const labels = [...host.querySelectorAll('.dw-it')].map(row => row.textContent)
    expect(labels).toHaveLength(61)
    expect(labels.slice(11, 14)).toEqual(['55 min', '1h', '1h 5min'])
    expect(labels.at(-1)).toBe('5h')
    pickWorkoutMinutes(host, '—')
    act(() => { button(host, 'Save').click() })
    expect(history()[1]).toEqual(before)
    expect(useUI.getState().toast).toHaveBeenLastCalledWith('Choose duration')
    pickWorkoutMinutes(host, 120)
    act(() => { button(host, 'Save').click() })
    expect(history()[1].reportedDurationMin).toBe(120)
  })

  it('saving the same length closes and touches nothing', () => {
    const before = history()
    const host = render(() => workoutDurationSheet(before[1]))
    act(() => { button(host, 'Save').click() })
    expect(history()).toEqual(before)
    expect(useUI.getState().toast).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('keeps a note typed in the detail sheet but never blurred', () => {
    const host = render(() => workoutDetailSheet(history()[1]))
    act(() => { type(host.querySelector('textarea'), 'forgot to stop') })
    const edit = render(() => workoutOption(host, 'Change duration').click())
    pickWorkoutMinutes(edit, 60)
    act(() => { button(edit, 'Save').click() })
    unmountAll()
    const saved = history().find(w => w.id === 'forgot')
    expect(saved.note).toBe('forgot to stop')
    expect(saved.reportedDurationMin).toBe(60)
  })
})
