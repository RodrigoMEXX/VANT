import { convertLoad, recordedLoadKg } from './metric-rules.js';
import { LIB_BY_ID } from '../coach/core/library.js';

const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const modes = new Set(['reps', 'time', 'cardio', 'distance']);
const bell = new Set(['dumbbell', 'kettlebell']);
const equipmentName = value => text(value).toLowerCase();
const hasTime = row => row.sec != null || row.durationSec != null || row.seconds != null;
const hasCardio = row => row.min != null || row.km != null || row.speed != null;
const hasDistance = row => row.m != null || row.dist != null;

function rowMode(row, target, equipment) {
  if (modes.has(row.mode)) return row.mode;
  if (hasCardio(row)) return 'cardio';
  if (hasTime(row)) return 'time';
  if (hasDistance(row)) return 'distance';
  if (modes.has(target.mode)) return target.mode;
  if (hasCardio(target) || equipment === 'cardio') return 'cardio';
  if (hasTime(target)) return 'time';
  if (hasDistance(target)) return 'distance';
  if (row.r != null || row.sides?.L?.r != null || row.sides?.R?.r != null) return 'reps';
  return null;
}

function dose(row, unit) {
  return { done: typeof row.done === 'boolean' ? row.done : null,
    load: number(row.w), loadKg: recordedLoadKg(row, unit), reps: number(row.r), rir: number(row.rir),
    special: row.type === 'dropset' || row.type === 'restpause',
    drops: row.type === 'dropset' ? list(row.drops).filter(Boolean).map(drop => ({ load: number(drop.w), loadKg: recordedLoadKg(drop, unit), reps: number(drop.r) })) : [] };
}

// Internal, workout-category input. No notes, private plan objects or raw gym labels transit the API.
export function storedWorkoutAnalytics(workout, customById, unit) {
  return list(workout.entries).filter(entry => entry && typeof entry === 'object' && entry.id != null).map(entry => {
    const id = String(entry.id);
    const catalogue = LIB_BY_ID.get(id);
    const custom = customById.get(id);
    const target = entry.target || {};
    const name = text(custom?.name || custom?.n || catalogue?.n || target.name);
    const equipment = equipmentName(target.eq || target.equipment || catalogue?.eq || custom?.eq || custom?.equip);
    const isBell = bell.has(equipment) || target.dbLoad === 'each' || target.dbLoad === 'total';
    const convention = isBell
      ? target.dbLoad === 'each' || target.dbLoad === 'total' ? target.dbLoad : 'unknown'
      : equipment ? 'total' : 'unknown';
    const assisted = target.assisted === true || (target.assisted !== false &&
      (custom?.assisted === true || (custom?.assisted !== false && equipment === 'leverage machine' && /\bassist(ed)?\b/i.test(name))));
    const machine = /machine|cable|smith/.test(equipment);
    const brand = machine ? text(entry.brand) : '';
    const machineVariant = machine ? (brand ? 'brand:' + brand.toLowerCase() : text(workout.gym?.id) && 'gym:' + text(workout.gym.id)) : '';
    const completionOnly = target.prescriptionKind === 'plyometric' || target.prescriptionKind === 'ballistic';
    const singleArm = !!target.side || /\b(one|single)[- ]?(arm|hand|handed)\b/i.test(name);
    return { id, name, equipment, convention, assisted, machine, machineVariant, brand, completionOnly,
      excludedFromProgression: entry.noProg === true || workout.excludeFromProgression === true,
      rows: list(entry.sets).filter(row => row && typeof row === 'object').map(row => {
        const sides = row.sides && typeof row.sides === 'object';
        return { mode: rowMode(row, target, equipment), phase: row.phase, warmup: row.warmup,
          layout: sides ? 'sides' : singleArm ? 'single' : 'bilateral',
          doses: sides ? ['L', 'R'].flatMap(side => row.sides[side] && typeof row.sides[side] === 'object'
            ? [{ side, ...dose(row.sides[side], unit) }] : []) : [{ side: null, ...dose(row, unit) }],
          legacySide: !sides && !!target.side };
      }) };
  });
}

export function externalLoadKg(load, unit, convention, layout) {
  if (load == null || !['kg', 'lb'].includes(unit)) return null;
  const factor = convention === 'each' && layout === 'bilateral' ? 2 : 1;
  return convertLoad(load, unit, 'kg') * factor;
}
