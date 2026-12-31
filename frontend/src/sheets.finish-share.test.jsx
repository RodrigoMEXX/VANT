// @vitest-environment happy-dom
// The finish summary's Share (v1.4.5): right next to the way out, which stays right under the
// numbers, and it opens the same picture sheet as History's "Share as image".
import { submitWorkoutMetrics } from './test/finish-workout-metrics.jsx'
import React, { act } from 'react'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { finishWorkoutNow, workoutDetailSheet } from './sheets.jsx'

let failWorkoutWrites = false
const setItem = Storage.prototype.setItem
const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
  if (failWorkoutWrites && (key === 'gym_state_v1' || key.startsWith('gym_workout_recovery:'))) {
    throw new DOMException('test quota', 'QuotaExceededError')
  }
  return setItem.call(this, key, value)
})
afterAll(() => storage.mockRestore())

const clone = v => JSON.parse(JSON.stringify(v))
const mounted = []
let host
function renderTopSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
}
const settle = () => act(async () => {})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useUI.setState({ sheets: [], timer: null, work: null })
  const st = clone(DEF)
  st.routines = [{ id: 'r1', name: 'Push A', ex: [{ id: '0025', sets: 1, reps: 5, weight: 60 }] }]
  st.active = { id: 'fin', d: '2026-09-28', start: Date.now() - 20 * 60000, routineIds: ['r1'], routineId: 'r1', name: 'Push A', bw: null, cur: 0,
    entries: [{ id: '0025', rid: 'r1', target: { sets: 1, reps: 5, weight: 60 }, sets: [{ w: 60, r: 5, done: true }] }] }
  useStore.setState({ S: st, user: null })
})
afterEach(() => {
  mounted.splice(0).forEach(r => act(() => r.unmount()))
  document.body.innerHTML = ''
})

