import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (f) => readFileSync(resolve(process.cwd(), 'src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

// The body of the first top-level block whose prelude matches `head`, braces counted.
function block(css, head) {
  const at = css.search(head)
  if (at < 0) return ''
  const open = css.indexOf('{', at)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i)
  }
  return ''
}
const rule = (css, sel) => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^}]*)\\}`))?.[1] || ''
}
const token = (decls, name) => decls.match(new RegExp(`${name}:\\s*([^;}]+)`))?.[1]?.trim()

const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
const rgba = (v) => { const m = v.match(/rgba\(([^)]+)\)/); const p = m[1].split(',').map(Number); return { rgb: p.slice(0, 3), a: p[3] } }
const lum = (rgb) => { const l = rgb.map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] }
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const over = ({ rgb, a }, bg) => rgb.map((c, i) => c * a + bg[i] * (1 - a))

describe('Increase Contrast (#707)', () => {
  const css = read('index.css')
  const hc = block(css, /@media\s*\(prefers-contrast:\s*more\)/)
  const themes = [
    ['dark', rule(css, ':root'), rule(hc, ':root')],
    ['light', rule(css, ':root[data-theme="light"]'), rule(hc, ':root[data-theme="light"]')],
  ]

  it.each(themes)('%s: secondary text reads at 4.5:1 on a card, hairlines get firmer', (_t, base, more) => {
    expect(more).not.toBe('')
    const card = hex(token(base, '--surface'))
    expect(ratio(over(rgba(token(more, '--label-2')), card), card)).toBeGreaterThanOrEqual(4.5)
    // label-3 is the tertiary text (hints, units): at least the large-text bar.
    expect(ratio(over(rgba(token(more, '--label-3')), card), card)).toBeGreaterThanOrEqual(3)
    for (const k of ['--label-2', '--label-3', '--sep', '--sep-op']) {
      expect(rgba(token(more, k)).a, k).toBeGreaterThan(rgba(token(base, k)).a)
    }
  })

  it('every accent keeps a 4.5:1 label on its filled button in both themes', () => {
    const accents = [...css.matchAll(/:root\[data-accent="(\w+)"\]\s*\{\s*--acc:var\(--(\w+)\)[^}]*--on-acc:(#\w+)/g)]
    expect(accents.length).toBeGreaterThanOrEqual(8)
    const darkInk = token(rule(hc, ':root:not([data-theme="light"])'), '--on-acc')
    const lightInks = Object.fromEntries([...css.matchAll(/((?::root\[data-theme="light"\]\[data-accent="\w+"\],?\s*)+)\{\s*--on-acc:(#\w+)/g)]
      .flatMap((m) => [...m[1].matchAll(/data-accent="(\w+)"/g)].map((a) => [a[1], m[2]])))
    for (const [, name, colour, ink] of accents) {
      const dark = hex(token(rule(hc, ':root'), `--${colour}`))
      const light = hex(token(rule(hc, ':root[data-theme="light"]'), `--${colour}`))
      expect(ratio(hex(darkInk || ink), dark), `${name} dark`).toBeGreaterThanOrEqual(4.5)
      expect(ratio(hex(lightInks[name] || ink), light), `${name} light`).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('Reduce Transparency (#708)', () => {
  // Every blurred surface in a sheet has to be listed in that sheet's own
  // prefers-reduced-transparency block, with the blur off. A new frosted bar that forgets it
  // stays see-through for the people who asked for less of exactly that.
  it.each(['index.css', 'coach.css'])('%s: no surface keeps its blur', (file) => {
    const css = read(file)
    const reduce = block(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/)
    const off = [...reduce.matchAll(/([^{}]+)\{[^}]*(?:^|;)\s*backdrop-filter:none/g)]
      .flatMap((m) => m[1].split(',').map((s) => s.trim()))
    const blurred = [...css.matchAll(/([^{}]+)\{[^}]*backdrop-filter:[^;}]*blur\(/g)]
      .flatMap((m) => m[1].split(',').map((s) => s.trim()))
      .filter((s) => !s.startsWith('@'))
    expect(blurred.length).toBeGreaterThan(0)
    for (const sel of blurred) expect(off, sel).toContain(sel)
  })
})

describe('Reduce transparency overrides late-declared surfaces', () => {
  it('keeps accessibility fills and blur off even where normal styles occur later', () => {
    const css = read('index.css')
    const reduce = block(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/)
    const rules = [...reduce.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    const declarationsFor = selector => rules.filter(m => m[1].split(',').map(s => s.trim()).includes(selector)).map(m => m[2]).join(';')
    const late = ['.vant-account-sticky>span', '#timer', '#toast', '.whdr.stick', '.stats-index', '.tr-bulk', '.gl-sticky', '.pp-pill', '.exmedia .gifhint', '.exmedia .giftoggle']
    for (const selector of late) {
      const declarations = declarationsFor(selector)
      expect(declarations, selector).toMatch(/(?:^|;)\s*backdrop-filter:\s*none\s*!important/)
      expect(declarations, selector).toMatch(/(?:^|;)\s*background:\s*(?:#[0-9a-f]{6}|var\(--[\w-]+\))\s*!important/)
    }
  })
})

describe('Text that was under 4.5:1 (Liquid Glass pass)', () => {
  const css = read('index.css')
  const dark = rule(css, ':root'), light = rule(css, ':root[data-theme="light"]')
  const mix = (a, b, p) => a.map((c, i) => c * p + b[i] * (1 - p))
  const text = (c, bg) => ratio(over(rgba(c), bg), bg)

  it('dialog small note (--label-dim) reads on the dialog fill', () => {
    expect(text(token(dark, '--label-dim'), hex(token(dark, '--surface-raised')))).toBeGreaterThanOrEqual(4.5)
  })

  it('light "Sign in" ink reads on its 16% tint', () => {
    const pct = +rule(css, ':root[data-theme="light"] .conn-bar.quiet .conn-a').match(/(\d+)%,#000/)[1] / 100
    const ink = mix(hex('#1a7f37'), [0, 0, 0], pct) // lime, the lightest-ink preset
    const pill = mix(hex('#34c759'), hex(token(light, '--bg')), 0.16)
    expect(ratio(ink, pill)).toBeGreaterThanOrEqual(4.5)
  })

  it('a ticked set keeps its text at 4.5:1 once faded', () => {
    const k = +rule(css, '.setrow.done>*:not(.n)').match(/opacity:\s*([\d.]+)/)[1]
    for (const [theme, t] of [['dark', dark], ['light', light]]) {
      const card = hex(token(t, '--surface')), label = hex(token(t, '--label'))
      expect(ratio(mix(label, card, k), card), theme).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('search placeholders read on the grey field', () => {
    expect(text(token(dark, '--label-2'), hex(token(dark, '--surface-2')))).toBeGreaterThanOrEqual(4.5)
    const v = rule(css, ':root[data-theme="light"] .search .input::placeholder,:root[data-theme="light"] .searchf .field::placeholder')
    const field = over({ rgb: [118, 118, 128], a: 0.12 }, hex(token(light, '--bg')))
    expect(text(v.match(/color:\s*(rgba\([^)]+\))/)[1], field)).toBeGreaterThanOrEqual(4.5)
  })
})

// QA 1.4.5, measured in the browser on the light theme: the heatmap's month names and legend were
// 1.7:1 (tertiary label on a white card), a finished challenge's "4 / 4" 3.5:1.
describe('small text that is read, not decoration', () => {
  const css = read('index.css')
  it('the heatmap month names and legend use the secondary label, not the tertiary one', () => {
    expect(rule(css, '.hm-months span')).toContain('color:var(--label-2)')
    expect(rule(css, '.hm-legend')).toContain('color:var(--label-2)')
  })
  it('the light theme\'s "done" green reads at 4.5:1 on a white card', () => {
    const light = [...css.matchAll(/:root\[data-theme="light"\]\s*\{([^}]*)\}/g)].map(m => m[1]).find(b => b.includes('--win-ink'))
    expect(ratio(hex(token(light, '--win-ink')), [255, 255, 255])).toBeGreaterThanOrEqual(4.5)
  })
})

describe('status colours as words use their ink shade (light theme, QA 1.4.5)', () => {
  const src = f => readFileSync(resolve(process.cwd(), 'src', f), 'utf8')
  it('the running clock under the tab bar\'s Start button', () => {
    expect(rule(read('index.css'), '#tabbar button.start.rec span')).toContain('color:var(--orange-ink)')
  })
  it('Home\'s Resume tag and the balance check\'s verdicts', () => {
    expect(src('views/Home.jsx')).toMatch(/className="tag" style=\{\{ color: 'var\(--orange-ink\)'/)
    const sb = src('views/StructuralBalance.jsx')
    for (const ink of ['--green-ink', '--gold-ink', '--red-ink']) expect(sb).toContain(`var(${ink})`)
    expect(sb).not.toMatch(/balanced: 'var\(--green\)'/)
  })
})

describe('VANT coach destructive text', () => {
  it('uses the contrast-corrected semantic red ink for small delete controls', () => {
    const css = read('trainer/trainer.css')
    // The exercised controls render at 12px on neutral programme surfaces.
    expect(css).toMatch(/\.tr-session-delete[^{}]*\{[^{}]*color:\s*var\(--red-ink\)/)
    expect(rule(css, '.tr-program-list .tr-program-remove')).toMatch(/color:\s*var\(--red-ink\)/)
    expect(rule(css, '.tr-selection-toolbar button.danger')).toMatch(/color:\s*var\(--red-ink\)/)
    const tokens = read('index.css')
    const lightRedInk = tokens.match(/--red-ink:(#[0-9a-fA-F]{6})/)?.[1]
    expect(lightRedInk).toBeTruthy()
    expect(ratio(hex(lightRedInk), hex('#f8f8f9'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('VANT effort scale', () => {
  it('uses neutral contrast-aware ink for tick numerals while retaining the semantic gradient', () => {
    const css = read('components/QuickRIR.css')
    expect(rule(css, '.quick-rir__ticks button')).toMatch(/color:\s*var\(--label\)/)
    expect(ratio(hex('#000000'), hex('#ececef'))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(hex('#ffffff'), hex('#2c2c2e'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('VANT session logging form', () => {
  it('keeps instructional placeholder and validation text legible on the form surfaces', () => {
    const css = read('components/WorkoutFinishMetrics.css')
    expect(rule(css, '.finish-note textarea.input::placeholder')).toMatch(/color:\s*var\(--label-2\)/)
    expect(rule(css, '.finish-fields > [role=alert]')).toMatch(/color:\s*var\(--red-ink\)/)
  })
})

describe('VANT coach mobile touch targets', () => {
  it('reserves 44 CSS pixels for week tabs and session actions on mobile without changing desktop density', () => {
    const css = read('trainer/trainer.css')
    const mobile = block(css, /@media\s*\(max-width:\s*700px\)/)
    expect(rule(mobile, '.tr-week-tabs button')).toMatch(/min-height:\s*44px/)
    expect(rule(mobile, '.tr-session-delete')).toMatch(/min-height:\s*44px/)
    expect(rule(mobile, '.tr-session-toggle')).toMatch(/min-height:\s*44px/)
    expect(rule(mobile, '.tr-selection-toolbar button')).toMatch(/min-height:\s*44px/)
    expect(rule(mobile, '.tr-exercise-grid[data-layout="fields"]')).toMatch(/overflow:\s*clip/)
  })
})

describe('VANT trainer programme sheets', () => {
  it('inherits the same semantic palette even when mounted outside trainer workspace', () => {
    const css = read('trainer/trainer.css')
    const sheet = rule(css, '.tr-assign-program, .tr-publish-update')
    for (const [alias, token] of [['text','label'], ['muted','label-2'], ['line','sep'], ['card','surface'], ['acc-text','on-acc']]) {
      expect(sheet).toContain('--' + alias + ': var(--' + token + ')')
    }
    expect(rule(css, '.tr-assignment-error')).toContain('var(--red-ink)')
  })
  it('uses full width search and mobile minimum touch targets', () => {
    const css = read('trainer/trainer.css')
    expect(css).toMatch(/\.tr-assignment-search input[^{}]*\{[^{}]*width:\s*100%/)
    expect(css).toMatch(/\.tr-assign-program \.tr-dialog-actions button[^{}]*\{[^{}]*min-height:\s*44px/)
  })
})

it('keeps programme assignment actions at the bottom of the scrollable modal', () => {
  const css = read('trainer/trainer.css')
  expect(rule(css, '.tr-assign-program .tr-dialog-actions, .tr-publish-update .tr-dialog-actions')).toContain('position: sticky')
  expect(rule(css, '.tr-assign-program .tr-dialog-actions, .tr-publish-update .tr-dialog-actions')).toContain('inset-block-end: 0')
})

it('distinguishes disabled programme actions and uses the app accent for checkboxes', () => {
  const css = read('trainer/trainer.css')
  expect(rule(css, '.tr-assign-program .tr-dialog-actions button:disabled, .tr-publish-update .tr-dialog-actions button:disabled')).toContain('opacity: .45')
  expect(rule(css, '.tr-assignment-members input[type="checkbox"]')).toContain('accent-color: var(--acc)')
})

it('extends the sticky programme footer surface across the sheet bottom padding', () => {
  const css = read('trainer/trainer.css')
  const footer = rule(css, '.tr-assign-program .tr-dialog-actions::after, .tr-publish-update .tr-dialog-actions::after')
  expect(footer).toContain('background: inherit')
  expect(footer).toContain('pointer-events: none')
})
