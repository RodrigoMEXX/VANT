// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CoachNumber, useCoachReveal, CoachMotionScope } from './CoachMotion.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, raf, frames
beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  frames = new Map()
  let next = 0
  raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { frames.set(++next, cb); return next })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => frames.delete(id))
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: false }))
})
afterEach(() => { act(() => root.unmount()); host.remove(); document.documentElement.classList.remove('reduce-motion'); vi.restoreAllMocks(); vi.useRealTimers() })
const mount = el => act(() => root.render(el))
const step = elapsed => act(() => { const entries = [...frames.values()]; frames.clear(); entries.forEach(cb => cb(elapsed)) })
function Demo({ ready = true, scope = 'a', value = 100 }) {
  const reveal = useCoachReveal(ready, scope)
  return <div data-coach-reveal={reveal}>{ready && <CoachNumber value={value} format={n => n == null ? '–' : String(Math.round(n)) + ' kg'} />}</div>
}
describe('Coach motion', () => {
  it('reveals once per data context; refreshes are immediate, a new scope gets a new reveal', () => {
    mount(<Demo ready={false} />)
    expect(host.firstChild.hasAttribute('data-coach-reveal')).toBe(false)
    mount(<Demo />)
    expect(host.firstChild.dataset.coachReveal).toBe('true')
    act(() => vi.advanceTimersByTime(1450))
    expect(host.firstChild.dataset.coachReveal).toBe('true')
    act(() => vi.advanceTimersByTime(600))
    expect(host.firstChild.hasAttribute('data-coach-reveal')).toBe(false)
    mount(<Demo ready={false} />); mount(<Demo value={200} />)
    expect(host.firstChild.hasAttribute('data-coach-reveal')).toBe(false)
    mount(<Demo scope="b" />)
    expect(host.firstChild.dataset.coachReveal).toBe('true')
  })
  it('does not replay when an already seen projection is concealed and remounted in the same visit', () => {
    mount(<CoachMotionScope><Demo /></CoachMotionScope>)
    expect(host.firstChild.dataset.coachReveal).toBe('true')
    act(() => vi.advanceTimersByTime(2050))
    mount(<CoachMotionScope>{null}</CoachMotionScope>)
    mount(<CoachMotionScope><Demo /></CoachMotionScope>)
    expect(host.firstChild.hasAttribute('data-coach-reveal')).toBe(false)
    mount(<CoachMotionScope key="new-visit"><Demo /></CoachMotionScope>)
    expect(host.firstChild.dataset.coachReveal).toBe('true')
  })
  it('keeps the final accessible text fixed while the visual counter advances, then clears it', () => {
    mount(<Demo />)
    const visual = host.querySelector('[data-coach-count-overlay]')
    expect(host.textContent).toBe('100 kg')
    expect(visual.getAttribute('aria-hidden')).toBe('true')
    expect(visual.dataset.coachCountOverlay).toBe('0 kg')
    step(0); step(900)
    expect(parseInt(visual.dataset.coachCountOverlay)).toBe(50)
    expect(parseInt(visual.dataset.coachCountOverlay)).toBeLessThan(100)
    step(1800)
    expect(host.textContent).toBe('100 kg')
    expect(host.querySelector('[data-coach-counting]')).toBeNull()
    expect(frames.size).toBe(0)
  })
  it('does not render a counter for missing or zero values, nor with app or system reduced motion', () => {
    mount(<Demo value={null} />)
    expect(host.textContent).toBe('–')
    expect(raf).not.toHaveBeenCalled()
    mount(<Demo value={0} />)
    expect(host.textContent).toBe('0 kg')
    expect(raf).not.toHaveBeenCalled()
    document.documentElement.classList.add('reduce-motion')
    mount(<Demo key="less" value={50} />)
    expect(host.textContent).toBe('50 kg')
    expect(raf).not.toHaveBeenCalled()
    document.documentElement.classList.remove('reduce-motion')
    window.matchMedia.mockReturnValue({ matches: true })
    mount(<Demo key="system" value={70} />)
    expect(host.textContent).toBe('70 kg')
    expect(raf).not.toHaveBeenCalled()
  })
  it('cancels the in-flight animation when data changes, it never displays stale values or callbacks', () => {
    mount(<Demo />)
    expect(frames.size).toBeGreaterThan(0)
    mount(<Demo value={123} />)
    expect(host.textContent).toBe('123 kg')
    expect(host.querySelector('[data-coach-counting]')).toBeNull()
    expect(frames.size).toBe(0)
  })
})
