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

test('restarts a completed session as a new editable session while preserving the workout', () => {
  const S = makePlan(), before = structuredClone(S.workouts);
  save(S, [{ id: 'monday', date: '2026-12-07', target: '2026-12-10', restart: true, name: 'Fuerza renovada' }]);
  assert.deepEqual(S.workouts, before);
  assert.equal(S.routines.find(r => r.id === 'monday').name, 'monday');
  const restarted = S.routines.find(r => r.name === 'Fuerza renovada');
  assert.ok(restarted);
  assert.deepEqual(assignedDay(S, '2026-12-10').ids, ['thursday', restarted.id]);
  assert.ok(readAssignedPlan(S, coach.id, now).plan.routines.some(r => r.id === restarted.id));
});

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

test('saves a full programme-builder row without touching completed sessions', () => {
  const S = makePlan();
  const before = structuredClone(S.workouts);
  save(S, [{
    id: 'sunday',
    date: '2026-12-13',
    name: 'Trabajo completo',
    allowReadinessAdaptation: true,
    exercises: [{
      id: 'assigned-run-1',
      exerciseId: '0293',
      name: 'Trabajo del domingo',
      kind: 'strength',
      sets: 4,
      reps: 6,
      load: 62.5,
      rir: 2,
      restSec: 90,
      note: 'Tempo controlado',
      tempo: '3-1-1',
      approvedAlternatives: ['0027'],
    }],
  }]);
  assert.deepEqual(S.workouts, before);
  assert.equal(S.routines[2].origin.allowReadinessAdaptation, true);
  assert.deepEqual(S.routines[2].ex[0], {
    id: '0293',
    assignedRowId: 'assigned-run-1',
    mode: 'reps',
    prescriptionKind: 'strength',
    sets: 4,
    reps: 6,
    rir: 2,
    restSec: 90,
    tempo: '3-1-1',
    note: 'Tempo controlado',
    weight: 62.5,
    loadUnit: 'kg',
    approvedAlternatives: ['0027'],
  });
});

test('saves variable circuit prescriptions and creates a personal exercise for the athlete', () => {
  const S = makePlan();
  save(S, [{
    id: 'sunday',
    date: '2026-12-13',
    exercises: [{
      id: 'assigned-custom-1',
      exerciseId: 'custom_coach_1',
      name: 'Remo en anillas',
      personal: true,
      muscle: 'Espalda',
      kind: 'strength',
      group: 'circuit-1',
      groupKind: 'circuit',
      circuitRounds: 2,
      circuitRestSec: 45,
      variableSets: [{ reps: 8, load: 30, rir: 1 }, { reps: 10, load: 25, rir: 2 }],
    }],
  }]);
  assert.equal(S.customEx[0].id, 'custom_coach_1');
  assert.equal(S.customEx[0].n, 'Remo en anillas');
  assert.deepEqual(S.routines[2].ex[0].sgCircuit, { mode: 'circuit', rounds: 2, gap: 0, stationDoses: true });
  assert.equal(S.routines[2].ex[0].prescribedSets.length, 2);
  assert.equal(S.routines[2].ex[0].prescribedSets[1].w, 25);
  assert.equal(S.routines[2].ex[0].prescribedSets[1].targetRir, 2);
});

test('adds and removes assigned sessions without deleting completed work', () => {
  const S = makePlan();
  const history = structuredClone(S.workouts);
  const change = { id: 'draft-1', date: '2026-12-10', add: true, name: 'Sesión extra',
    target: '2026-12-14', exercises: [{ id: '0027', sets: 2, reps: 8 }] };
  const result = save(S, [change, { id: 'thursday', date: '2026-12-10', remove: true }]);
  const added = result.plan.routines.find(r => r.name === change.name);
  assert.equal(added.origin.weekId, 'w2');
  assert.deepEqual(assignedDay(S, '2026-12-14').ids, ['next', added.id]);
  assert.deepEqual(assignedDay(S, '2026-12-10').ids, []);
  assert.throws(() => save(S, [{ id: 'monday', date: '2026-12-07', remove: true }]), { code: 'completed-session' });
  assert.throws(() => save(S, [{ ...change, exercises: [] }]), { code: 'bad-exercises' });
  assert.deepEqual(S.workouts, history);
  save(S, [{ id: added.id, date: '2026-12-14', remove: true }]);
  assert.deepEqual(assignedDay(S, '2026-12-14').ids, ['next']);
});

