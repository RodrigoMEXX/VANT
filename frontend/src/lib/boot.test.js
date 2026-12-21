// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hideBoot } from './boot.js'

beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = '<div id="boot"><svg></svg></div><div id="root" inert></div>' })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('finishes the entrance, fades the mark, then unlocks the app once', () => {
  const logo = document.querySelector('#boot svg')
  logo.getAnimations = () => [{ animationName: 'vant-boot-in', currentTime: 100 }]
  hideBoot()
  hideBoot()
  vi.advanceTimersByTime(499)
  expect(document.getElementById('boot').classList.contains('out')).toBe(false)
  vi.advanceTimersByTime(1)
  expect(document.getElementById('boot').classList.contains('out')).toBe(true)
  vi.advanceTimersByTime(359)
  expect(document.getElementById('root').hasAttribute('inert')).toBe(true)
  vi.advanceTimersByTime(1)
  expect(document.getElementById('boot')).toBeNull()
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
  hideBoot()
})

it('does not add an entrance delay when the logo already finished', () => {
  document.querySelector('#boot svg').getAnimations = () => [{ animationName: 'vant-boot-in', currentTime: 600 }]
  hideBoot()
  expect(document.getElementById('boot').classList.contains('out')).toBe(true)
  vi.advanceTimersByTime(360)
  expect(document.getElementById('boot')).toBeNull()
})

it('does not wait or animate under reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  hideBoot()
  expect(document.getElementById('boot')).toBeNull()
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  vi.unstubAllGlobals()
})
