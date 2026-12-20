import { afterEach, expect, it } from 'vitest'
import { _setLangState, t } from './i18n-core.js'
import { printShell } from './print-doc.js'
import es from '../locales/es.js'

afterEach(() => _setLangState('en', {}, null))

it('uses VANT in English and in the existing Spanish recap translations', () => {
  expect(t('Your year in openGym')).toBe('Your year in VANT')
  _setLangState('es', es, null)
  expect(t('Your year in openGym')).toMatch(/tu año en VANT/i)
  expect(t('Your {0} in openGym is ready 🎉', 2026)).toMatch(/VANT/)
})

it('never rewrites user data, compatibility filenames, or external links', () => {
  expect(t('Hello {0}', 'My openGym history')).toBe('Hello My openGym history')
  expect(t('Documents/openGym / opengym-plan.json / https://opengym.ch / opengym://oidc')).toBe(
    'Documents/openGym / opengym-plan.json / https://opengym.ch / opengym://oidc')
})

it('prints VANT by default and leaves supplied legal credit intact', () => {
  const html = printShell({ title: 'Training plan', body: '', credit: 'Based on openGym' })
  expect(html).toContain('Made with VANT')
  expect(html).toContain('trainvant.com')
  expect(html).toContain('Based on openGym')
  expect(html).not.toContain('opengym.ch')
})
