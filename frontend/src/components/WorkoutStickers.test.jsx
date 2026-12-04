// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import { renderWorkoutPng } from '../lib/workout-sharing/render.js'
import WorkoutStickers from './WorkoutStickers.jsx'

vi.mock('../lib/workout-sharing/render.js', () => ({ renderWorkoutPng: vi.fn() }))
vi.mock('../lib/share-photo.js', () => ({
  decodePhoto: () => Promise.resolve({ image: {}, width: 800, height: 600 }),
}))
vi.mock('../lib/workout-sharing/example-photo.js', () => ({
  loadExamplePhoto: () => Promise.resolve({ image: {}, width: 600, height: 900 }),
}))

let host, root
const session = { sport: 'run', min: 24, km: 5, kcal: 320, d: '2026-11-30' }
const blob = label => new Blob([label], { type: 'image/png' })
const image = png => ({ blob: png, width: 1080, height: 420 })
const byText = (node, text) => [...node.querySelectorAll('button')].find(b => b.textContent === text)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useStore.setState({ S: { unit: 'kg', workouts: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  vi.stubGlobal('IntersectionObserver', undefined)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('ClipboardItem', class { constructor(payload) { this.payload = payload } })
  renderWorkoutPng.mockImplementation((id, model) => Promise.resolve(image(blob(id + model.selected[0]?.value))))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const ready = async predicate => {
  for (let i = 0; i < 30 && !predicate(); i++) await act(async () => new Promise(resolve => setTimeout(resolve, 16)))
  expect(predicate()).toBeTruthy()
}

it('copies the preview on tap, keeps Edit separate and reports success only when the clipboard resolves', async () => {
  let resolve
  const write = vi.fn(() => new Promise(done => { resolve = done }))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="01"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  expect(write).not.toHaveBeenCalled()
  expect(card.querySelector('select')).toBeTruthy()
  act(() => { preview.click(); preview.click() })
  expect(write).toHaveBeenCalledTimes(1)
  expect(host.textContent).toContain('Copying PNG')
  expect(host.textContent).not.toContain('Sticker copied.')
  await act(async () => resolve())
  expect(host.textContent).toContain('Sticker copied.')
})

it('disables gated templates and preserves the PNG download after a clipboard denial', async () => {
  const write = vi.fn().mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  expect(host.querySelectorAll('[data-sticker]')).toHaveLength(15)
  expect(host.querySelector('[data-sticker="09"]').textContent).toContain('Requires a verified personal best.')
  expect(host.querySelector('[data-sticker="10"]').textContent).toContain('Choose a photo')
  const card = host.querySelector('[data-sticker="01"]')
  await ready(() => card.querySelector('img'))
  await act(async () => card.querySelector('.vant-sticker-preview').click())
  expect(card.textContent).toContain('Could not copy')
  expect(card.querySelector('a[download]').download).toBe('vant-workout.png')
})

it('waits for the current configuration to render instead of copying the old preview', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  const updated = blob('updated')
  let finish
  renderWorkoutPng.mockImplementation((id, model) => {
    if (id === '01' && model.selected[0]?.id === 'duration') return new Promise(resolve => { finish = resolve })
    return Promise.resolve(image(blob(id)))
  })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="01"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  act(() => {
    const select = card.querySelector('select')
    select.value = 'duration'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(preview.disabled).toBe(true)
  act(() => preview.click())
  expect(write).not.toHaveBeenCalled()
  await ready(() => finish)
  await act(async () => finish(image(updated)))
  await act(async () => preview.click())
  expect(write).toHaveBeenCalledWith([expect.objectContaining({ payload: { 'image/png': updated } })])
})

it('changes the prepared sticker when the gallery text switches to dark', async () => {
  renderWorkoutPng.mockImplementation((id, model, options) => Promise.resolve(image(blob(id + options.ink))))
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const preview = host.querySelector('[data-sticker="05"] .vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  const before = preview.querySelector('img').src
  const dark = byText(host, 'Dark text')
  expect(dark.getAttribute('aria-pressed')).toBe('false')
  act(() => dark.click())
  expect(dark.getAttribute('aria-pressed')).toBe('true')
  expect(preview.disabled).toBe(true)
  await ready(() => preview.querySelector('img')?.src && preview.querySelector('img').src !== before)
  expect(renderWorkoutPng).toHaveBeenCalledWith('05', expect.anything(), expect.objectContaining({ ink: 'black' }))
})

it('filters styles and keeps each sticker configuration when navigating categories', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="01"]')
  await ready(() => card.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  act(() => byText(host, 'Performance').click())
  expect(card.closest('[hidden]')).toBeTruthy()
  expect(host.querySelector('[data-sticker="08"]').closest('[hidden]')).toBeFalsy()
  act(() => byText(host, 'All').click())
  expect(card.closest('[hidden]')).toBeFalsy()
  expect(card.querySelector('select')).toBeTruthy()
})

it('shows an example Polaroid while requiring a personal photo for export', async () => {
  const write = vi.fn()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="10"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  expect(card.textContent).toContain('Example photo')
  expect(preview.disabled).toBe(true)
  expect(byText(card, 'Choose photo')).toBeTruthy()
  expect(card.querySelector('a[download]')).toBeNull()
  act(() => preview.click())
  expect(write).not.toHaveBeenCalled()
})

it('replaces the example with the chosen photo before enabling copy', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="10"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  const input = card.querySelector('input[type="file"]')
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['own'], 'own.jpg', { type: 'image/jpeg' })] })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  await ready(() => !preview.disabled)
  expect(card.textContent).not.toContain('Example photo')
  expect(renderWorkoutPng).toHaveBeenCalledWith('10', expect.anything(), expect.objectContaining({
    photo: expect.objectContaining({ width: 800, height: 600 }),
  }))
  await act(async () => preview.click())
  expect(write).toHaveBeenCalledTimes(1)
})