test('keeps grouped variable doses available for the spreadsheet after saving', () => {
  const S = makePlan();
  save(S, [{ id: 'sunday', date: '2026-12-13', exercises: [{
    id: 'lift', exerciseId: '0027', name: 'Lift', kind: 'strength',
    variableBlocks: [{ sets: 2, reps: 8, load: 20, blockRestSec: 120 }, { sets: 2, reps: 5, load: 25 }],
  }] }]);
  const exercise = readAssignedPlan(S, coach.id, now).plan.routines.find(row => row.id === 'sunday').ex[0];
  assert.equal(exercise.editorDose.variableBlocks[0].blockRestSec, 120);
  assert.deepEqual(exercise.prescribedSets.map(set => set.r), [8, 8, 5, 5]);
});

test('changes the relative order of editable sessions on the same day', () => {
  const S = makePlan();
  save(S, [move]);
  save(S, [{ id: 'thursday', date: '2026-12-10', position: 'first' }]);
  assert.deepEqual(assignedDay(S, '2026-12-10').ids, ['thursday', 'sunday']);
});


test('converts spreadsheet kilograms to the athlete’s native pounds on publish', () => {
  const S = makePlan();
  S.unit = 'lb';
  save(S, [{ id: 'sunday', date: '2026-12-13', exercises: [{
    id: 'lift', exerciseId: '0027', name: 'Lift', kind: 'strength', load: 20, sets: 2, reps: 5,
  }] }]);
  assert.equal(S.routines.find(row => row.id === 'sunday').ex[0].weight, 44.0925);
});

const key = (date, id) => JSON.stringify([date, id]);
const permutation = (S, originalKeys, orderedKeys, weekStart = '2026-12-07') => ({
  token: readAssignedPlan(S, coach.id, now).token, reorder: { weekStart, originalKeys, orderedKeys },
});
test('reorders only eligible occupied slots atomically; locked sessions remain fixed', () => {
  const S = makePlan(), before = structuredClone(S);
  S.routines.push({ ...S.routines[1], id: 'second', name: 'second' });
  S.programmes.p.weeks[0].days[4].push('second');
  const keys = [key('2026-12-10', 'thursday'), key('2026-12-10', 'second'), key('2026-12-13', 'sunday')];
  const payload = permutation(S, keys, [keys[2], keys[0], keys[1]]);
  const initial = structuredClone(S);
  const preview = structuredClone(S);
  editAssignedPlan(preview, coach, payload, now);
  assert.deepEqual(S, initial);
  editAssignedPlan(S, coach, payload, now);
  assert.deepEqual(assignedDay(S, '2026-12-10').ids, ['sunday','thursday']);
  assert.deepEqual(assignedDay(S, '2026-12-13').ids, ['second']);
  assert.deepEqual(assignedDay(S, '2026-12-07').ids, ['monday']);
  assert.deepEqual(assignedDay(S, '2026-12-11').ids, []);
  assert.deepEqual(S.workouts, before.workouts);
  assert.deepEqual(S.routines, initial.routines);
  assert.throws(() => editAssignedPlan(S, coach, payload, now), { code: 'stale-plan' });
});

