import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./trainer.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const declarations = selector => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rules = [...css.matchAll(new RegExp(escaped + '\\s*\\{([^}]+)\\}', 'g'))]
  return Object.assign({}, ...rules.map(rule => Object.fromEntries(rule[1].split(';').map(decl => decl.trim().split(/:\s*/, 2)).filter(([key, value]) => key && value))))
}

describe('Coach intelligence tessellated card layout', () => {
  it('gives team, athlete and performance stacks the same row boundaries', () => {
    const rule = declarations('.trainer-content :is(.coach-visual-team, .trainer-profile-context, .coach-profile-overview, .coach-performance-mosaic)')
    expect(rule['align-items']).toBe('stretch')
    expect(rule['grid-template-columns']).toBe('minmax(0,1fr)')
    expect(rule.gap).toBe('12px')
  })
  it('fills each column with variable-height real tiles rather than stretching only the wrapper', () => {
    const stack = declarations('.trainer-content .coach-mosaic-stack')
    expect(stack['align-content']).toBe('stretch')
    expect(stack['align-items']).toBe('stretch')
    expect(stack['grid-auto-rows']).toBe('auto')
    expect(stack.gap).toBe('12px')
  })
  it('fills the period summary row without forcing each metric card to the same width', () => {
    const groups = declarations('.trainer-content .coach-period-groups')
    expect(groups['align-items']).toBe('stretch')
    expect(css).toContain('grid-template-columns:minmax(0,4fr) minmax(0,3fr) minmax(0,5fr)')
    expect(css).toContain('.trainer-content .coach-period-card[data-period-group="strength"] { grid-column:1/-1; }')
  })
  it('uses stretched plot tracks rather than empty space within taller dashboard cards', () => {
    const series = declarations('.trainer-content .coach-profile-overview [data-mosaic-card] .coach-series')
    expect(series.flex).toBe('1 1 auto')
    expect(declarations('.trainer-content .coach-profile-overview [data-mosaic-card] .coach-series-bars').flex).toBe('1 1 auto')
    expect(declarations('.trainer-content .coach-profile-overview [data-mosaic-card] .coach-series-bars button')['grid-template-rows']).toBe('minmax(74px,1fr) auto')
    expect(declarations('.trainer-content .coach-profile-overview [data-mosaic-card="weight"] .coach-metric-line svg').flex).toBe('1 1 80px')
  })
  it('hides unavailable empty stacks and gives the remaining permitted cards the full width', () => {
    expect(declarations('.trainer-content .coach-mosaic-stack:empty').display).toBe('none')
    expect(css).toContain('.trainer-content .coach-profile-overview:has(> .coach-mosaic-stack:empty) > .coach-mosaic-stack:not(:empty)')
    expect(css).toContain('.trainer-content .coach-performance-mosaic:has(> .coach-mosaic-stack:empty) > .coach-mosaic-stack:not(:empty)')
  })
})
