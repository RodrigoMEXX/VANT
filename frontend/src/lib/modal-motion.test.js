import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')

it('brings in the modal scrim gradually with the sheet instead of blurring the entire page at once', () => {
  const scrim = rules.match(/(?:^|\n)\.mback\s*\{([^}]+)\}/)?.[1] || ''
  const root = rules.match(/#modal-root\.open\s*\{([^}]+)\}/)?.[1] || ''
  expect(root).toMatch(/animation:\s*modal-scrim-in\s+\.34s/)
  expect(scrim).toMatch(/background:transparent/)
  expect(scrim).not.toMatch(/animation:/)
  expect(root).toMatch(/background-color:rgba\(0,0,0,\.4\)/)
  expect(scrim).not.toMatch(/(?:-webkit-)?backdrop-filter\s*:\s*(?!none)[^;]+/)
  const frames = rules.match(/@keyframes modal-scrim-in\s*\{([\s\S]*?\}\s*\})/)?.[1] || ''
  expect(frames).toMatch(/from\s*\{\s*background-color:rgba\(0,0,0,0\)/)
  expect(frames).toMatch(/to\s*\{\s*background-color:rgba\(0,0,0,\.4\)/)
})

it('keeps the modal input-blocking scrim and reduced-motion behavior', () => {
  const scrim = rules.match(/(?:^|\n)\.mback\s*\{([^}]+)\}/)?.[1] || ''
  expect(scrim).toMatch(/position:absolute;inset:0/)
  expect(scrim).toMatch(/touch-action:none/)
  expect(scrim).not.toMatch(/pointer-events:none/)
  expect(rules).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\*\s*\{animation:none!important;transition:none!important/)
})
