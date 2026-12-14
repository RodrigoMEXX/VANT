import { CIRCUIT_FORMATS } from './circuit-formats.js';
import { OpError } from './ops.js';

export const MAX_PROGRAM_WEEKS = 16;
export const MAX_WEEK_SESSIONS = 40;
export const MAX_SESSION_EXERCISES = 100;

const isMap = value => !!value && typeof value === 'object' && !Array.isArray(value);
const bad = message => new OpError(400, 'bad-program', message);
const text = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, max)
  : '';
const id = (value, label) => {
  const clean = text(value, 120);
  if (!clean || !/^[A-Za-z0-9_.:-]+$/.test(clean)) throw bad(`${label} needs a valid id`);
  return clean;
};
const number = (value, min, max, fallback = null) => {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};
const integer = (value, min, max, fallback = null) => {
  const n = number(value, min, max, fallback);
  return n == null ? n : Math.round(n);
};
const unique = (items, label) => {
  const ids = items.map(item => item.id);
  if (new Set(ids).size !== ids.length) throw bad(`${label} ids must be unique`);
  return items;
};

function safeVideo(value) {
  const raw = text(value, 500);
  if (!raw) return '';
  if (/^[A-Za-z0-9_./-]+\.(?:mp4|webm|gif)$/i.test(raw) && !raw.includes('..')) return raw;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

const STRING_FIELDS = { note: 500, tempo: 40, group: 40, muscle: 80, equipment: 80, mode: 30 };
const NUMBER_FIELDS = {
  sets: [1, 20, true], reps: [0, 999, true], load: [0, 2000], pct1rm: [0, 150], rpe: [1, 10], rir: [0, 10, true], restSec: [0, 3600, true],
  distance: [0, 1e7], duration: [0, 86400], pace: [0, 1e5], speed: [0, 500], watts: [0, 5000], height: [0, 1000],
  intensityPct: [0, 100], velocityLossPct: [0, 100], blockRestSec: [0, 86400, true],
};
const DOSE_FIELDS = {
  strength: ['sets', 'reps', 'load', 'pct1rm', 'rir', 'restSec'],
  plyometric: ['sets', 'reps', 'load', 'restSec'],
  ballistic: ['sets', 'reps', 'load', 'restSec'],
  isometric: ['sets', 'duration', 'load', 'rpe', 'restSec'],
  sprint: ['sets', 'reps', 'distance', 'load', 'intensityPct', 'velocityLossPct', 'restSec'],
  running: ['sets', 'reps', 'distance', 'rpe', 'restSec'],
  distance: ['sets', 'distance', 'load', 'rpe', 'restSec'],
  cardio: ['sets', 'duration', 'rpe', 'restSec'],
};

function cleanDose(raw, { set = false } = {}) {
  const out = {};
  for (const [key, [min, max, whole]] of Object.entries(NUMBER_FIELDS)) {
    if (set && key === 'sets') continue;
    if (set && raw[key] === null) { out[key] = null; continue; }
    const value = whole ? integer(raw[key], min, max) : number(raw[key], min, max);
    if (value != null) out[key] = value;
  }
  return out;
}

const timeUnit = value => ['s', 'min'].includes(value) ? value : null;
const expandVariableBlocks = (blocks, kind) => blocks.flatMap((block, blockIndex) => {
  const dose = { ...block };
  for (const field of ['sets', 'restDisplayUnit', 'blockRestSec', 'blockRestDisplayUnit', 'durationDisplayUnit']) delete dose[field];
  if (kind !== 'running') delete dose.distanceUnit;
  return Array.from({ length: block.sets }, (_, setIndex) => ({
    ...dose,
    ...(setIndex === block.sets - 1 && blockIndex < blocks.length - 1 && block.blockRestSec != null
      ? { restSec: block.blockRestSec }
      : {}),
  }));
});

function cleanVariableBlock(raw, kind) {
  const allowed = new Set([...(DOSE_FIELDS[kind] || []), 'blockRestSec']);
  const block = { sets: integer(raw.sets, 1, 20, 1), ...cleanDose(raw, { set: true }) };
  for (const key of Object.keys(block)) if (key !== 'sets' && !allowed.has(key)) delete block[key];
  if (kind === 'running' && ['m', 'km'].includes(raw.distanceUnit)) block.distanceUnit = raw.distanceUnit;
  if (['sprint', 'distance'].includes(kind) && block.distance != null) block.distanceUnit = 'm';
  const restDisplayUnit = timeUnit(raw.restDisplayUnit);
  const blockRestDisplayUnit = timeUnit(raw.blockRestDisplayUnit);
  const durationDisplayUnit = timeUnit(raw.durationDisplayUnit);
  if (restDisplayUnit) block.restDisplayUnit = restDisplayUnit;
  if (blockRestDisplayUnit) block.blockRestDisplayUnit = blockRestDisplayUnit;
  if (kind === 'cardio' && durationDisplayUnit) block.durationDisplayUnit = durationDisplayUnit;
  return block;
}

function cleanExercise(raw) {
  if (!isMap(raw)) throw bad('every exercise row must be an object');
  const rowId = id(raw.id, 'exercise row');
  const exerciseId = text(raw.exerciseId, 120);
  const name = text(raw.name, 120);
  if (!exerciseId && !name) throw bad('blank exercise rows are editor-only');
  if (exerciseId && !/^[A-Za-z0-9_.:-]+$/.test(exerciseId)) throw bad('exercise reference is invalid');
  const out = { id: rowId, exerciseId, name };
  for (const [key, max] of Object.entries(STRING_FIELDS)) {
    const value = text(raw[key], max);
    if (value) out[key] = value;
  }
  Object.assign(out, cleanDose(raw));
  if (typeof raw.kind === 'string' && Object.hasOwn(DOSE_FIELDS, raw.kind)) out.kind = raw.kind;
  if (out.kind) {
    const allowed = new Set(DOSE_FIELDS[out.kind]);
    for (const key of Object.keys(NUMBER_FIELDS)) if (!allowed.has(key)) delete out[key];
  }
  if (out.load != null) out.loadUnit = 'kg';
  if (timeUnit(raw.restDisplayUnit)) out.restDisplayUnit = raw.restDisplayUnit;
  if (out.kind === 'running' && out.distance > (raw.distanceUnit === 'km' ? 10000 : 1e7)) out.distance = 10000;
  if (out.kind === 'running' && ['m', 'km'].includes(raw.distanceUnit)) out.distanceUnit = raw.distanceUnit;
  if (['sprint', 'distance'].includes(out.kind) && out.distance != null) out.distanceUnit = 'm';
  if (out.kind === 'cardio') {
    out.durationUnit = 's';
    if (raw.durationDisplayUnit === 'min' || raw.durationUnit === 'min') out.durationDisplayUnit = 'min';
  }
  if (out.kind === 'isometric') out.durationUnit = 's';
  if (['running', 'sprint'].includes(out.kind) && raw.trackRepTime === true) out.trackRepTime = true;
  if (out.group && raw.groupKind === 'circuit') {
    out.groupKind = 'circuit';
    const rounds = integer(raw.circuitRounds, 1, 20);
    const rest = integer(raw.circuitRestSec, 0, 3600);
    const name = text(raw.circuitName, 80);
    if (rounds != null) out.circuitRounds = rounds;
    if (rest != null) out.circuitRestSec = rest;
    if (name) out.circuitName = name;
    if (raw.circuitFormat === 'emom') {
      const every = integer(raw.circuitEverySec, 10, 600);
      const count = integer(raw.circuitIntervalCount, 1, 20);
      if (every != null && count != null) { out.circuitEverySec = every; out.circuitIntervalCount = count; }
    }
    if (typeof raw.circuitFormat === 'string' && Object.hasOwn(CIRCUIT_FORMATS, raw.circuitFormat)) out.circuitFormat = raw.circuitFormat;
  }
  if (raw.variableBlocks != null) {
    if (!Array.isArray(raw.variableBlocks) || !raw.variableBlocks.length || raw.variableBlocks.length > 20 || !raw.variableBlocks.every(isMap)) {
      throw bad('variable blocks must contain 1 to 20 block objects');
    }
    out.variableBlocks = raw.variableBlocks.map(block => cleanVariableBlock(block, out.kind || 'strength'));
    const total = out.variableBlocks.reduce((sum, block) => sum + block.sets, 0);
    if (total > 20) throw bad('variable blocks may contain at most 20 total sets');
    out.variableSets = expandVariableBlocks(out.variableBlocks, out.kind || 'strength');
    if (out.variableSets.some(set => set.load != null)) out.loadUnit = 'kg';
    if (out.kind === 'running') out.distanceUnit = out.variableSets.find(set => set.distanceUnit)?.distanceUnit || out.distanceUnit || 'm';
    if (['sprint', 'distance'].includes(out.kind) && out.variableSets.some(set => set.distance != null)) out.distanceUnit = 'm';
    out.sets = out.variableSets.length;
  } else if (raw.variableSets != null) {
    if (!Array.isArray(raw.variableSets) || raw.variableSets.length > 20 || !raw.variableSets.every(isMap)) {
      throw bad('variable series must contain at most 20 set objects');
    }
    if (raw.variableSets.length) {
      const allowed = out.kind ? new Set(DOSE_FIELDS[out.kind]) : null;
      out.variableSets = raw.variableSets.map(set => {
        const clean = cleanDose(set, { set: true });
        if (allowed) for (const key of Object.keys(clean)) if (!allowed.has(key)) delete clean[key];
        return clean;
      });
      if (out.distanceUnit === 'km') for (const set of out.variableSets) {
        if (set.distance > 10000) set.distance = 10000;
      }
      if (out.variableSets.some(set => set.load != null)) out.loadUnit = 'kg';
      if (['sprint', 'distance'].includes(out.kind) && out.variableSets.some(set => set.distance != null)) out.distanceUnit = 'm';
      out.sets = out.variableSets.length;
    }
  }
  const video = safeVideo(raw.video);
  if (video) out.video = video;
  if (Array.isArray(raw.approvedAlternatives)) {
    const alternatives = new Set();
    for (const value of raw.approvedAlternatives.slice(0, 40)) {
      if (typeof value === 'string' && value !== exerciseId && /^[A-Za-z0-9_.:-]{1,120}$/.test(value)) alternatives.add(value);
      if (alternatives.size === 8) break;
    }
    if (alternatives.size) out.approvedAlternatives = [...alternatives];
  }
  if (raw.pending === true) out.pending = true;
  if (raw.personal === true || !exerciseId) out.personal = true;
  return out;
}

/** The same strict row boundary used by the programme builder, for a direct assigned-session edit. */
export const cleanProgramExercise = raw => cleanExercise(raw);

function cleanSession(raw) {
  if (!isMap(raw)) throw bad('every session must be an object');
  const exercises = raw.exercises;
  if (!Array.isArray(exercises) || exercises.length > MAX_SESSION_EXERCISES) throw bad(`a session has at most ${MAX_SESSION_EXERCISES} exercises`);
  const slot = ['AM', 'PM', 'custom'].includes(raw.slot) ? raw.slot : (() => { throw bad('session slot must be AM, PM or custom'); })();
  const weekday = integer(raw.weekday, 0, 6);
  if (weekday == null) throw bad('session weekday must be 0 to 6');
  const out = {
    id: id(raw.id, 'session'), weekday, slot,
    name: text(raw.name, 80) || `Day ${weekday}`,
    exercises: unique(exercises.map(cleanExercise), 'exercise row'),
  };
  if (raw.localTime != null && raw.localTime !== '') {
    if (typeof raw.localTime !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(raw.localTime)) throw bad('invalid session local time');
    out.localTime = raw.localTime;
  }
  for (const key of ['totalSeconds', 'totalMeters']) {
    if (raw[key] != null) {
      const value = integer(raw[key], 1, key === 'totalSeconds' ? 86400 : 1000000);
      if (value == null) throw bad('invalid comparable session total');
      out[key] = value;
    }
  }
  if (raw.allowReadinessAdaptation === true) out.allowReadinessAdaptation = true;
  if (slot === 'custom') out.slotLabel = text(raw.slotLabel, 40) || 'Session';
  return out;
}

function cleanWeek(raw) {
  if (!isMap(raw)) throw bad('every week must be an object');
  if (!Array.isArray(raw.sessions) || raw.sessions.length > MAX_WEEK_SESSIONS) throw bad(`a week has at most ${MAX_WEEK_SESSIONS} sessions`);
  return { id: id(raw.id, 'week'), sessions: unique(raw.sessions.map(cleanSession), 'session') };
}

/** Strict server-side trainer programme boundary. Unknown/editor/private fields are discarded. */
export function cleanTrainerProgram(raw) {
  if (!isMap(raw)) throw bad('program must be an object');
  if (!Array.isArray(raw.weeks) || !raw.weeks.length || raw.weeks.length > MAX_PROGRAM_WEEKS) throw bad(`a program needs 1 to ${MAX_PROGRAM_WEEKS} weeks`);
  const version = integer(raw.version, 0, Number.MAX_SAFE_INTEGER);
  if (version == null) throw bad('program version must be an integer');
  return {
    id: id(raw.id, 'program'),
    name: text(raw.name, 120) || 'Program',
    version,
    weeks: unique(raw.weeks.map(cleanWeek), 'week'),
  };
}
