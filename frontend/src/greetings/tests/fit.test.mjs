import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitGreetingSize } from '../fit.mjs'

test('does not reduce text that already fits', () => {
  assert.equal(fitGreetingSize(52, size => size <= 52), 52)
})

test('fits below the old 14px floor and picks the largest fitting size to within a quarter pixel', () => {
  const limit = 9.71
  const size = fitGreetingSize(52, size => size <= limit)
  assert.ok(size <= limit && size > limit - .25, String(size))
})
