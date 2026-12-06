import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protectSupervisedState } from '../trainers/supervised.js';

const state = () => ({
  unit: 'kg', weekStart: 1,
  programme: { id: 'p', startedOn: '2026-12-07', startsOn: '2026-12-07' },
  programmes: { p: { src: { kind: 'trainer-program', trainerId: 'c', programId: 'p' }, weeks: [{ id: 'w', days: { 1: ['r'] } }] } },
  routines: [{ id: 'r', origin: { kind: 'trainer-program', trainerId: 'c', programId: 'p', weekId: 'w' }, ex: [{ id: 'squat' }] }],
  workouts: [],
});
const workout = scheduledDate => ({ id: 'one', d: '2026-12-03', scheduledDate, routineId: 'r', routineIds: ['r'], entries: [{ id: 'squat', sets: [{ done: true }] }] });

test('accepts an assigned future session while recording its actual date', () => {
  const stored = state();
  const incoming = structuredClone(stored);
  incoming.workouts.push(workout('2026-12-07'));
  protectSupervisedState(stored, incoming, true, Date.parse('2026-12-03T12:00:00Z'));
  assert.equal(incoming.workouts.length, 1);
  assert.equal(incoming.workouts[0].d, '2026-12-03');
  assert.equal(incoming.workouts[0].scheduledDate, '2026-12-07');
});

test('rejects an unassigned scheduled date', () => {
  const stored = state();
  const incoming = structuredClone(stored);
  incoming.workouts.push(workout('2026-12-08'));
  protectSupervisedState(stored, incoming, true, Date.parse('2026-12-03T12:00:00Z'));
  assert.deepEqual(incoming.workouts, []);
});

test('retains a late completed session under its original scheduled date', () => {
  const stored = state();
  const incoming = structuredClone(stored);
  incoming.workouts.push({ ...workout('2026-12-07'), d: '2026-12-14' });
  protectSupervisedState(stored, incoming, true, Date.parse('2026-12-14T12:00:00Z'));
  assert.equal(incoming.workouts.length, 1);
  assert.equal(incoming.workouts[0].d, '2026-12-14');
  assert.equal(incoming.workouts[0].scheduledDate, '2026-12-07');
});

test('accepts an earlier published day of the initial week after a midweek assignment', () => {
  const stored = state();
  stored.programme.startedOn = stored.programme.startsOn = '2026-12-09';
  const incoming = structuredClone(stored);
  incoming.workouts.push({ ...workout('2026-12-07'), d: '2026-12-09' });
  protectSupervisedState(stored, incoming, true, Date.parse('2026-12-09T12:00:00Z'));
  assert.equal(incoming.workouts.length, 1);
});
