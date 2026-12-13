import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../trainers/metric-rules.js';

test('mixed input units normalize without interpreting an unknown legacy load', () => {
  const kg = rules.recordedLoadKg;
  assert.equal(typeof kg, 'function');
  assert.ok(Math.abs(kg({ w: 61.235, loadInput: { value: 135, unit: 'lb' } }, 'kg') * 10 - 612.3496995) < 1e-8);
  assert.equal(kg({ w: 60, loadInput: { value: 60, unit: 'kg' } }, 'kg'), 60);
  assert.equal(kg({ w: 0 }, 'lb'), 0);
  assert.equal(kg({ w: '' }, 'kg'), null);
  assert.equal(kg({ w: 135 }, null), null);
});

test('an older client changing a weight cannot leave a conflicting original in charge', () => {
  assert.equal(rules.recordedLoadKg({ w: 64, loadInput: { value: 135, unit: 'lb' } }, 'kg'), 64);
});
