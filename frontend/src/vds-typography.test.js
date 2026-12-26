import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
const source = p => readFileSync(resolve(process.cwd(), p), 'utf8')
const cssPath = 'src/design-system.css'
describe('VDS typography — owner-approved Hind titles only', () => {
  it('loads local optimized Hind Bold faces and a license', () => {
    expect(existsSync(resolve(process.cwd(), cssPath))).toBe(true)
    const css = source(cssPath)
    expect(css).toMatch(/@font-face\s*\{[^}]*font-family:\s*['"]VANT Hind['"][^}]*font-weight:\s*700[^}]*font-display:\s*swap[^}]*\.woff2/s)
    expect(css).not.toMatch(/https?:\/\//)
    for(const file of ['hind-bold-latin.woff2','hind-bold-latin-ext.woff2','Hind-OFL.txt']) expect(existsSync(resolve(process.cwd(),'src/assets/vant/fonts',file))).toBe(true)
  })
  it('applies Hind only to headings and title selectors, not body or number classes', () => {
    const css=source(cssPath)
    expect(css).toMatch(/:is\(h1,h2,h3,\.sheet-title\)\s*\{[^}]*font-family:\s*var\(--vds-title-font\)/s)
    expect(css).not.toMatch(/(?:body|html|\.vs-value|\.timer|input|button)\s*\{[^}]*font-family:\s*var\(--vds-title-font\)/s)
    expect(source('src/main.jsx')).toMatch(/import '\.\/design-system.css'/)
  })
})
