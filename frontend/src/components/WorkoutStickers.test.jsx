// @vitest-environment happy-dom
import React, { act } from 'react'
import { readFileSync } from 'node:fs'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import { renderWorkoutPng, paintMessagePreview } from '../lib/workout-sharing/render.js'
import WorkoutStickers from './WorkoutStickers.jsx'
import * as apiModule from '../lib/api.js'
import { refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { PILOT_HOST } from '../lib/connect-sync-pilot.js'

vi.mock('../lib/workout-sharing/render.js', () => ({ renderWorkoutPng: vi.fn(), paintMessagePreview: vi.fn(() => ({ width: 240, height: 100 })) }))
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
  expect(Array.from(host.querySelectorAll('[data-sticker]'), node => node.dataset.sticker)).toEqual(['01','17','02','03','04','05','06','07','08','09','10','11','12','14','16','18','19','20','22','23','24','V10','V14','V17','V21','V25','V26','V27','V04-R','V03B-R','V15'])
  expect(host.querySelector('[data-sticker="01"]').getAttribute('aria-label')).toBe('Message')
  expect(host.querySelector('[data-sticker="02"]').getAttribute('aria-label')).toBe('Lock Screen')
  expect(host.querySelector('[data-sticker="04"]').getAttribute('aria-label')).toBe('Live Activity')
  expect(host.querySelector('[data-sticker="11"]').getAttribute('aria-label')).toBe('Highlighted stats')
  expect(host.querySelector('[data-sticker="16"]').getAttribute('aria-label')).toBe('Signature')
  expect(host.querySelector('[data-sticker="17"]').getAttribute('aria-label')).toBe('Instagram DM')
  expect(host.querySelector('[data-sticker="V27"]').getAttribute('aria-label')).toBe('Photo caption')
  expect(host.querySelector('[data-sticker="V28"]')).toBeNull()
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
  const dark = host.querySelector('button[aria-label="Dark text"]')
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

it('uses one copy target per gallery card and reveals alternate exports in Edit', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="01"]')
  await ready(() => card.querySelector('img'))
  expect(byText(card, 'Copy PNG')).toBeUndefined()
  expect(card.querySelectorAll('button[aria-label^="Copy PNG"]')).toHaveLength(1)
  expect(card.querySelector('a[download]')).toBeNull()
  act(() => byText(card, 'Edit').click())
  expect(card.querySelector('a[download]')?.download).toBe('vant-workout.png')
  await act(async () => card.querySelector('.vant-sticker-preview').click())
  expect(write).toHaveBeenCalledTimes(1)
})

it('uses a quiet preview surface rather than a checkerboard in all card families', async () => {
  const css = readFileSync('src/components/WorkoutStickers.css', 'utf8')
  expect(css).not.toMatch(/repeating-conic-gradient/)
  expect(css).toMatch(/\.vant-sharing\s+\.vr-stage\s*\{/)
})

it('introduces the current session with only recorded summary metrics', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  await ready(() => host.querySelector('[data-sticker="01"] img'))
  const summary = host.querySelector('.vant-sharing-session')
  expect(summary?.textContent).toContain('5 km')
  expect(summary?.textContent).toContain('24:00')
  expect(summary?.textContent).not.toContain('bpm')
})

it('offers visual color swatches and a clear way to finish editing without losing selections', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="05"]')
  await ready(() => card.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  const editor = card.querySelector('.vant-sticker-editor')
  const swatches = editor.querySelector('[role="group"][aria-label="Text color"]')
  expect(swatches).toBeTruthy()
  const dark = swatches.querySelector('button[aria-label="Dark text"]')
  act(() => dark.click())
  expect(dark.getAttribute('aria-pressed')).toBe('true')
  act(() => editor.querySelector('button[aria-label="Done"]').click())
  expect(card.querySelector('.vant-sticker-editor')).toBeNull()
  await ready(() => card.querySelector('.vant-sticker-preview.is-light img'))
  act(() => byText(card, 'Edit').click())
  expect(card.querySelector('.vant-sticker-editor button[aria-label="Dark text"]').getAttribute('aria-pressed')).toBe('true')
})

