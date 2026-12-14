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
    weekId: 'week-a', sessionId: 'am', slot: 'AM', origin: 'https://gym.example',
  });
  assert.equal(first.run.id, first.programme.id);
  assert.equal(first.run.startedOn, '2026-11-02');
  assert.equal(first.run.initialWeek, 2);
  assert.equal(first.customExercises.length, 1);
  assert.deepEqual(first.customExercises[0], {
    id: first.routines[1].ex[0].id, n: 'Remo mío', custom: true, bp: 'espalda', eq: 'cable', gif: 'https://media.example/remo.mp4',
  });
});

test('compiles holds, running distances and variable sprint sets into native routine targets', () => {
  const input = fixture();
  input.weeks[0].sessions[0].exercises = [
    row('hold', 'Plancha', { kind: 'isometric', duration: 35, load: 5, rpe: 8, restSec: 40 }),
    row('run', 'Running', { kind: 'running', distance: 2.5, distanceUnit: 'km' }),
    row('sled', 'Sprint con trineo', { kind: 'sprint', variableSets: [
      { reps: 1, distance: 20, intensityPct: 90, load: 20, restSec: 75, secret: true },
      { reps: 1, distance: 30, intensityPct: 90, velocityLossPct: 10, load: 10 },
    ] }),
  ];
  const { routines } = compileTrainerProgram(input, { startDate: '2026-11-23' });
  const [hold, run, sprint] = routines[0].ex;
  assert.equal(hold.mode, 'time');
  assert.equal(hold.sec, 35);
  assert.equal(hold.targetRpe, 8);
  assert.equal(run.mode, 'distance');
  assert.equal(run.m, 2500);
  assert.equal(sprint.sets, 2);
  assert.deepEqual(sprint.prescribedSets, [
    { r: 1, m: 20, w: 20, intensityPct: 90, restSec: 75 },
    { r: 1, m: 30, w: 10, intensityPct: 90, velocityLossPct: 10 },
  ]);
});

test('keeps typed dose fields and display units separate at the trainer boundary', () => {
  const input = fixture();
  input.weeks[0].sessions[0].exercises = [
    row('press', 'Press', { kind: 'strength', load: 10 }),
    row('hold', 'Plancha', { kind: 'isometric', duration: 10, durationUnit: 's' }),
    row('bike', 'Bicicleta', { kind: 'cardio', duration: 120, durationUnit: 's', durationDisplayUnit: 'min' }),
    row('run', 'Running', { kind: 'running', distance: 5, distanceUnit: 'km' }),
  ];
  const clean = cleanTrainerProgram(input).weeks[0].sessions[0].exercises;
  assert.equal(clean[1].reps, undefined);
  assert.equal(clean[2].load, undefined);
  assert.equal(clean[3].load, undefined);
  assert.equal(clean[3].duration, undefined);
  assert.deepEqual(clean.map(exercise => ({
    kind: exercise.kind,
    load: exercise.load,
    loadUnit: exercise.loadUnit,
    duration: exercise.duration,
    durationUnit: exercise.durationUnit,
    durationDisplayUnit: exercise.durationDisplayUnit,
    distance: exercise.distance,
    distanceUnit: exercise.distanceUnit,
    dose: exercise.dose,
  })), [
    { kind: 'strength', load: 10, loadUnit: 'kg', duration: undefined, durationUnit: undefined, durationDisplayUnit: undefined, distance: undefined, distanceUnit: undefined, dose: undefined },
    { kind: 'isometric', load: undefined, loadUnit: undefined, duration: 10, durationUnit: 's', durationDisplayUnit: undefined, distance: undefined, distanceUnit: undefined, dose: undefined },
    { kind: 'cardio', load: undefined, loadUnit: undefined, duration: 120, durationUnit: 's', durationDisplayUnit: 'min', distance: undefined, distanceUnit: undefined, dose: undefined },
    { kind: 'running', load: undefined, loadUnit: undefined, duration: undefined, durationUnit: undefined, durationDisplayUnit: undefined, distance: 5, distanceUnit: 'km', dose: undefined },
  ]);
  const { routines } = compileTrainerProgram(input, { startDate: '2026-11-23' });
  assert.equal(routines[0].ex[1].durationUnit, 's');
  assert.equal(routines[0].ex[2].durationUnit, 's');
  assert.equal(routines[0].ex[2].durationDisplayUnit, 'min');
  assert.equal(routines[0].ex[0].loadUnit, 'kg');
  assert.equal(routines[0].ex[3].distanceUnit, 'km');
});

