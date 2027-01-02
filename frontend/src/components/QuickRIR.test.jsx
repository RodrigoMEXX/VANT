import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { parseHTML } from 'linkedom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import QuickRIR from './QuickRIR.jsx'

let root, host, dom
const commit = vi.fn()

beforeEach(async () => {
  dom = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>').window
  globalThis.window = dom
  globalThis.document = dom.document
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.navigator })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.getElementById('root')
  root = createRoot(host)
  commit.mockClear()
  await act(async () => { root.render(<QuickRIR value={null} onCommit={commit} />) })
})
afterEach(async () => { await act(async () => { root.unmount() }) })

describe('Quick RIR confirmation', () => {
  it('keeps tick numerals theme-readable instead of using bright fill colours as text', () => {
    const ticks = [...host.querySelectorAll('.quick-rir__ticks button')]
    expect(ticks).toHaveLength(6)
    for (const tick of ticks) expect(tick.style.color || '').toBe('')
    expect(host.querySelector('.quick-rir').style.getPropertyValue('--qr-gradient')).toContain('linear-gradient')
  })

  it('does not save a default, and saves zero only once after an explicit tap', async () => {
    expect(commit).not.toHaveBeenCalled()
    const zero = [...host.querySelectorAll('.quick-rir__ticks button')].find(button => button.textContent === '0')
    await act(async () => { zero.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(commit).toHaveBeenCalledExactlyOnceWith(0)
    await act(async () => { zero.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('previews with arrows and confirms the half-rep on Enter', async () => {
    const slider = host.querySelector('[role="slider"]')
    const key = value => { const e = new dom.Event('keydown', { bubbles: true }); Object.defineProperty(e, 'key', { value }); slider.dispatchEvent(e) }
    await act(async () => { key('ArrowRight'); key('ArrowRight') })
    expect(commit).not.toHaveBeenCalled()
    expect(slider.getAttribute('aria-valuetext')).toContain('0.5')
    await act(async () => { key('Enter') })
    expect(commit).toHaveBeenCalledExactlyOnceWith(0.5)
  })

  it('cancels a pointer gesture without saving', async () => {
    const slider = host.querySelector('[role="slider"]')
    const track = host.querySelector('.quick-rir__track')
    track.getBoundingClientRect = () => ({ left: 0, width: 100 })
    const pointer = (type, clientX) => {
      const e = new dom.Event(type, { bubbles: true })
      Object.assign(e, { pointerId: 1, isPrimary: true, button: 0, clientX })
      slider.dispatchEvent(e)
    }
    await act(async () => { pointer('pointerdown', 100); pointer('pointercancel', 100) })
    expect(commit).not.toHaveBeenCalled()
    expect(slider.getAttribute('aria-valuenow')).toBe('2')
  })

  it('saves once on pointer release even outside the track', async () => {
    const slider = host.querySelector('[role="slider"]')
    host.querySelector('.quick-rir__track').getBoundingClientRect = () => ({ left: 0, width: 100 })
    const pointer = (type, clientX) => {
      const e = new dom.Event(type, { bubbles: true })
      Object.assign(e, { pointerId: 2, isPrimary: true, button: 0, clientX })
      slider.dispatchEvent(e)
    }
    await act(async () => { pointer('pointerdown', 40); pointer('pointermove', 150) })
    expect(commit).not.toHaveBeenCalled()
    await act(async () => { pointer('pointerup', 150); pointer('pointerup', 150) })
    expect(commit).toHaveBeenCalledExactlyOnceWith(0)
  })
})
