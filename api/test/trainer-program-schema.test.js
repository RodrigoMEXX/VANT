import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTrainerProgram } from '../trainers/program-schema.js';
import { compileTrainerProgram } from '../trainers/program-compile.js';
import { OpError } from '../trainers/ops.js';

const row = (id, name, extra = {}) => ({ id, exerciseId: id === 'custom-row' ? '' : id, name, sets: 3, reps: 8, rir: 2, ...extra });
const fixture = () => ({
  id: 'block-1', name: 'Fuerza  ', version: 3, status: 'published', secret: 'drop me', coverPhoto: 'private.jpg',
  weeks: [
    {
      id: 'week-a', privateNote: 'drop', sessions: [
        { id: 'am', weekday: 1, slot: 'AM', name: 'Día 1 AM', exercises: [
          row('0025', 'Press banca', { group: 'superset-a' }),
          row('0091', 'Remo', { group: 'superset-a' }),
        ] },
        { id: 'pm', weekday: 1, slot: 'PM', name: 'Día 1 PM', exercises: [row('custom-row', 'Remo mío', {
          muscle: 'espalda', equipment: 'cable', video: 'https://media.example/remo.mp4', image: 'private.png', media: { hash: 'no' },
        })] },
        { id: 'mid', weekday: 1, slot: 'custom', slotLabel: 'Mediodía', name: 'Técnica', exercises: [row('jump', 'Salto')] },
      ],
    },
    {
      id: 'week-b', sessions: [
        { id: 'wed', weekday: 3, slot: 'AM', name: 'Día 3', exercises: [row('0025', 'Press ligero', { sets: 2, reps: 12 })] },
      ],
    },
  ],
});

test('cleanTrainerProgram whitelists fields, bounds prescriptions, and keeps only safe video references', () => {
  const clean = cleanTrainerProgram(fixture());
  assert.deepEqual(Object.keys(clean).sort(), ['id', 'name', 'version', 'weeks']);
  assert.equal(clean.name, 'Fuerza');
  assert.equal(clean.weeks[0].privateNote, undefined);
  const custom = clean.weeks[0].sessions[1].exercises[0];
  assert.equal(custom.video, 'https://media.example/remo.mp4');
  assert.equal(custom.image, undefined);
  assert.equal(custom.media, undefined);
  assert.deepEqual(clean.weeks[0].sessions[0].exercises.map(exercise => exercise.group), ['superset-a', 'superset-a']);

  const unsafe = fixture();
  unsafe.weeks[0].sessions[1].exercises[0].video = 'javascript:alert(1)';
  assert.equal(cleanTrainerProgram(unsafe).weeks[0].sessions[1].exercises[0].video, undefined);

  const bounded = fixture();
  Object.assign(bounded.weeks[0].sessions[0].exercises[0], { sets: 99, reps: 5000, rir: 99, restSec: 99999, load: -4 });
  const cleanedRow = cleanTrainerProgram(bounded).weeks[0].sessions[0].exercises[0];
  assert.deepEqual({ sets: cleanedRow.sets, reps: cleanedRow.reps, rir: cleanedRow.rir, restSec: cleanedRow.restSec, load: cleanedRow.load },
    { sets: 20, reps: 999, rir: 10, restSec: 3600, load: 0 });
});

test('cleanTrainerProgram rejects excessive collections and editor-only blank rows', () => {
  const tooLong = fixture();
  tooLong.weeks = Array.from({ length: 17 }, (_, index) => ({ id: `w${index}`, sessions: [] }));
  assert.throws(() => cleanTrainerProgram(tooLong), error => error instanceof OpError && error.code === 'bad-program');

  const blank = fixture();
  blank.weeks[0].sessions[0].exercises.push({ id: 'blank', exerciseId: '', name: '   ', sets: 3 });
  assert.throws(() => cleanTrainerProgram(blank), error => error instanceof OpError && /blank/i.test(error.message));
});

test('compileTrainerProgram creates stable native routines, independent week schedules, and ordered slots', () => {
  const clean = cleanTrainerProgram(fixture());
  const options = { trainer: { id: 'trainer-7', name: 'Roy' }, startDate: '2026-11-09', initialWeek: 2, origin: 'https://gym.example' };
  const first = compileTrainerProgram(clean, options);
  const again = compileTrainerProgram(clean, options);

  assert.deepEqual(first, again);
  assert.equal(first.routines.length, 4);
  assert.deepEqual(first.routines[0].ex.map(exercise => exercise.sg), ['superset-a', 'superset-a']);
  assert.deepEqual(first.programme.weeks[0].days[1], first.routines.slice(0, 3).map(item => item.id));
  assert.deepEqual(first.programme.weeks[1].days[3], [first.routines[3].id]);
  assert.deepEqual(first.routines.slice(0, 3).map(item => item.origin.sessionId), ['am', 'pm', 'mid']);
  assert.deepEqual(first.routines[0].origin, {
    kind: 'trainer-program', trainerId: 'trainer-7', trainerName: 'Roy', programId: 'block-1', version: 3,
    weekId: 'week-a', sessionId: 'am', origin: 'https://gym.example',
  });
  assert.equal(first.run.id, first.programme.id);
  assert.equal(first.run.startedOn, '2026-11-02');
  assert.equal(first.run.initialWeek, 2);
  assert.equal(first.customExercises.length, 1);
  assert.deepEqual(first.customExercises[0], {
    id: first.routines[1].ex[0].id, n: 'Remo mío', custom: true, bp: 'espalda', eq: 'cable', gif: 'https://media.example/remo.mp4',
  });
});
