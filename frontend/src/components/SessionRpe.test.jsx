// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SessionRpe from './SessionRpe.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, save
const button = label => [...host.querySelectorAll('button')].find(node => node.textContent === label)
const slider = () => host.querySelector('[role=slider]')
const key = value => slider().dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }))

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  save = vi.fn()
  act(() => root.render(<SessionRpe initialOpen onSave={save} />))
})
afterEach(() => { act(() => root.unmount()); host.remove() })

it('starts unrated, skips without saving, and confirms a deliberate zero with the keyboard', () => {
  expect(slider().getAttribute('aria-valuetext')).toBe('Not rated yet')
  expect(host.querySelector('.quick-rir__thumb')).toBeNull()
  act(() => key('Enter'))
  act(() => button('Skip rating').click())
  expect(save).not.toHaveBeenCalled()
  act(() => button('Rate session effort').click())
  act(() => key('Home'))
  expect(slider().getAttribute('aria-valuetext')).toContain('No effort')
  expect(save).not.toHaveBeenCalled()
  act(() => key('Enter'))
  expect(save).toHaveBeenCalledExactlyOnceWith(0)
})

it('previews all three color anchors, restores the empty state on cancel, and commits only one pointer release', () => {
  const track = host.querySelector('.quick-rir__track')
  track.getBoundingClientRect = () => ({ left: 0, width: 100 })
  const pointer = (type, clientX) => {
    const target = slider()
    if (!target) return
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperties(event, {
      pointerId: { value: 1 }, isPrimary: { value: true },
      button: { value: 0 }, clientX: { value: clientX },
    })
    target.dispatchEvent(event)
  }
  act(() => pointer('pointerdown', 0))
  expect(slider().getAttribute('aria-valuenow')).toBe('0')
  act(() => pointer('pointermove', 50))
  expect(slider().getAttribute('aria-valuetext')).toContain('Moderate effort')
  act(() => pointer('pointermove', 100))
  expect(slider().getAttribute('aria-valuetext')).toContain('Maximal effort')
  expect(save).not.toHaveBeenCalled()
  act(() => pointer('pointercancel', 100))
  expect(slider().getAttribute('aria-valuetext')).toBe('Not rated yet')
  act(() => { pointer('pointerdown', 50); pointer('pointerup', 50); pointer('pointerup', 50) })
  expect(save).toHaveBeenCalledExactlyOnceWith(5)
})