it('applies a chosen typeface and palette to the actual prepared PNG, retaining the choice after closing', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="05"]')
  await ready(() => card.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  const editor = card.querySelector('.vant-sticker-editor')
  const fonts = editor.querySelector('[role="group"][aria-label="Typeface"]')
  expect(fonts).toBeTruthy()
  act(() => fonts.querySelector('[aria-label="Condensed"]').click())
  act(() => editor.querySelector('[aria-label="Citrus"]').click())
  await ready(() => !card.querySelector('.vant-sticker-preview').disabled)
  expect(renderWorkoutPng).toHaveBeenCalledWith('05', expect.anything(), expect.objectContaining({ typeface: 'condensed', color: '#D9F45C' }))
  act(() => editor.querySelector('button[aria-label="Done"]').click())
  act(() => byText(card, 'Edit').click())
  expect(card.querySelector('[aria-label="Condensed"]').getAttribute('aria-pressed')).toBe('true')
  expect(card.querySelector('[aria-label="Citrus"]').getAttribute('aria-pressed')).toBe('true')
})

it('switches through a sticker family without opening Edit or copying stale artwork', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  const variantBlob = blob('variant')
  let finish
  renderWorkoutPng.mockImplementation((id, model, options) => id === '19' && options.design === 'hero'
    ? new Promise(resolve => { finish = resolve }) : Promise.resolve(image(blob(id))))
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="19"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  act(() => card.querySelector('[data-design="hero"]').click())
  expect(preview.disabled).toBe(true)
  expect(preview.querySelector('[data-slide-outgoing]')).toBeTruthy()
  expect(preview.dataset.slideDirection).toBe('forward')
  expect(write).not.toHaveBeenCalled()
  await ready(() => finish)
  await act(async () => finish(image(variantBlob)))
  await ready(() => preview.querySelector('[data-slide-incoming]'))
  expect(card.querySelector('[data-design="hero"]').getAttribute('aria-pressed')).toBe('true')
  expect(preview.disabled).toBe(true)
  await act(async () => preview.querySelector('[data-slide-incoming]').dispatchEvent(new Event('animationend', {bubbles:true})))
  await ready(() => !preview.disabled)
  expect(preview.querySelector('[data-slide-outgoing]')).toBeNull()
  await act(async () => preview.click())
  expect(write.mock.calls[0][0][0].payload['image/png']).toBe(variantBlob)
})

it('cycles a sticker by touch without also copying it', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="19"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => preview.querySelector('img'))
  act(() => {
    preview.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',clientX:160,clientY:50}))
    preview.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',clientX:80,clientY:52}))
    preview.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}))
  })
  expect(card.querySelector('[data-design="hero"]').getAttribute('aria-pressed')).toBe('true')
  expect(write).not.toHaveBeenCalled()
})

it('offers iMessage presets and real custom messages without exposing other typefaces', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="01"]')
  await ready(() => card.querySelector('img'))
  act(() => byText(card, 'Edit').click())
  expect(card.querySelector('[aria-label="Typeface"]')).toBeNull()
  const choices = card.querySelector('[aria-label="Message prompts"]')
  expect(choices.querySelectorAll('button').length).toBeGreaterThanOrEqual(13)
  act(() => choices.querySelector('[data-message-prompt="balance"]').click())
  await ready(() => !card.querySelector('.vant-sticker-preview').disabled)
  expect(renderWorkoutPng).toHaveBeenCalledWith('01', expect.anything(), expect.objectContaining({ messagePrompt: 'balance' }))
  act(() => choices.querySelector('[data-message-prompt="custom"]').click())
  const input = card.querySelector('input[aria-label="Your message"]')
  expect(input.maxLength).toBe(80)
  act(() => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, 'Leg day 😎'); input.dispatchEvent(new Event('input', {bubbles:true})) })
  await ready(() => renderWorkoutPng.mock.calls.some(([id,,o]) => id === '01' && o.messageText === 'Leg day 😎'))
  act(() => card.querySelector('button[aria-label="Done"]').click())
  act(() => byText(card, 'Edit').click())
  expect(card.querySelector('input[aria-label="Your message"]').value).toBe('Leg day 😎')
})


