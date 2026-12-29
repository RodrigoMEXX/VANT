import { describe, it, expect } from 'vitest'
import es from '../locales/es.js'

describe('Spanish launch UI', () => {
  const criticalKeys = [
    'Choose the name we use to address you in VANT.',
    'Profile setup progress',
    'Continue without photo',
    'Could not save your profile. Try again.',
    'All set, {0}!',
    'Enter VANT',
    'How much did you sleep last night?',
    'How recovered do you feel?',
    'Your response could not be confirmed. Try again.',
    'Your readiness today is {0}.',
    'Readiness history is temporarily unavailable.',
    'Some sessions are missing duration or effort.',
    'Unavailable for this estimate: {0}',
    'Couldn’t delete the account. Nothing was removed.',
  ]
  it.each(criticalKeys)('translates %s without dropping parameters', (key) => {
    expect(Object.hasOwn(es, key)).toBe(true)
    expect(es[key].trim()).not.toBe('')
    expect(es[key]).not.toBe(key)
    expect(es[key].match(/\{\d+\}/g)?.sort() ?? []).toEqual(key.match(/\{\d+\}/g)?.sort() ?? [])
  })
})
