// @vitest-environment happy-dom
// Issue #521: the workout's "Add exercise" picker showed the Muscle and Equipment chip rows but not
// the Type row the Exercise browser has (strength, calisthenics, stretching...). Same row, same
// fallback: a type the muscle group narrows away is ignored for that view, not forgotten.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { EXDB } from './lib/exercises.js'
import { exerciseNameText } from './lib/format.js'
import { exercisePicker } from './sheets.jsx'

const mounted = []

function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}

const chipByText = (host, text) =>
  [...host.querySelectorAll('.chips .chip')].find(b => b.textContent.trim() === text)
const isOn = el => el.className.split(/\s+/).includes('on')
// Every row's add button carries the exercise's name, so it tells which exercises are listed.
const listed = host => [...host.querySelectorAll('.list .item button[aria-label]')]
  .map(b => b.getAttribute('aria-label'))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: structuredClone(DEF), user: null })
  document.body.innerHTML = ''
})

afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
})

describe('exercise picker type filter', () => {
  it('shows the Type row between the muscle groups and the equipment, like the Library', () => {
    exercisePicker(vi.fn())
    const host = renderTop()
    const strips = [...host.querySelectorAll('.chips')]
    expect(strips).toHaveLength(3)
    expect(strips[1].querySelector('.chip').textContent.trim()).toBe('Any type')
    expect(isOn(chipByText(host, 'Any type'))).toBe(true)
    expect(chipByText(host, 'stretching')).toBeTruthy()
    expect(strips[2].querySelector('.chip').textContent.trim()).toBe('Any equipment')
  })

  it('narrows the list to the picked type', () => {
    exercisePicker(vi.fn())
    const host = renderTop()
    act(() => chipByText(host, 'stretching').click())
    expect(isOn(chipByText(host, 'stretching'))).toBe(true)
    const names = listed(host)
    expect(names.length).toBeGreaterThan(0)
    const catOf = new Map(EXDB.map(e => [`Add “${exerciseNameText(e)}”`, e.cat]))
    expect(names.filter(n => catOf.get(n) !== 'stretching')).toEqual([])
  })

  it('keeps the type across a muscle group that has none of it, and picks it back up', () => {
    exercisePicker(vi.fn())
    const host = renderTop()
    act(() => chipByText(host, 'yoga').click())
    // Lower arms have no yoga: the row drops the choice for this view instead of listing nothing.
    act(() => chipByText(host, 'lower arms').click())
    expect(chipByText(host, 'yoga')).toBeFalsy()
    expect(listed(host).length).toBeGreaterThan(0)
    act(() => chipByText(host, 'back').click())
    expect(isOn(chipByText(host, 'yoga'))).toBe(true)
  })
})

it('keeps the floating confirmation and count across picker modes, and returns only selected exercises', () => {
  const onConfirmSelection = vi.fn()
  exercisePicker(null, { onConfirmSelection })
  const host = renderTop()
  const confirm = () => host.querySelector('button[aria-label="Confirm exercise selection"]')
  const count = () => host.querySelector('.picker-selection-status').textContent
  expect(confirm().disabled).toBe(true)
  expect(count()).toBe('Selected: 0')
  const first = host.querySelector('.list button.item-open')
  const chosenName = first.querySelector('.tt').textContent
  act(() => first.click())
  expect(confirm().disabled).toBe(false)
  expect(count()).toBe('Selected: 1')
  const toggle = text => [...host.querySelectorAll('button')].find(button => button.textContent.trim() === text)
  act(() => toggle('By muscle').click())
  expect(count()).toBe('Selected: 1')
  act(() => confirm().click())
  expect(onConfirmSelection).toHaveBeenCalledTimes(1)
  const [selection] = onConfirmSelection.mock.calls[0]
  expect(selection.map(item => exerciseNameText(item).toLowerCase())).toEqual([chosenName.toLowerCase()])
})

describe('Freestyle picker completion', () => {
  it('floats one Done action in both picker modes and closes without inserting exercises again', () => {
    const onPick = vi.fn()
    exercisePicker(onPick, { finishFreestyle: true })
    const host = renderTop()
    const done = () => host.querySelector('button[data-freestyle-listo]')
    expect(done()).toBeTruthy()
    expect(done().closest('.picker-action-anchor.freestyle-add-action')).toBeTruthy()
    expect(done().textContent.trim()).toBe('Done')
    expect(done().disabled).toBe(false)
    const quick = [...host.querySelectorAll('.list .item button[aria-label]')].slice(0,2)
    expect(quick.length).toBe(2)
    act(() => {quick[0].click(); quick[1].click()})
    expect(onPick).toHaveBeenCalledTimes(2)
    expect(onPick.mock.calls.every(([,quick])=>quick===true)).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(1)
    const toggle = text => [...host.querySelectorAll('button')].find(button => button.textContent.trim() === text)
    act(() => toggle('By muscle').click())
    expect(host.querySelectorAll('button[data-freestyle-listo]')).toHaveLength(1)
    act(() => done().click())
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(onPick).toHaveBeenCalledTimes(2)
  })

  it('does not change routine, swap or multi-select picker actions', () => {
    for (const options of [{}, { finishFreestyle: true, like: '0025' }, { finishFreestyle: true, onConfirmSelection: vi.fn() }]) {
      exercisePicker(vi.fn(), options)
      expect(renderTop().querySelector('button[data-freestyle-listo]')).toBeNull()
    }
  })
})
