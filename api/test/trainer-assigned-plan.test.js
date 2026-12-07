import assert from 'node:assert/strict';
import test from 'node:test';
import { assignedDay, protectSupervisedState } from '../trainers/supervised.js';
import { editAssignedPlan, readAssignedPlan } from '../trainers/assigned-plan.js';

const now = Date.parse('2026-12-09T12:00:00Z');
const coach = { id: 'coach', name: 'Coach' };
const makePlan = () => {
  const src = { kind: 'trainer-program', trainerId: coach.id, programId: 'p', version: 1 };
  const routine = (id, weekId) => ({ id, name: id, origin: { ...src, weekId }, ex: [{ id: '0027', sets: 3 }] });
  return {
    programme: { id: 'p', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { p: { id: 'p', src, weeks: [
      { id: 'w1', days: { 1: ['monday'], 4: ['thursday'], 0: ['sunday'] } },
      { id: 'w2', days: { 1: ['next'] } },
    ] } },
    routines: [routine('monday', 'w1'), routine('thursday', 'w1'), routine('sunday', 'w1'), routine('next', 'w2')],
    workouts: [{ d: '2026-12-07', routineIds: ['monday'], entries: [{ id: '0027', sets: [{ r: 9 }] }] }],
  };
};
const move = { id: 'sunday', date: '2026-12-13', target: '2026-12-10', position: 'first', name: 'Nueva sesión',
  exercises: [{ index: 0, id: '0293' }, { id: '0027', sets: 2, reps: 8 }] };
const save = (state, changes, token = readAssignedPlan(state, coach.id, now).token) =>
  editAssignedPlan(state, coach, { token, changes }, now);

test('moves and edits one athlete’s session while preserving both the neighbor and the completed log', () => {
  const S = makePlan(), other = makePlan(), before = structuredClone(S);
  save(S, [move]);
  assert.deepEqual(assignedDay(S, '2026-12-10').ids, ['sunday', 'thursday']);
  assert.deepEqual(assignedDay(S, '2026-12-13').ids, []);
  assert.equal(S.routines[2].name, 'Nueva sesión');
  assert.deepEqual(S.routines[2].ex.map(({ id, sets }) => [id, sets]), [['0293', 3], ['0027', 2]]);
  assert.deepEqual(S.workouts, before.workouts);
  assert.deepEqual(S.programmes, before.programmes);
  assert.deepEqual(other, before);
});

test('rejects stale drafts and protects completed and in-progress sessions', () => {
  const S = makePlan(), { token } = readAssignedPlan(S, coach.id, now);
  assert.throws(() => save(S, [{ id: 'monday', date: '2026-12-07', name: 'Cambio' }]), { code: 'completed-session' });
  S.active = { d: '2026-12-13', routineId: 'sunday' };
  assert.throws(() => save(S, [move]), { code: 'active-session' });
  delete S.active;
  save(S, [move]);
  assert.throws(() => save(S, [move], token), { code: 'stale-plan' });
});

test('a date override can move a session into another week of the same assignment', () => {
  const S = makePlan();
  save(S, [{ ...move, target: '2026-12-14', position: 'last' }]);
  assert.deepEqual(assignedDay(S, '2026-12-14').ids, ['next', 'sunday']);
  assert.deepEqual(assignedDay(S, '2026-12-13').ids, []);
});

test('a workout started offline before a move can still sync with its original prescription', () => {
  const S = makePlan();
  save(S, [move]);
  const workout = { id: 'offline', routineId: 'sunday', d: '2026-12-09', scheduledDate: '2026-12-13',
    start: now - 60000, entries: [{ id: '0027', sets: [{ r: 8 }] }] };
  const next = { ...S, workouts: [...S.workouts, workout, { ...workout, id: 'late', start: now + 1 }] };
  protectSupervisedState(S, next, true, now + 120000);
  assert.deepEqual(next.workouts.map(w => w.id), [undefined, 'offline']);
});
