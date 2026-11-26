import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTrainerProgram } from '../trainers/program-compile.js';
import { compileProgramUpdate } from '../trainers/program-update.js';
import { applyOps } from '../trainers/ops.js';

const session = (id, weekday, name, reps = 8) => ({
  id, weekday, slot: 'AM', name,
  exercises: [{ id: `${id}-row`, exerciseId: '0025', name: 'Press', sets: 3, reps }],
});
const version = number => ({
  id: 'p1', name: `Fuerza v${number}`, version: number,
  weeks: [
    { id: 'w1', sessions: [session('past', 1, number === 1 ? 'Pasado' : 'Pasado editado', number === 1 ? 8 : 20)] },
    { id: 'w2', sessions: [session('same', 2, 'Igual'), ...(number === 1 ? [session('removed', 4, 'Se elimina')] : [])] },
    { id: 'w3', sessions: [session('changed', 3, 'Cambia', number === 1 ? 8 : 10), ...(number === 2 ? [session('new', 5, 'Nuevo')] : [])] },
  ],
});
const options = { trainer: { id: 'trainer', name: 'Roy' }, startDate: '2026-11-02', initialWeek: 1, origin: 'https://gym.example' };

test('compileProgramUpdate replaces only future weeks, removes deleted sessions, and keeps stable routine ids', () => {
  const previous = version(1), next = version(2);
  const before = compileTrainerProgram(previous, options);
  const after = compileTrainerProgram(next, options);
  const update = compileProgramUpdate(previous, next, { ...options, effectiveWeek: 2 });
  const payload = update.update;

  const id = (bundle, sessionId) => bundle.routines.find(routine => routine.origin.sessionId === sessionId).id;
  assert.equal(id(before, 'same'), id(after, 'same'));
  assert.equal(id(before, 'changed'), id(after, 'changed'));
  assert.deepEqual(payload.removeRoutineIds, [id(before, 'removed')]);
  assert.deepEqual(payload.routines.map(routine => routine.origin.sessionId).sort(), ['changed', 'new']);
  assert.deepEqual(payload.unchangedRoutineIds, [id(before, 'same')]);
  assert.equal(payload.programme.weeks[0], undefined);
  assert.deepEqual(payload.programme.weeks.slice(1), after.programme.weeks.slice(1));
});

test('applying a programme update leaves past and unchanged routines byte-identical', () => {
  const previous = version(1), next = version(2);
  const installed = compileTrainerProgram(previous, options);
  const state = { routines: [], customEx: [], programmes: {}, programme: null, week: {}, scheduleMode: 'week', rotation: null, queue: null };
  applyOps(state, [{ op: 'program.install', bundle: installed }], { by: options.trainer, t: 10 });
  const pastId = installed.routines.find(routine => routine.origin.sessionId === 'past').id;
  const sameId = installed.routines.find(routine => routine.origin.sessionId === 'same').id;
  const removedId = installed.routines.find(routine => routine.origin.sessionId === 'removed').id;
  const pastRoutine = JSON.stringify(state.routines.find(routine => routine.id === pastId));
  const sameRoutine = JSON.stringify(state.routines.find(routine => routine.id === sameId));
  const pastWeek = JSON.stringify(state.programmes[installed.programme.id].weeks[0]);

  const update = compileProgramUpdate(previous, next, { ...options, effectiveWeek: 2 });
  applyOps(state, [update], { by: options.trainer, t: 20 });

  assert.equal(JSON.stringify(state.routines.find(routine => routine.id === pastId)), pastRoutine);
  assert.equal(JSON.stringify(state.routines.find(routine => routine.id === sameId)), sameRoutine);
  assert.equal(JSON.stringify(state.programmes[installed.programme.id].weeks[0]), pastWeek);
  assert.equal(state.routines.some(routine => routine.id === removedId), false);
  assert.equal(state.routines.find(routine => routine.origin.sessionId === 'changed').ex[0].reps, 10);
  assert.ok(state.routines.some(routine => routine.origin.sessionId === 'new'));
  assert.equal(state.programmes[installed.programme.id].src.version, 2);
});

test('applying an update rejects a stale source version', () => {
  const previous = version(1), next = version(2);
  const installed = compileTrainerProgram(previous, options);
  const state = { routines: [], customEx: [], programmes: {}, programme: null, week: {}, scheduleMode: 'week', rotation: null, queue: null };
  applyOps(state, [{ op: 'program.install', bundle: installed }], { by: options.trainer, t: 10 });
  const update = compileProgramUpdate(previous, next, { ...options, effectiveWeek: 2 });
  state.programmes[installed.programme.id].src.version = 99;
  assert.throws(() => applyOps(state, [update], { by: options.trainer, t: 20 }), error => error.code === 'stale-version');
});

test('an update refuses to move an already preserved week into the future', () => {
  const old = version(1);
  const next = version(2);
  [next.weeks[0], next.weeks[1]] = [next.weeks[1], next.weeks[0]];
  assert.throws(() => compileProgramUpdate(old, next, { ...options, effectiveWeek: 2 }), error => error.code === 'past-week');
});

test('a completed workout prevents changing or removing its assigned session', () => {
  const previous = version(1), next = version(2);
  const installed = compileTrainerProgram(previous, options);
  const changed = installed.routines.find(routine => routine.origin.sessionId === 'changed');
  const state = { routines: [], customEx: [], week: {}, workouts: [{ d: '2026-11-18', routineIds: [changed.id] }] };
  applyOps(state, [{ op: 'program.install', bundle: installed }], { by: options.trainer, t: 10 });
  const before = JSON.stringify(state);
  const update = compileProgramUpdate(previous, next, { ...options, effectiveWeek: 3 });
  assert.throws(() => applyOps(state, [update], { by: options.trainer, t: 20 }), error => error.code === 'completed-session');
  assert.equal(JSON.stringify(state), before);
});