describe('finish summary: Share', () => {
  it('shows the dense real Studio only after the workout is saved, without fabricated metrics', async () => {
    act(() => finishWorkoutNow())
    expect(useStore.getState().S.workouts).toHaveLength(0)
    submitWorkoutMetrics({ minutes: '45', rpe: '7', verify: form => {
      expect(form.querySelectorAll('.quick-rir__ticks button')).toHaveLength(11)
      expect(form.querySelector('[role="slider"]').getAttribute("aria-valuetext")).toBe("Not rated yet")
      expect(form.querySelector('.workout-minutes-wheel')).toBeTruthy()
    } })
    expect(useStore.getState().S.workouts).toHaveLength(1)
    expect(useStore.getState().S.workouts[0]).toMatchObject({ reportedDurationMin: 45, sessionRpe: { value: 7 } })
    renderTopSheet()
    await settle()
    const gallery = host.querySelector('.vant-sharing.is-compact')
    expect(gallery).toBeTruthy()
    expect(gallery.querySelectorAll('[data-sticker]').length).toBeGreaterThanOrEqual(10)
    expect(gallery.querySelector('[data-sticker="12"]')).toBeNull()
    expect(gallery.querySelector('[data-sticker="10"]')).toBeNull()
    expect(host.querySelector('.tiles.fin')).toBeNull()
    act(() => host.querySelector('[data-fin-summary]').click())
    expect(host.querySelector('.tiles.fin')).toBeTruthy()
    expect(useStore.getState().S.workouts).toHaveLength(1)
  })

  it('requires an intentional rating, permits zero, and can change selection before save', () => {
    act(()=>finishWorkoutNow())
    submitWorkoutMetrics({ rpe:'0', verify: form=>{
      expect(form.querySelector('.quick-rir__thumb')).toBeNull()
      act(()=>form.requestSubmit())
      expect(form.querySelector('[role="alert"]')).toBeTruthy()
      act(()=>form.querySelector('[data-effort-tick="10"]').click())
      expect(form.querySelector('[role="slider"]').getAttribute('aria-valuenow')).toBe('10')
      act(()=>form.querySelector('[data-effort-tick="5"]').click())
      expect(form.querySelector('[role="slider"]').getAttribute('aria-valuenow')).toBe('5')
    } })
    expect(useStore.getState().S.workouts[0].sessionRpe.value).toBe(0)
  })
  it('preserves the existing session note through the new form', async () => {
    act(() => useStore.getState().update(state => { state.active.note = 'QA note' }))
    act(() => finishWorkoutNow())
    submitWorkoutMetrics({ verify: form => expect(form.querySelector('textarea').value).toBe('QA note') })
    expect(useStore.getState().S.workouts[0].note).toBe('QA note')
  })
  it('sits beside the way out, which still comes right after the numbers', async () => {
    act(() => finishWorkoutNow())
    submitWorkoutMetrics()
    renderTopSheet()
    await settle()
    act(() => host.querySelector('[data-fin-summary]').click())
    const row = host.querySelector('.fin-actions')
    expect(row).toBeTruthy()
    const [done, share] = row.querySelectorAll('button')
    expect(done.textContent).toBe('Nice!')
    expect(share.textContent).toBe('Share')
    // The way out remains above the body map and sharing galleries.
    const tiles = host.querySelector('.tiles.fin')
    expect(tiles.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(host.querySelector('.bodymap, [data-keep-in-routine]')?.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('opens the sticker gallery for the saved workout and preserves classic sharing', async () => {
    act(() => finishWorkoutNow())
    submitWorkoutMetrics()
    renderTopSheet()
    await settle()
    act(() => host.querySelector('[data-fin-summary]').click())
    const before = useUI.getState().sheets.length
    act(() => host.querySelector('[data-fin-share]').click())
    expect(useUI.getState().sheets.length).toBe(before + 1)
    renderTopSheet()
    await settle()
    expect(host.querySelector('h3').textContent).toBe('Share your effort')
    expect([...host.querySelectorAll('[data-sticker]')].map(card => card.dataset.sticker)).toEqual(['01','17','02','03','04','05','06','07','08','09','10','11','12','14','16','18','19','20','22','23','24',
      'V10','V14','V17','V21','V25','V26','V27','V04-R','V03B-R','V15'])
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'Classic sharing').click())
    expect([...host.querySelectorAll('.sharew-tpl button')].map(b => b.textContent)).toEqual(['Classic', 'Photo', 'Lifts', 'Sticker'])
    const labels = [...host.querySelectorAll('.share-opts button')].map(b => b.textContent)
    expect(labels).toEqual(['Story 9:16', 'Portrait 4:5', 'Square 1:1', 'Dark', 'Light', 'Accent'])
  })
})

it('opens the sticker gallery from the action below the workout title in history', async () => {
  act(() => finishWorkoutNow())
  submitWorkoutMetrics({ minutes: '120' })
  const [workout] = useStore.getState().S.workouts
  expect(workout.reportedDurationMin).toBe(120)
  act(() => workoutDetailSheet(workout))
  renderTopSheet()
  const title = host.querySelector('h3')
  const share = title.nextElementSibling
  expect(share.textContent.trim()).toBe('Share on social media')
  act(() => share.click())
  renderTopSheet()
  await settle()
  expect([...host.querySelectorAll('[data-sticker]')].map(card => card.dataset.sticker)).toEqual(['01','17','02','03','04','05','06','07','08','09','10','11','12','14','16','18','19','20','22','23','24',
      'V10','V14','V17','V21','V25','V26','V27','V04-R','V03B-R','V15'])
})


it('keeps the required effort editable on the same record from history', async () => {
  act(() => finishWorkoutNow())
  submitWorkoutMetrics({ rpe: '0' })
  const initial = useStore.getState().S.workouts[0]
  expect(initial.sessionRpe).toMatchObject({ value: 0, source: 'athlete' })
  expect(useStore.getState().S.active).toBeNull()
  const rate = (...keys) => act(() => {
    const slider = host.querySelector('.session-rpe [role=slider]')
    for (const key of [...keys, 'Enter']) slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
  const tap = name => act(() => [...host.querySelectorAll('button')].find(node => node.textContent === name || node.getAttribute('aria-label') === name).click())
  act(() => workoutDetailSheet(initial))
  renderTopSheet()
  await settle()
  tap('Edit session RPE')
  rate('ArrowRight')
  const [updated] = useStore.getState().S.workouts
  expect(updated).toMatchObject({ id: initial.id, start: initial.start, end: initial.end, sessionRpe: { value: 6 } })
  expect(useStore.getState().S.workouts).toHaveLength(1)
})

it('retries the draft after total storage failure and saves it exactly once on explicit finish', async () => {
  const initial = useStore.getState().S.active
  failWorkoutWrites = true
  try {
    act(() => useStore.getState().update(state => { state.active.entries[0].sets[0].w = 42 }, false))
    await vi.waitFor(() => expect(useStore.getState().workoutStorage).toBe('failed'))
    act(() => finishWorkoutNow())
    submitWorkoutMetrics()
    expect(useStore.getState().S.active.id).toBe(initial.id)
    expect(useStore.getState().S.workouts).toEqual([])
  } finally {
    failWorkoutWrites = false
  }

  expect(useStore.getState().retryWorkoutStorage()).toBe(true)
  const read = () => JSON.parse(localStorage.getItem('gym_state_v1'))
  expect(read().active.id).toBe(initial.id)
  expect(read().workouts).toEqual([])

  act(() => finishWorkoutNow())
  submitWorkoutMetrics()
  expect(read().active).toBeNull()
  expect(read().workouts).toHaveLength(1)
  expect(read().workouts[0]).toMatchObject({ id: initial.id, entries: [{ sets: [{ w: 42, r: 5, done: true }] }] })
})

it('keeps explicitly recorded laps through finish and makes their stickers available in the mini Studio',async()=>{
  act(()=>useStore.getState().update(s=>{s.active.laps=[300,315]}))
  act(()=>finishWorkoutNow())
  submitWorkoutMetrics({minutes:'45',rpe:'7'})
  expect(useStore.getState().S.workouts[0].laps).toEqual([300,315])
  renderTopSheet()
  await settle()
  expect(host.querySelector('.vant-sharing.is-compact [data-sticker="13"]')).toBeTruthy()
  expect(host.querySelector('.vant-sharing.is-compact [data-sticker="21"]')).toBeTruthy()
})