test('reorder rejects invalid week, malicious keys, completion or live session without modifying state', () => {
  const S = makePlan();
  const keys = [key('2026-12-10','thursday'), key('2026-12-13','sunday')], reversed = [...keys].reverse();
  for (const [payload, active] of [
    [permutation(S, keys, reversed, '2026-12-09')],
    [permutation(S, [key('2026-12-07','monday'), ...keys], [...reversed, key('2026-12-07','monday')])],
    [permutation(S, keys, [keys[0],keys[0]])],
    [{ ...permutation(S, keys, reversed), changes: [{ id:'sunday', date:'2026-12-13' }] }],
    [permutation(S, keys, reversed), true],
  ]) {
    const before = structuredClone(S);
    assert.throws(() => editAssignedPlan(S, coach, payload, now, active));
    assert.deepEqual(S, before);
  }
  const payload = permutation(S, keys, reversed);
  S.workouts.push({ d:'2026-12-10',routineId:'thursday', entries:[] });
  assert.throws(() => editAssignedPlan(S, coach, payload, now));
});

test('accepts a full 40-slot reorder without truncation', () => {
  const S = makePlan();
  S.routines = Array.from({ length: 40 }, (_, n) => ({
    id:'r'+n,name:'r'+n,origin:S.routines[1].origin,ex:S.routines[1].ex,
  }));
  const split = S.routines.map(r=>r.id);
  S.programmes.p.weeks[0].days = { 4: split.slice(0,20), 5: split.slice(20) };
  const keys = split.map((id,n) => key(n<20?'2026-12-10':'2026-12-11',id));
  editAssignedPlan(S, coach, permutation(S, keys, [...keys].reverse()), now);
  assert.deepEqual([...assignedDay(S,'2026-12-10').ids,...assignedDay(S,'2026-12-11').ids], [...split].reverse());
});

test('commits a composed week arrangement with empty-day moves in one transaction, preserving locked cards', () => {
  const S=makePlan();
  for(const id of ['locked','second']) S.routines.push({...S.routines[1],id,name:id});
  S.programmes.p.weeks[0].days[4]=['thursday','locked','second'];
  S.workouts.push({d:'2026-12-10',routineId:'locked',entries:[]});
  const keys=[key('2026-12-10','thursday'),key('2026-12-10','second'),key('2026-12-13','sunday')];
  const days={'2026-12-07':['monday'],'2026-12-08':[],'2026-12-09':[],'2026-12-10':['sunday','locked'],'2026-12-11':['thursday'],'2026-12-12':[],'2026-12-13':['second']};
  const payload=permutation(S,keys,[keys[2],keys[0],keys[1]]);
  payload.reorder.days=days;
  const before=structuredClone(S);
  for(const [bad,live] of [
    [{...payload,token:'stale'}],
    [payload,true],
    [{...payload,reorder:{...payload.reorder,days:{...days,'2026-12-08':['thursday'],'2026-12-11':[]}}}],
    [{...payload,reorder:{...payload.reorder,days:{...days,'2026-12-10':['sunday'],'2026-12-12':['locked']}}}],
    [{...payload,reorder:{...payload.reorder,days:{...days,'2026-12-11':['thursday','second'],'2026-12-13':[]}}}],
    [{...payload,reorder:{...payload.reorder,days:{...days,'2026-12-13':['thursday']}}}],
    [{...payload,reorder:{...payload.reorder,orderedKeys:keys}}],
  ]) {
    assert.throws(()=>editAssignedPlan(S,coach,bad,now,live));
    assert.deepEqual(S,before);
  }
  const preview=structuredClone(S);
  editAssignedPlan(preview,coach,payload,now);
  assert.deepEqual(S,before);
  editAssignedPlan(S,coach,payload,now);
  for(const [date,ids] of Object.entries(days)) assert.deepEqual(assignedDay(S,date).ids,ids);
  assert.deepEqual(S.routines,before.routines);assert.deepEqual(S.workouts,before.workouts);
  assert.throws(()=>editAssignedPlan(S,coach,payload,now),{code:'stale-plan'});
});