it('respects reduced motion and preserves vertical gestures', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({matches:true})))
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card=host.querySelector('[data-sticker="19"]'), preview=card.querySelector('.vant-sticker-preview')
  await ready(() => !preview.disabled)
  act(() => { preview.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',clientX:160,clientY:50})); preview.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',clientX:140,clientY:150})) })
  expect(card.querySelector('[data-design="original"]').getAttribute('aria-pressed')).toBe('true')
  act(() => card.querySelector('[data-design="hero"]').click())
  expect(preview.querySelector('[data-slide-outgoing]')).toBeNull()
  await ready(() => !preview.disabled)
  expect(card.querySelector('[data-design="hero"]').getAttribute('aria-pressed')).toBe('true')
})

it('edits Instagram DM text independently of iMessage and preserves its existing typefaces', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const dm=host.querySelector('[data-sticker="17"]'), msg=host.querySelector('[data-sticker="01"]')
  await ready(() => dm.querySelector('img'))
  act(() => byText(dm,'Edit').click())
  expect(dm.querySelector('[aria-label="Typeface"]')).toBeTruthy()
  const presets=dm.querySelector('[aria-label="Message prompts"]')
  expect(presets.classList.contains('vant-message-grid')).toBe(true)
  act(() => presets.querySelector('[data-message-prompt="balance"]').click())
  await ready(() => !dm.querySelector('.vant-sticker-preview').disabled)
  expect(renderWorkoutPng).toHaveBeenCalledWith('17',expect.anything(),expect.objectContaining({messagePrompt:'balance'}))
  act(() => presets.querySelector('[data-message-prompt="custom"]').click())
  const input=dm.querySelector('input[aria-label="Your message"]')
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'See you at the gym 🔥'); input.dispatchEvent(new Event('input',{bubbles:true})) })
  await ready(() => renderWorkoutPng.mock.calls.some(([id,,o]) => id==='17' && o.messageText==='See you at the gym 🔥'))
  act(() => dm.querySelector('[aria-label="Done"]').click())
  act(() => byText(msg,'Edit').click())
  expect(msg.querySelector('[data-message-prompt="original"]').getAttribute('aria-pressed')).toBe('true')
  expect(msg.querySelector('input[aria-label="Your message"]')).toBeNull()
  act(() => msg.querySelector('[aria-label="Done"]').click())
  act(() => byText(dm,'Edit').click())
  expect(dm.querySelector('input[aria-label="Your message"]').value).toBe('See you at the gym 🔥')
})

it('puts a separate pencil action on both editable message cards without copying or changing other stickers', async () => {
  const write = vi.fn().mockResolvedValue()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  for (const id of ['01', '17']) {
    const card = host.querySelector('[data-sticker="' + id + '"]')
    await ready(() => !card.querySelector('.vant-sticker-preview').disabled)
    const pencil = card.querySelector('.vant-message-edit')
    expect(pencil).toBeTruthy()
    expect(pencil.querySelector('[data-icon="pencil"]')).toBeTruthy()
    expect(pencil.closest('.vant-sticker-preview')).toBeNull()
    expect(card.querySelectorAll('.vant-sticker-edit')).toHaveLength(1)
    act(() => pencil.click())
    expect(card.querySelector('[aria-label="Message prompts"]')).toBeTruthy()
    expect(pencil.getAttribute('aria-expanded')).toBe('true')
    expect(write).not.toHaveBeenCalled()
    act(() => card.querySelector('[aria-label="Done"]').click())
  }
  expect(host.querySelector('[data-sticker="02"] .vant-message-edit')).toBeNull()
  expect(host.querySelector('[data-sticker="02"] .vant-sticker-edit [data-icon="slider"]')).toBeTruthy()
  await act(async () => host.querySelector('[data-sticker="01"] .vant-sticker-preview').click())
  expect(write).toHaveBeenCalledTimes(1)
})