test('normalizes variable blocks, removes cardio speed, and compiles block rests into native sets', () => {
  const input = fixture();
  input.weeks[0].sessions[0].exercises = [
    row('bike', 'Bicicleta', { kind: 'cardio', duration: 120, durationDisplayUnit: 'min', speed: 30 }),
    row('sled', 'Aceleración con trineo', { kind: 'sprint', variableBlocks: [
      { sets: 2, reps: 1, distance: 80, distanceUnit: 'km', load: 20, restSec: 300, restDisplayUnit: 'min', blockRestSec: 1800, blockRestDisplayUnit: 'min' },
      { sets: 2, reps: 1, distance: 120, distanceUnit: 'm', load: 10, restSec: 900, restDisplayUnit: 'min' },
    ] }),
  ];

  const clean = cleanTrainerProgram(input).weeks[0].sessions[0].exercises;
  assert.equal(clean[0].speed, undefined);
  assert.deepEqual(clean[1].variableBlocks, [
    { sets: 2, reps: 1, distance: 80, distanceUnit: 'm', load: 20, restSec: 300, restDisplayUnit: 'min', blockRestSec: 1800, blockRestDisplayUnit: 'min' },
    { sets: 2, reps: 1, distance: 120, distanceUnit: 'm', load: 10, restSec: 900, restDisplayUnit: 'min' },
  ]);
  assert.deepEqual(clean[1].variableSets, [
    { reps: 1, distance: 80, load: 20, restSec: 300 },
    { reps: 1, distance: 80, load: 20, restSec: 1800 },
    { reps: 1, distance: 120, load: 10, restSec: 900 },
    { reps: 1, distance: 120, load: 10, restSec: 900 },
  ]);
  assert.equal(clean[1].sets, 4);

  const { routines } = compileTrainerProgram(input, { startDate: '2026-11-23' });
  assert.deepEqual(routines[0].ex[1].prescribedSets, [
    { r: 1, m: 80, w: 20, restSec: 300 },
    { r: 1, m: 80, w: 20, restSec: 1800 },
    { r: 1, m: 120, w: 10, restSec: 900 },
    { r: 1, m: 120, w: 10, restSec: 900 },
  ]);
});

test('compiles a named circuit using native group metadata while retaining each station dose', () => {
  const input = fixture();
  const [press, pull] = input.weeks[0].sessions[0].exercises;
  Object.assign(press, { group: 'c1', groupKind: 'circuit', sets: 2, reps: 8, restSec: 25 });
  Object.assign(pull, { group: 'c1', groupKind: 'circuit', sets: 3, reps: 4, restSec: 45 });
  const { routines } = compileTrainerProgram(input, { startDate: '2026-11-23' });
  for (const item of routines[0].ex) {
    assert.equal(item.sg, 'c1');
    assert.equal(item.sgName, 'Circuito 1');
    assert.deepEqual(item.sgCircuit, { mode: 'circuit', rounds: 3, gap: 0, stationDoses: true });
  }
  assert.deepEqual(routines[0].ex.map(item => [item.sets, item.reps, item.restSec]), [[2, 8, 25], [3, 4, 45]]);
});

test('assigns shared rounds, a round-only break, and repetition timing to every circuit station', () => {
  const input = fixture();
  const [strength, running] = input.weeks[0].sessions[0].exercises;
  Object.assign(strength, { kind: 'strength', group: 'c1', groupKind: 'circuit', circuitRounds: 3, circuitRestSec: 60, circuitName: 'Circuito 1 - Carrera', sets: 1, restSec: 25 });
  Object.assign(running, { kind: 'running', group: 'c1', groupKind: 'circuit', sets: 2, reps: 2, distance: 100, load: 50, restSec: 30, trackRepTime: true });
  const [a, b] = compileTrainerProgram(input, { startDate: '2026-11-23' }).routines[0].ex;
  assert.equal(a.prescriptionKind, 'strength');
  assert.equal(a.sgName, 'Circuito 1 - Carrera');
  assert.deepEqual([a.sets, b.sets], [3, 3]);
  assert.deepEqual(a.prescribedSets.map(set => set.restSec), [0, 0, 0]);
  assert.deepEqual(b.prescribedSets.map(set => set.restSec), [60, 60, 0]);
  assert.equal(b.trackRepTime, true);
  assert.deepEqual(b.prescribedSets.map(set => set.r), [2, 2, 2]);
  assert.equal(b.weight, undefined);
});

