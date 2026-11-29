// Trainer programme edits need causality, not only timestamps. A later local edit remembers the
// revisions it descends from, so a 409 against its immediately previous server copy is not
// mistaken for two devices editing the same base. The list is bounded; once it falls out we stay
// conservative and preserve both copies rather than risk losing a real edit.
export const TRAINER_PROGRAM_ANCESTOR_MAX = 128
export const TRAINER_PROGRAM_ID_MAX = 120

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const LINEAGE_FIELDS = new Set(['_ancestorRevisions', '_baseVersion', '_baseUpdatedAt', '_conflictOf'])

function canonical(value, top = false) {
  if (Array.isArray(value)) return `[${value.map(item => canonical(item)).join(',')}]`
  if (!isObject(value)) return JSON.stringify(value) ?? 'null'
  const keys = Object.keys(value).filter(key => value[key] !== undefined && !(top && LINEAGE_FIELDS.has(key))).sort()
  return `{${keys.map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
}

const contentKey = program => canonical(isObject(program) ? program : {}, true)
const representationKey = program => canonical(isObject(program) ? program : {})
const compareKeys = (a, b) => a < b ? -1 : a > b ? 1 : 0

export const compareTrainerProgramContent = (a, b) => compareKeys(contentKey(a), contentKey(b))
export const compareTrainerProgramRepresentation = (a, b) => compareKeys(representationKey(a), representationKey(b))

// Two independent 32-bit hashes plus the source length make accidental revision collisions
// negligible without adding a browser dependency or an asynchronous crypto step to every edit.
export function trainerProgramRevision(program) {
  const source = contentKey(program)
  let first = 2166136261
  let second = 5381
  for (let index = 0; index < source.length; index += 1) {
    const code = source.charCodeAt(index)
    first ^= code
    first = Math.imul(first, 16777619)
    second = Math.imul(second, 33) ^ code
  }
  return `${source.length.toString(36)}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`
}

const ancestorsOf = program => Array.isArray(program?._ancestorRevisions)
  ? program._ancestorRevisions.filter(value => typeof value === 'string' && value.length <= 80).slice(0, TRAINER_PROGRAM_ANCESTOR_MAX)
  : []

export function advanceTrainerProgramLineage(previous, next) {
  if (!isObject(previous) || !isObject(next)) return next
  next._ancestorRevisions = [...new Set([trainerProgramRevision(previous), ...ancestorsOf(previous)])].slice(0, TRAINER_PROGRAM_ANCESTOR_MAX)
  return next
}

export function trainerProgramDescendsFrom(child, ancestor) {
  return isObject(child) && isObject(ancestor) && ancestorsOf(child).includes(trainerProgramRevision(ancestor))
}

export function trainerProgramsShareAncestor(a, b) {
  const left = new Set(ancestorsOf(a))
  return ancestorsOf(b).some(revision => left.has(revision))
}

export function sameTrainerProgramContent(a, b) {
  // A save time is useful for ordering revisions but cannot make identical plans conflict.
  return isObject(a) && isObject(b) &&
    contentKey({ ...a, updatedAt: undefined }) === contentKey({ ...b, updatedAt: undefined })
}

const conflictShape = (program, baseId) => {
  if (!isObject(program)) return program
  return {
    ...program,
    id: String(baseId || program.id || ''),
    name: String(program.name || '').replace(/ \(conflict\)$/, ''),
  }
}

export function trainerProgramConflictRevision(program, baseId) {
  return trainerProgramRevision(conflictShape(program, baseId))
}

export function trainerProgramConflictId(baseId, revision) {
  const suffix = `-conflict-${revision}`
  const prefix = String(baseId || '').slice(0, Math.max(0, TRAINER_PROGRAM_ID_MAX - suffix.length))
  return `${prefix}${suffix}`.slice(0, TRAINER_PROGRAM_ID_MAX)
}

export function sameTrainerProgramConflictRevision(a, b, baseId) {
  return sameTrainerProgramContent(conflictShape(a, baseId), conflictShape(b, baseId))
}

export function trainerProgramConflictDescendsFrom(copy, source, baseId, copyId) {
  if (!isObject(copy) || !isObject(source)) return false
  const rendered = {
    ...source,
    id: copyId,
    name: `${String(source.name || '').replace(/ \(conflict\)$/, '')} (conflict)`,
    _conflictOf: trainerProgramConflictRevision(source, baseId),
  }
  return trainerProgramDescendsFrom(copy, rendered)
}

export function mergeTrainerProgramLineage(a, b, into) {
  const left = ancestorsOf(a)
  const right = ancestorsOf(b)
  const kept = trainerProgramRevision(into)
  const aliases = [trainerProgramRevision(a), trainerProgramRevision(b)].filter(revision => revision !== kept).sort()
  const rank = id => Math.min(
    left.includes(id) ? left.indexOf(id) : Number.MAX_SAFE_INTEGER,
    right.includes(id) ? right.indexOf(id) : Number.MAX_SAFE_INTEGER,
  )
  const history = [...new Set([...left, ...right])]
    .sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : x > y ? 1 : 0))
  const merged = [...new Set([...aliases, ...history])].filter(revision => revision !== kept).slice(0, TRAINER_PROGRAM_ANCESTOR_MAX)
  if (merged.length) into._ancestorRevisions = merged
  else delete into._ancestorRevisions
  return into
}
