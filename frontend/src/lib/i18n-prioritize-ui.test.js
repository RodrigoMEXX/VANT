// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
const fixture = vi.hoisted(() => ({ releaseSpanish: null, releaseGerman: null }))
vi.mock('../locales/es.js', () => ({ default: { Account: 'Cuenta' } }))
vi.mock('../exercise-names/es.js', () => ({ default: { qa: 'Ejercicio' } }))
vi.mock('../instr/es.js', async () => {
  await new Promise(r => { fixture.releaseSpanish = r })
  return { default: { qa: ['Paso en español'] } }
})
vi.mock('../instr/en.js', () => ({ default: { qa: ['English step'] } }))
vi.mock('../exercise-desc/en.js', () => ({ default: { qa: 'Description' } }))
vi.mock('../locales/de.js', async () => {
  await new Promise(r => { fixture.releaseGerman = r })
  return { default: { Account: 'Konto' } }
})
vi.mock('../instr/de.js', () => ({ default: { qa: ['Deutsch'] } }))
vi.mock('../exercise-names/de.js', () => ({ default: { qa: 'Übung' } }))
import { setLang, getLang, t, instrFor, instrTranslated, exerciseNameFor } from './i18n.js'
it('web requests the instruction pack immediately but paints Spanish words and names before slow instructions', async () => {
  const ex = { id: 'qa', n: 'Exercise' }
  const loading = setLang('es', false, false, { prioritizeUi: true })
  try {
    await vi.waitFor(() => expect(fixture.releaseSpanish).toBeTypeOf('function'))
    await vi.waitFor(() => expect(getLang()).toBe('es'))
    expect(t('Account')).toBe('Cuenta')
    expect(exerciseNameFor(ex)).toBe('Ejercicio')
    instrFor(ex)
    await vi.waitFor(() => expect(instrFor(ex)).toEqual(['English step']))
    expect(instrTranslated(ex)).toBe(false)
  } finally { fixture.releaseSpanish?.(); await loading }
  expect(instrFor(ex)).toEqual(['Paso en español'])
  expect(instrTranslated(ex)).toBe(true)
})
it('a late prior selection cannot overwrite a more recent language choice', async () => {
  const stale = setLang('de', false, false, { prioritizeUi: true })
  await vi.waitFor(() => expect(fixture.releaseGerman).toBeTypeOf('function'))
  await setLang('en', false, false, { prioritizeUi: true })
  fixture.releaseGerman()
  await stale
  expect(getLang()).toBe('en')
  expect(t('Account')).toBe('Account')
})