it('places the selected custom input immediately before Customize and uses a curved tail only for iMessage previews', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  for (const id of ['01','17']) {
    const card = host.querySelector('[data-sticker="' + id + '"]')
    act(() => card.querySelector('.vant-message-edit').click())
    act(() => card.querySelector('[data-message-prompt="custom"]').click())
    const input = card.querySelector('input[aria-label="Your message"]')
    const heading = card.querySelector('.vant-editor-heading')
    expect(input.closest('label').nextElementSibling).toBe(heading)
    const bubbles = [...card.querySelectorAll('.vant-message-bubble')]
    expect(bubbles).toHaveLength(17)
    expect(bubbles.every(b => !!b.querySelector('svg.vant-message-tail path') === (id === '01'))).toBe(true)
    act(() => card.querySelector('[aria-label="Done"]').click())
  }
})

it('confirms copying inside the tapped card only, then restores it without adding a visible status row', async () => {
  let resolve
  const write = vi.fn(() => new Promise(done => { resolve = done }))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  const card = host.querySelector('[data-sticker="17"]')
  const preview = card.querySelector('.vant-sticker-preview')
  await ready(() => !preview.disabled)
  act(() => preview.click())
  expect(preview.querySelector('.vant-copy-confirmation')).toBeNull()
  expect(card.querySelector('[role="status"]').classList.contains('vant-sticker-guidance')).toBe(true)
  await act(async () => resolve())
  expect(preview.querySelector('.vant-copy-confirmation').textContent).toBe('Copied to clipboard')
  expect(preview.querySelector('.vant-copy-confirmation [data-icon="check"]')).toBeTruthy()
  expect(host.querySelectorAll('.vant-copy-confirmation')).toHaveLength(1)
  expect(card.querySelector('[role="status"]').classList.contains('vant-sticker-guidance')).toBe(true)
  await act(async () => new Promise(done => setTimeout(done, 1500)))
  expect(preview.querySelector('.vant-copy-confirmation')).toBeNull()
  expect(preview.querySelector('img')).toBeTruthy()
  expect(card.querySelector('[role="status"]').textContent).toBe('')
})

it('keeps outgoing IG bubbles on the right but starts their wrapped text on the left', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  for (const [id, align] of [['17', 'left'], ['01', 'right']]) {
    const card = host.querySelector('[data-sticker="' + id + '"]')
    act(() => card.querySelector('.vant-message-edit').click())
    const bubbles = [...card.querySelectorAll('.vant-message-bubble')]
    expect(bubbles.length).toBeGreaterThan(0)
    expect(bubbles.every(b => b.style.textAlign === align)).toBe(true)
    act(() => card.querySelector('[aria-label="Done"]').click())
  }
})

it('paints each custom message edit immediately in the large primary preview without exposing stale PNGs', async () => {
  act(() => root.render(<WorkoutStickers session={session} source="sport" />))
  for (const id of ['01','17']) {
    const card = host.querySelector('[data-sticker="' + id + '"]')
    const preview = card.querySelector('.vant-sticker-preview')
    await ready(() => !preview.disabled)
    act(() => card.querySelector('.vant-message-edit').click())
    act(() => card.querySelector('[data-message-prompt="custom"]').click())
    const input = card.querySelector('.vant-message-input input')
    const canvas = preview.querySelector('canvas.vant-message-live')
    expect(canvas).toBeTruthy()
    expect(preview.hasAttribute('data-compact-message')).toBe(true)
    expect(canvas.style.getPropertyValue('--vant-live-width')).toBe('130px')
    expect(canvas.style.getPropertyValue('--vant-live-height')).toBe('54px')
    expect(card.parentElement.classList.contains('vant-sticker-expanded')).toBe(true)
    for (const text of ['M', 'Mensaje de prueba', 'Mensaje de prueba final']) {
      act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text); input.dispatchEvent(new Event('input',{bubbles:true})) })
      expect(preview.querySelector('canvas.vant-message-live')).toBe(canvas)
      expect(paintMessagePreview).toHaveBeenCalledWith(canvas, id, expect.anything(), expect.objectContaining({ messageText:text }))
      expect(preview.disabled).toBe(true)
    }
    await ready(() => !preview.disabled)
    act(() => card.querySelector('[aria-label="Done"]').click())
    expect(preview.querySelector('img')).toBeTruthy()
    expect(preview.querySelector('canvas.vant-message-live')).toBeNull()
    expect(preview.hasAttribute('data-compact-message')).toBe(false)
  }
})
it('excludes the copy confirmation from the narrow generic placeholder style', () => {
  const css = readFileSync('src/components/WorkoutStickers.css', 'utf8')
  expect(css).toContain('span:not(.vant-sticker-guidance):not(.vant-sticker-example-label):not(.vant-copy-confirmation)')
})

