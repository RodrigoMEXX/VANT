// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hideBoot } from './boot.js'

beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = '<div id="boot"><svg></svg></div><div id="root" inert></div>' })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('starts fading as soon as the app is ready, even during logo entrance', () => {
  vi.spyOn(performance, 'now').mockReturnValue(100)
  hideBoot()
  hideBoot()
  expect(document.getElementById('boot').classList.contains('out')).toBe(true)
  vi.advanceTimersByTime(419)
  expect(document.getElementById('root').hasAttribute('inert')).toBe(true)
  vi.advanceTimersByTime(1)
  expect(document.getElementById('boot')).toBeNull()
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
  hideBoot()
})

it('does not wait or animate under reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  hideBoot()
  expect(document.getElementById('boot')).toBeNull()
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  vi.unstubAllGlobals()
})
