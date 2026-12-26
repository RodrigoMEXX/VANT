import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
const read = path => readFileSync(resolve(process.cwd(), path), 'utf8')
describe('VDS central visual system', () => {
  it('has six lightweight vector variants, no embedded bitmap or animation', () => {
    let bytes = 0
    for (const theme of ['light','dark']) for (const intensity of ['signature','ambient','focus']) {
      const svg = read('src/assets/vant/backgrounds/' + theme + '-' + intensity + '.svg')
      expect(svg).toContain('viewBox="0 0 390 844"')
      expect(svg).not.toMatch(/<image|<animate|<script/)
      bytes += Buffer.byteLength(svg)
      if (theme === 'dark') for (const hex of svg.match(/#[0-9a-f]{6}\b/gi) || []) {
        expect(hex.slice(1,3)).toBe(hex.slice(3,5))
        expect(hex.slice(3,5)).toBe(hex.slice(5,7))
      }
    }
    expect(bytes).toBeLessThan(18000)
  })
  it('centralizes theme/intensity mappings and keeps full-screen assessment and focused training distinct', () => {
    const css = read('src/design-system.css')
    for (const theme of ['light','dark']) for (const intensity of ['signature','ambient','focus']) expect(css).toContain(theme+'-'+intensity+'.svg')
    expect(css).toMatch(/data-path="\/home"/)
    expect(css).toMatch(/data-path\^="\/workout"/)
    expect(css).toContain('.morning-checkin')
    expect(css).toContain('prefers-reduced-transparency')
  })
})