it('updates the compact gallery on a matched watch receipt without inventing energy or resetting the chosen style', async () => {
  const initial = useStore.getState()
  const start = Date.parse('2026-12-29T11:00:00Z')
  const workout = { id: 'finished', d: '2026-12-29', start, end: start + 45 * 60000,
    entries: [{ id: '0025', sets: [{ done: true, w: 60, r: 5 }] }], reportedDurationMin: 45 }
  let rows = []
  const read = vi.spyOn(apiModule, 'api').mockImplementation(async path => {
    if (path.startsWith('/api/healthsync/workouts?')) return { workouts: rows }
    throw new Error('unexpected request')
  })
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  try {
    useStore.setState({ S: { unit: 'kg', workouts: [workout] }, user: { id: 'synthetic' }, config: { healthsync: true } })
    await act(async () => root.render(<WorkoutStickers session={workout} compact />))
    expect(host.querySelector('[data-sticker="12"]')).toBeNull()
    const msg = host.querySelector('[data-sticker="01"]')
    act(() => msg.querySelector('.vant-sticker-edit').click())
    expect(msg.querySelector('.vant-sticker-edit').getAttribute('aria-expanded')).toBe('true')
    rows = [{ id: 'watch-match', start, end: workout.end, sport: 'strength', seconds: 2700, kcal: 315, avgHr: 132 }]
    await act(async () => refreshHealthWorkouts())
    await ready(() => host.querySelector('[data-sticker="12"]'))
    expect(host.querySelector('[data-sticker="01"] .vant-sticker-edit').getAttribute('aria-expanded')).toBe('true')
    expect(read).toHaveBeenCalled()
  } finally {
    act(() => root.render(null))
    useStore.setState({ S: initial.S, user: initial.user, config: initial.config })
  }
})

it('updates the visible completion mosaic from automatic Actually polling without touching user edits', async () => {
  const previous = useStore.getState()
  const start = Date.parse('2026-12-29T11:00:00Z')
  const workout = { id: 'finished', d: '2026-12-29', start, end: start + 45 * 60000,
    entries: [{ id: '0025', sets: [{ done: true, w: 60, r: 5 }] }], reportedDurationMin: 42, sessionRpe:{value:7} }
  let rows = []
  vi.spyOn(apiModule, 'api').mockImplementation(async path => {
    if(path === '/api/healthsync?status=1') return { actuallyConnected:true, actuallyVerifiedAt:Date.now() }
    if(path.startsWith('/api/healthsync/workouts?')) return { workouts:rows }
    throw new Error('unexpected request')
  })
  vi.spyOn(document,'hidden','get').mockReturnValue(false)
  vi.useFakeTimers()
  try {
    useStore.setState({ S:{unit:'kg',workouts:[workout]},user:{id:'qa-account'},config:{actually_healthsync:true} })
    await act(async()=>root.render(<WorkoutStickers session={workout} compact/>))
    expect(host.querySelector('[data-studio-watch="pending"]')).toBeTruthy()
    expect(host.querySelector('[data-sticker="12"]')).toBeNull()
    const card=host.querySelector('[data-sticker="01"]')
    act(()=>card.querySelector('.vant-sticker-edit').click())
    const selected=card.querySelector('.vant-sticker-edit')
    expect(selected.getAttribute('aria-expanded')).toBe('true')
    rows=[{id:'matching',start:start+18000,end:workout.end-15000,sport:'strength',seconds:2667,kcal:315,avgHr:132}]
    await act(async()=>vi.advanceTimersByTimeAsync(3000))
    expect(host.querySelector('[data-sticker="12"]')).toBeTruthy()
    expect(host.querySelector('[data-studio-watch="pending"]')).toBeNull()
    expect(host.querySelector('[data-sticker="01"]')).toBe(card)
    expect(selected.getAttribute('aria-expanded')).toBe('true')
    expect(useStore.getState().S.workouts).toEqual([workout])
  } finally {
    act(()=>root.render(null))
    vi.useRealTimers()
    useStore.setState({S:previous.S,user:previous.user,config:previous.config})
  }
})

