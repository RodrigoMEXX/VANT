// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { LANGS } from './i18n-core.js'
import { availableLanguages, effectiveLang, rememberDefaultLang, selectLanguage } from './default-lang.js'

const managed = { managed_access: true, default_lang: 'es-MX' }
beforeEach(() => localStorage.clear())
describe('VANT managed web release languages', () => {
  it('offers only English and Spanish while retaining every locale for native and self-hosted use', () => {
    expect(Object.keys(availableLanguages(managed))).toEqual(['en', 'es'])
    expect(availableLanguages({ managed_access: false })).toEqual(LANGS)
    expect(availableLanguages(managed, { mobile: true })).toEqual(LANGS)
    expect(Object.keys(LANGS).length).toBeGreaterThan(2)
  })
  it('preserves supported explicit choices and falls back without mutating a legacy language or its preferences', () => {
    const old = Object.freeze({ lang: 'ar', langAuto: false, enParens: Object.freeze({ ar: false }) })
    expect(effectiveLang(old, managed, ['en-US'])).toBe('es')
    expect(old.lang).toBe('ar')
    expect(old.langAuto).toBe(false)
    expect(effectiveLang({ lang: 'en', langAuto: false }, managed, ['es'])).toBe('en')
    expect(effectiveLang({ lang: 'es' }, { ...managed, default_lang: 'en' }, ['en'])).toBe('es')
    expect(effectiveLang(old, { managed_access: false }, ['en'])).toBe('ar')
  })
  it('selects the first supported default/browser locale, otherwise English', () => {
    const auto = { lang: 'en', langAuto: true }
    expect(effectiveLang(auto, managed, ['en-US'])).toBe('es')
    expect(effectiveLang(auto, { managed_access: true, default_lang: 'de-CH' }, ['fr', 'es-419'])).toBe('es')
    expect(effectiveLang(auto, { managed_access: true }, ['de-DE'])).toBe('en')
  })
  it('uses the cached managed policy while offline and never writes the fallback', () => {
    localStorage.setItem('vant_managed_access', '1')
    rememberDefaultLang(managed)
    const old = Object.freeze({ lang: 'fr', langAuto: false })
    expect(effectiveLang(old, null, ['en'])).toBe('es')
    expect(Object.keys(availableLanguages(null))).toEqual(['en', 'es'])
    expect(old).toEqual({ lang: 'fr', langAuto: false })
    expect(effectiveLang(old, null, ['en'], { mobile: true })).toBe('fr')
  })
  it('writes only an explicit supported language choice, preserving unrelated state', () => {
    const profile = { lang: 'de', langAuto: true, theme: 'dark' }
    expect(selectLanguage(profile, 'de', managed)).toBe(false)
    expect(profile).toEqual({ lang: 'de', langAuto: true, theme: 'dark' })
    expect(selectLanguage(profile, 'en', managed)).toBe(true)
    expect(profile).toEqual({ lang: 'en', langAuto: false, theme: 'dark' })
    expect(selectLanguage(profile, 'es', managed)).toBe(true)
    expect(profile).toEqual({ lang: 'es', langAuto: false, theme: 'dark' })
  })
})

it('mirrors the managed policy in the pre-paint script, without rewriting the cached profile', () => {
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8')
  const body = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  const boot = (state, managed, def, languages) => {
    const data = { gym_state_v1: JSON.stringify(state), vant_managed_access: managed ? '1' : null, gym_default_lang: def }
    const document = { documentElement: { dataset: {} }, querySelector: () => null }
    const localStorage = { getItem: key => data[key] }
    const navigator = { language: languages[0], languages }
    const window = { addEventListener: () => {} }
    new Function('localStorage', 'navigator', 'document', 'window', 'setTimeout', body)(localStorage, navigator, document, window, () => {})
    expect(data.gym_state_v1).toBe(JSON.stringify(state))
    return [document.documentElement.lang, document.documentElement.dir]
  }
  expect(boot({ lang: 'ar', langAuto: false }, true, 'es-MX', ['en'])).toEqual(['es', 'ltr'])
  expect(boot({ lang: 'fr', langAuto: false }, true, 'de', ['fr', 'es-419'])).toEqual(['es', 'ltr'])
  expect(boot({ lang: 'en', langAuto: false }, true, 'es', ['es'])).toEqual(['en', 'ltr'])
  expect(boot({ lang: 'ar' }, false, 'es', ['es'])).toEqual(['ar', 'rtl'])
})