test('plyometric and ballistic rows keep the coach’s doses and compile without effort fields', () => {
  const data = fixture();
  data.weeks[0].sessions[0].exercises = ['plyometric', 'ballistic'].map(kind => row(kind, kind, {
    kind, sets: 2, reps: 5, load: 4, restSec: 30, rpe: 8, rir: 2, trackRepTime: true,
  }));
  const clean = cleanTrainerProgram(data).weeks[0].sessions[0].exercises;
  assert.deepEqual(clean.map(ex => ex.kind), ['plyometric', 'ballistic']);
  const { routines } = compileTrainerProgram(data, { startDate: '2026-11-09' });
  for (const [index, ex] of routines[0].ex.entries()) {
    assert.equal(ex.prescriptionKind, clean[index].kind);
    assert.equal(ex.trackRepTime, undefined);
    assert.deepEqual(ex.prescribedSets, [{ r: 5, w: 4, restSec: 30 }, { r: 5, w: 4, restSec: 30 }]);
  }
});

test('keeps approved alternatives with a prescription and removes duplicate or self references', () => {
  const program = fixture();
  program.weeks[0].sessions[0].exercises[0].approvedAlternatives = ['0025', '0027', '0027', '0043'];
  const clean = cleanTrainerProgram(program);
  assert.deepEqual(clean.weeks[0].sessions[0].exercises[0].approvedAlternatives, ['0027', '0043']);
  const compiled = compileTrainerProgram(program, { trainer: { id: 'coach', name: 'Coach' }, startDate: '2026-11-30' });
  assert.deepEqual(compiled.routines[0].ex[0].approvedAlternatives, ['0027', '0043']);
});

test('readiness adjustments are opt-in per prescribed session', () => {
  const program = fixture();
  program.weeks[0].sessions[0].allowReadinessAdaptation = true;
  program.weeks[0].sessions[1].allowReadinessAdaptation = 'true';
  const compiled = compileTrainerProgram(program, { trainer: { id: 'coach', name: 'Coach' }, startDate: '2026-11-30' });
  assert.equal(compiled.routines[0].origin.allowReadinessAdaptation, true);
  assert.equal(compiled.routines[1].origin.allowReadinessAdaptation, undefined);
});

test('validates the circuit format label without changing the native player mode', () => {
  const raw = fixture();
  const rows = raw.weeks[0].sessions[0].exercises;
  Object.assign(rows[0], { groupKind: 'circuit', circuitFormat: 'emom' });
  Object.assign(rows[1], { groupKind: 'circuit', circuitFormat: 'unexpected' });
  const clean = cleanTrainerProgram(raw).weeks[0].sessions[0].exercises;
  assert.equal(clean[0].circuitFormat, 'emom');
  assert.equal(clean[1].circuitFormat, undefined);
  const { routines } = compileTrainerProgram(raw, { startDate: '2026-12-03' });
  assert.deepEqual(routines[0].ex.map(e => [e.circuitFormat, e.sgCircuit.mode]), [['emom', 'circuit'], ['emom', 'circuit']]);
});

test('explicit EMOM configuration survives compilation and legacy labels keep circuit behavior', () => {
  const input = fixture();
  const base = { group: 'emom-a', groupKind: 'circuit', circuitFormat: 'emom', circuitEverySec: 60, circuitIntervalCount: 6 };
  input.weeks[0].sessions[0].exercises = [row('a', 'A', base), row('b', 'B', base)];
  const options = { startDate: '2026-12-07' };
  const ex = compileTrainerProgram(input, options).routines[0].ex;
  assert.deepEqual(ex.map(x => x.id), ['a', 'b']);
  assert.deepEqual(ex.map(x => x.sgCircuit), [0, 1].map(() => ({ mode: 'emom', every: 60, count: 6 })));
  const single = fixture();
  single.weeks[0].sessions[0].exercises = [row('a', 'A', base)];
  assert.deepEqual(compileTrainerProgram(single, options).routines[0].ex[0].sgCircuit, { mode: 'emom', every: 60, count: 6 });
  const legacy = fixture();
  legacy.weeks[0].sessions[0].exercises = [row('a', 'A', { group: 'old', groupKind: 'circuit', circuitFormat: 'emom', circuitRounds: 2 })];
  assert.equal(compileTrainerProgram(legacy, options).routines[0].ex[0].sgCircuit.mode, 'circuit');
});