it.each([false,true])('omits absent lap templates in full/compact gallery and enables them only with recorded data (compact=%s)',async compact=>{
  renderWorkoutPng.mockClear()
  await act(async()=>root.render(<WorkoutStickers session={session} source="sport" compact={compact}/>))
  expect(host.querySelector('[data-sticker="13"]')).toBeNull()
  expect(host.querySelector('[data-sticker="21"]')).toBeNull()
  expect(host.querySelector('[data-sticker="08"]')).toBeTruthy()
  await ready(()=>host.querySelector('[data-sticker="08"] img'))
  expect(renderWorkoutPng.mock.calls.some(([id])=>['13','21'].includes(id))).toBe(false)
  await act(async()=>root.render(<WorkoutStickers session={{...session,laps:[300,305]}} source="sport" compact={compact}/>))
  await ready(()=>host.querySelector('[data-sticker="13"] img'))
  expect(host.querySelector('[data-sticker="21"]')).toBeTruthy()
  const request=renderWorkoutPng.mock.calls.find(([id])=>id==='13')
  expect(request[1].rows.map(row=>row.seconds)).toEqual([300,305])
})

it('retains a valid strength set profile without inventing a lap gallery',async()=>{
  const workout={id:'strength',start:2000,end:4000000,entries:[{id:'0025',sets:[{done:true,w:60,r:5},{done:true,w:65,r:5}]}]}
  await act(async()=>root.render(<WorkoutStickers session={workout} compact/>))
  expect(host.querySelector('[data-sticker="13"]')).toBeNull()
  expect(host.querySelector('[data-sticker="21"]')).toBeTruthy()
  await ready(()=>host.querySelector('[data-sticker="21"] img'))
  const found=renderWorkoutPng.mock.calls.filter(([id])=>id==='21').at(-1)
  expect(found[1].series.map(series=>series.id)).toEqual(['loads'])
})

it('offers an optional Actually rescue after six seconds and imports on return without resetting the gallery', async()=>{
 const previous=useStore.getState()
 const start=Date.parse('2026-12-29T11:00:00Z')
 const workout={id:'rescue-test',d:'2026-12-29',start,end:start+45*60000,entries:[{id:'0025',sets:[{done:true,w:60,r:5}]}],reportedDurationMin:42,sessionRpe:{value:7}}
 let rows=[],hidden=false
 vi.stubGlobal('location',{hostname:PILOT_HOST})
 vi.spyOn(apiModule,'api').mockImplementation(async path=>{
  if(path==='/api/healthsync?status=1')return {actuallyConnected:true}
  if(path.startsWith('/api/healthsync/workouts?'))return {workouts:rows}
  throw new Error('Unexpected request')
 })
 vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden)
 vi.useFakeTimers()
 try{
  useStore.setState({S:{unit:'kg',workouts:[workout]},user:{id:'qa-account'},config:{actually_healthsync:true}})
  await act(async()=>root.render(<WorkoutStickers session={workout} compact/>))
  const card=host.querySelector('[data-sticker="01"]')
  expect(card).toBeTruthy()
  act(()=>card.querySelector('.vant-sticker-edit').click())
  expect(host.querySelector('[data-actually-rescue]')).toBeNull()
  await act(async()=>vi.advanceTimersByTimeAsync(5999))
  expect(host.querySelector('[data-actually-rescue]')).toBeNull()
  await act(async()=>vi.advanceTimersByTimeAsync(1))
  const rescue=host.querySelector('[data-actually-rescue]')
  expect(rescue).toBeTruthy()
  expect(rescue.querySelector('dialog')).toBeNull() // editor is open
  act(()=>card.querySelector('.vant-sticker-edit').click())
  expect(rescue.querySelector('dialog[open]')).toBeTruthy()
  expect(rescue.querySelector('a').href).toBe('https://apps.apple.com/app/actually-free-health-data/id6847408042')
  act(()=>[...rescue.querySelectorAll('button')].find(b=>b.textContent==='Not now').click())
  expect(rescue.querySelector('dialog')).toBeNull()
  await act(async()=>vi.advanceTimersByTimeAsync(3000))
  expect(rescue.querySelector('dialog')).toBeNull()
  act(()=>card.querySelector('.vant-sticker-edit').click())
  hidden=true;await act(async()=>document.dispatchEvent(new Event('visibilitychange')))
  rows=[{id:'matching',start,end:workout.end,sport:'strength',seconds:2700,kcal:315,avgHr:132}]
  hidden=false;await act(async()=>document.dispatchEvent(new Event('visibilitychange')))
  expect(host.querySelector('[data-actually-rescue]')).toBeNull()
  expect(host.querySelector('[data-sticker="12"]')).toBeTruthy()
  expect(host.querySelector('[data-sticker="01"]')).toBe(card)
  expect(card.querySelector('.vant-sticker-edit').getAttribute('aria-expanded')).toBe('true')
  expect(useStore.getState().S.workouts).toEqual([workout])
 }finally{
  act(()=>root.render(null));vi.useRealTimers();useStore.setState({S:previous.S,user:previous.user,config:previous.config})
 }
})

