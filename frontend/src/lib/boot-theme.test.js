// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hideBoot } from './boot.js'

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8')
const inline = source.match(/<script>([\s\S]*?)<\/script>/)[1]
beforeEach(() => {
  vi.useFakeTimers()
  document.documentElement.dataset.booting = '1'
  document.head.innerHTML = '<meta name="theme-color" content="#0c0e12">'
  document.body.innerHTML = '<div id="boot"><svg></svg></div><div id="root" inert></div>'
  vi.spyOn(window, 'addEventListener').mockImplementation(() => {})
})
afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  delete document.documentElement.dataset.booting
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it.each([
  ['light', true, 'light', '#f2f2f7'],
  ['dark', false, 'dark', '#000000'],
  ['system', false, 'light', '#f2f2f7'],
  ['system', true, 'dark', '#000000'],
  [undefined, false, 'dark', '#000000'],
])('sets the saved %s theme and matching chrome before the bundle runs', (theme, osDark, resolved, color) => {
  localStorage.setItem('gym_state_v1', JSON.stringify({ theme }))
  vi.stubGlobal('matchMedia', () => ({matches: osDark}))
  new Function(inline)()
  expect(document.documentElement.dataset.theme).toBe(resolved)
  expect(document.querySelector('meta[name="theme-color"]').content).toBe(color)
})
it('keeps the boot canvas locked until the mark finishes fading', () => {
  document.querySelector('#boot svg').getAnimations = () => [{animationName:'vant-boot-in', currentTime:600}]
  hideBoot()
  vi.advanceTimersByTime(359)
  expect(document.documentElement.dataset.booting).toBe('1')
  vi.advanceTimersByTime(1)
  expect(document.documentElement.hasAttribute('data-booting')).toBe(false)
  expect(document.getElementById('root').hasAttribute('inert')).toBe(false)
})
