import { doseFields, exerciseKind } from './dosage.js'

const displayFields = ['restDisplayUnit', 'blockRestSec', 'blockRestDisplayUnit']
const copyDefined = (source, fields) => Object.fromEntries(fields.flatMap(field => source?.[field] == null ? [] : [[field, source[field]]]))

export function variableBlocksFromRow(row) {
  if (Array.isArray(row.variableBlocks) && row.variableBlocks.length) {
    return row.variableBlocks.map(block => ({ ...block }))
  }
  if (Array.isArray(row.variableSets) && row.variableSets.length) {
    return row.variableSets.map(set => ({ sets: 1, ...set }))
  }
  const dose = copyDefined(row, [...doseFields(exerciseKind(row)), ...displayFields])
  delete dose.sets
  return [{ sets: Math.max(1, Number(row.sets) || 1), ...dose }]
}

export function expandVariableBlocks(blocks) {
  const source = Array.isArray(blocks) ? blocks : []
  return source.flatMap((block, blockIndex) => {
    const count = Math.max(1, Math.round(Number(block.sets) || 1))
    const dose = { ...block }
    for (const field of ['sets', 'restDisplayUnit', 'blockRestSec', 'blockRestDisplayUnit']) delete dose[field]
    return Array.from({ length: count }, (_, setIndex) => ({
      ...dose,
      ...(setIndex === count - 1 && blockIndex < source.length - 1 && block.blockRestSec != null
        ? { restSec: block.blockRestSec }
        : {}),
    }))
  })
}