it('lets the athlete deliberately select an ambiguous receipt in the completion mosaic without saving or clearing stickers',async()=>{
 const previous=useStore.getState(),start=Date.parse('2026-12-29T11:00:00Z')
 const workout={id:'manual-qa',d:'2026-12-29',start,end:start+45*60000,reportedDurationMin:42,sessionRpe:{value:7},entries:[{id:'0025',sets:[{done:true,w:60,r:5}]}]}
 const first={id:'a',start:start+12000,end:workout.end-12000,sport:'strength',seconds:2676,kcal:315,avgHr:132}
 const second={...first,id:'b',kcal:480,avgHr:150}
 const read=vi.spyOn(apiModule,'api').mockImplementation(async path=>{
   if(path==='/api/healthsync?status=1')return {actuallyConnected:true}
   if(path.startsWith('/api/healthsync/workouts?'))return {workouts:[first,second]}
   throw Error('unexpected request')
 })
 vi.spyOn(document,'hidden','get').mockReturnValue(false)
 vi.useFakeTimers()
 try {
   useStore.setState({S:{unit:'kg',workouts:[workout]},user:{id:'qa-account'},config:{actually_healthsync:true}})
   await act(async()=>root.render(<WorkoutStickers session={workout} compact/>))
   const choose=host.querySelector('[data-studio-watch="choose"]'), select=choose.querySelector('select'), confirm=choose.querySelector('button')
   expect(select.options.length).toBe(3)
   expect(select.options[1].textContent).toContain('Strength')
   expect(select.options[1].textContent).toContain('44:36')
   expect(confirm.disabled).toBe(true)
   expect(host.querySelector('[data-sticker="12"]')).toBeNull()
   const card=host.querySelector('[data-sticker="01"]')
   act(()=>card.querySelector('.vant-sticker-edit').click())
   await act(async()=>{select.value='b';select.dispatchEvent(new Event('change',{bubbles:true}))})
   expect(host.querySelector('[data-sticker="12"]')).toBeNull()
   expect(confirm.disabled).toBe(false)
   await act(async()=>confirm.click())
   expect(host.querySelector('[data-studio-watch="manual"]')).toBeTruthy()
   expect(host.querySelector('[data-sticker="12"]')).toBeTruthy()
   expect(host.querySelector('[data-sticker="01"]')).toBe(card)
   expect(card.querySelector('.vant-sticker-edit').getAttribute('aria-expanded')).toBe('true')
   expect(read.mock.calls.filter(([path])=>path==='/api/healthsync?status=1')).toHaveLength(1)
   expect(useStore.getState().S.workouts).toEqual([workout])
   act(()=>host.querySelector('[data-studio-watch="manual"] button').click())
   expect(host.querySelector('[data-sticker="12"]')).toBeNull()
 } finally {
   act(()=>root.render(null));vi.useRealTimers();useStore.setState({S:previous.S,user:previous.user,config:previous.config})
 }
})
