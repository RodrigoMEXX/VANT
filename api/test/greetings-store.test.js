import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { greetingHistory, assignGreeting } from '../greetings-store.js'

test('daily assignments are isolated and never overwrite the winner', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'greetings-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  assert.deepEqual(assignGreeting(dir, 'one', '2026-12-03', 'GEN-001'), { day: '2026-12-03', id: 'GEN-001' })
  assert.equal(assignGreeting(dir, 'one', '2026-12-03', 'GEN-004').id, 'GEN-001')
  assert.equal(assignGreeting(dir, 'two', '2026-12-03', 'GEN-004').id, 'GEN-004')
  assert.deepEqual(greetingHistory(dir, 'one'), [{ day: '2026-12-03', id: 'GEN-001' }])
})

test('a new catalog does not reuse or erase the old daily assignment', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'greetings-v2-'))
  try {
    assignGreeting(dir, 'one', '2026-12-20', 'GEN-001')
    assert.deepEqual(greetingHistory(dir, 'one', 2), [])
    assert.deepEqual(assignGreeting(dir, 'one', '2026-12-20', 'WEL-001', 2), { day:'2026-12-20', id:'WEL-001' })
    assert.deepEqual(assignGreeting(dir, 'one', '2026-12-20', 'WEL-002', 2), { day:'2026-12-20', id:'WEL-001' })
    assert.deepEqual(greetingHistory(dir, 'one'), [{ day:'2026-12-20', id:'GEN-001' }])
    assert.throws(() => assignGreeting(dir, 'one', '2026-12-21', 'WEL-101', 2))
  } finally { fs.rmSync(dir, { force:true, recursive:true }) }
})
