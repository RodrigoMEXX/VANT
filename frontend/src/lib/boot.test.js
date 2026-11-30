// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bootWait, hideBoot } from './boot.js'

beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = '<div id="boot"><svg></svg></div><div id="root" inert></div>' })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('waits for the minimum and leaves immediately when ready late or motion is reduced', () => {
  expect(bootWait(300, false)).toBe(900)
  expect(bootWait(2000, false)).toBe(0)
  expect(bootWait(300, true)).toBe(0)
})

it('removes the overlay once after repeated readiness signals', () => {
  vi.spyOn(performance, 'now').mockReturnValue(400)
  hideBoot()
  hideBoot()
  vi.advanceTimersByTime(799)
  expect(document.getElementById('boot').className).toBe('')
  vi.advanceTimersByTime(1)
  expect(document.getElementById('boot').className).toBe('out')
  vi.advanceTimersByTime(220)
  expect(document.getElementById('boot')).toBeNull()
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
  hideBoot()
})

it('does not wait or animate under reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  hideBoot()
  vi.runAllTimers()
  expect(document.getElementById('boot')).toBeNull()
  vi.unstubAllGlobals()
})
