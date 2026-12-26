import { expect, it } from 'vitest'
import { pageMotion } from './page-motion.js'

it('slides a settings page in from the right and its parent back in from the left', () => {
  expect(pageMotion('/settings', '/settings/workout', 'PUSH')).toBe('push')
  expect(pageMotion('/settings/workout', '/settings', 'POP')).toBe('pop')
})

it('keeps the fade for tabs, fresh loads, siblings and back into a deeper page', () => {
  expect(pageMotion(null, '/settings', 'POP')).toBe('fade')
  expect(pageMotion('/', '/settings', 'PUSH')).toBe('fade')
  expect(pageMotion('/settings/workout', '/settings/data', 'PUSH')).toBe('fade')
  expect(pageMotion('/settings', '/settings/workout', 'POP')).toBe('fade')
  expect(pageMotion('/settings/account', '/settings', 'PUSH')).toBe('fade')
  expect(pageMotion('/settingsx', '/settings', 'POP')).toBe('fade')
})

// Settings → Reminders on Android in the light theme (Discord, 1.4.3): the page that slid in kept
// its slide's background and edge shadow for as long as it stayed open, a shadowed box inset by
// #app's padding and only as tall as its rows. The page itself keeps its class (`vpush`) after
// the slide, so whatever only belongs to the slide lives in the keyframes, which end with it.
it('a page that slid in keeps no background or shadow once the slide is over', async () => {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]*\.page\.v(?:push|pop)[^{}]*)\{([^{}]*)\}/g)]
  expect(rules.length).toBeGreaterThan(0)
  for (const [, selector, body] of rules) {
    expect(body, selector.trim()).not.toMatch(/(^|;)\s*(background|box-shadow)/)
  }
  // Not even while it slides (TestFlight 1.4.4 build 45): the page sits inside #app's side padding,
  // so a background or shadow on it showed as an inset box for the length of the slide.
  for (const name of ['viewpush', 'viewpush-rtl']) {
    const frames = css.match(new RegExp('@keyframes ' + name + '\\{(.*?\\})\\}'))?.[1] || ''
    expect(frames, name).toMatch(/transform/)
    expect(frames, name).not.toMatch(/box-shadow|background/)
  }
})

// A ready route replaces the old page rather than cross-fading over it. Starting the
// replacement at zero alpha exposes the background even though content is already available.
it('keeps ready tab content opaque throughout the entrance motion', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const frames = css.match(/@keyframes viewfade\s*\{([\s\S]*?\}\s*\})/)?.[1] || ''
  expect(frames).toMatch(/transform/)
  expect(frames).not.toMatch(/opacity\s*:/)
})

// The route stack replaces (rather than slides away) the old page. A viewport-wide
// translation on a mounted screen leaves most of the viewport empty. Keep a directional
// cue within the app's horizontal padding, without dimming the new page.
it('keeps ready hierarchical routes visible and opaque from their first frame', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  expect(css).toMatch(/--pad:\s*16px/)
  for (const [name, offset] of [['viewpush', 12], ['viewpop', -12], ['viewpush-rtl', -12], ['viewpop-rtl', 12]]) {
    const frames = css.match(new RegExp('@keyframes ' + name + '\\s*\\{([\\s\\S]*?\\}\\s*\\})'))?.[1] || ''
    expect(frames, name).toContain('translateX(' + offset + 'px)')
    expect(frames, name).not.toMatch(/opacity\s*:/)
  }
})
