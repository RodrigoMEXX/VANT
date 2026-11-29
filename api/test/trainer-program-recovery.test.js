import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveTrainerProgramCopies } from '../trainers/program-recovery.js';

test('archives generated copies across versions and never revives their ids from a stale device', () => {
  const original = { id: 'working', name: 'Main', version: 2, published: { version: 2 } };
  const copies = Object.fromEntries(Array.from({ length: 144 }, (_, index) => {
    const id = `working-conflict-${index.toString(36)}`;
    return [id, { id, name: 'Main (conflict)', version: index % 3 }];
  }));
  const empty = { id: 'empty', name: 'Nuevo programa', status: 'draft', version: 0,
    weeks: [{ id: 'w', sessions: [{ id: 's', name: 'Día 1 AM', weekday: 1, slot: 'AM', exercises: [] }] }] };
  const stale = { trainerPrograms: { working: original, empty, ...copies } };
  const next = structuredClone(stale);
  assert.equal(archiveTrainerProgramCopies(stale, next, 100, { keepId: 'working', emptyIds: ['empty'] }), 145);
  assert.deepEqual(next.trainerPrograms, { working: original });
  assert.equal(Object.keys(next._trainerProgramRecovery).length, 145);
  const replay = structuredClone(stale);
  archiveTrainerProgramCopies(next, replay, 101);
  assert.deepEqual(replay.trainerPrograms, { working: original });
  assert.equal(replay.edited['trainerPrograms.empty'], 101);
});

test('preserves assigned copies and unrelated programs with meaningful content', () => {
  const next = { trainerPrograms: {
    p: { id: 'p', version: 1 },
    'p-conflict-1': { id: 'p-conflict-1', name: 'Main (conflict)' },
    other: { id: 'other', name: 'Useful draft', version: 0, weeks: [] },
  }, trainerProgramAssignments: { a: { programId: 'p-conflict-1' } } };
  assert.equal(archiveTrainerProgramCopies(null, next, 100, { keepId: 'p', emptyIds: ['other'] }), 0);
  assert.equal(Object.keys(next.trainerPrograms).length, 3);
});
