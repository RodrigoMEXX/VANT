import { t } from '../../lib/i18n.js'
import { useState } from 'react'
import { DOSE_LABELS, doseFields, durationUnit, exerciseKind } from './dosage.js'
import { onGridFieldKeyDown } from './grid-navigation.js'
import UnitValueInput from './UnitValueInput.jsx'
import { variableBlocksFromRow } from './variable-blocks.js'

const numericValue = event => event.currentTarget.value === '' ? null : Number(event.currentTarget.value)
const setCount = block => Math.max(1, Math.round(Number(block?.sets) || 1))

export default function VariableSets({ row, onSave, onClose }) {
  const kind = exerciseKind(row)
  const fields = doseFields(kind).filter(field => !['distanceUnit', 'restSec'].includes(field))
  const [blocks, setBlocks] = useState(() => variableBlocksFromRow(row))
  const update = (index, values) => setBlocks(current => current.map((block, at) => at === index ? { ...block, ...values } : block))
  const updateSets = (index, value) => setBlocks(current => {
    const others = current.reduce((sum, block, at) => sum + (at === index ? 0 : setCount(block)), 0)
    const sets = Math.min(Math.max(1, Math.round(Number(value) || 1)), Math.max(1, 20 - others))
    return current.map((block, at) => at === index ? { ...block, sets } : block)
  })
  const remove = index => setBlocks(current => current.filter((_, at) => at !== index))
  const totalSets = blocks.reduce((sum, block) => sum + setCount(block), 0)
  const label = field => t(DOSE_LABELS[field])

  const fieldControl = (block, index, field) => {
    if (field === 'duration') return <UnitValueInput mode="time" value={block.duration}
      unit={block.durationDisplayUnit || durationUnit(row)} fixedUnit={kind === 'isometric'} label={t('Duration')}
      field="duration" doseField="duration" onKeyDown={onGridFieldKeyDown}
      onCommit={(duration, durationDisplayUnit) => update(index, { duration, durationDisplayUnit })}
      onUnitChange={durationDisplayUnit => update(index, { durationDisplayUnit })} />
    if (field === 'distance') {
      const fixed = kind !== 'running'
      const unit = fixed ? 'm' : block.distanceUnit || row.distanceUnit || 'm'
      return <UnitValueInput mode="distance" value={block.distance} unit={unit} fixedUnit={fixed} label={t('Distance')}
        field="distance" unitField="distanceUnit" doseField="distance" onKeyDown={onGridFieldKeyDown}
        onCommit={(distance, distanceUnit) => update(index, { distance, distanceUnit })}
        onUnitChange={distanceUnit => update(index, {
          distanceUnit,
          ...(block.distance == null || distanceUnit === unit ? {} : {
            distance: Number((distanceUnit === 'km' ? block.distance / 1000 : block.distance * 1000).toFixed(6)),
          }),
        })} />
    }
    return <input type="number" min={0} step="any" data-grid-input data-field={field} value={block[field] ?? ''}
      aria-label={t('Block {0} · {1}',index+1,label(field))} onInput={event => update(index, { [field]: numericValue(event) })}
      onKeyDown={onGridFieldKeyDown} />
  }

  const restControl = (block, index, blockRest = false) => {
    const field = blockRest ? 'blockRestSec' : 'restSec'
    const unitField = blockRest ? 'blockRestDisplayUnit' : 'restDisplayUnit'
    const text = blockRest ? t('Rest between blocks') : t('Rest between sets')
    return <UnitValueInput mode="time" value={block[field]} unit={block[unitField] || 's'} label={text}
      field={field} onKeyDown={onGridFieldKeyDown}
      onCommit={(value, displayUnit) => update(index, { [field]: value, [unitField]: displayUnit })}
      onUnitChange={displayUnit => update(index, { [unitField]: displayUnit })} />
  }

  return <section className="tr-variable-sets" data-grid-navigation aria-label={row.name ? t('Variable sets for {0}',row.name) : t('Variable sets')}>
    <div className="tr-variable-heading">
      <h3>{row.name ? t('Variable sets · {0}',row.name) : t('Variable sets')}</h3>
      <p>{t('Each block can repeat a dose and have a different rest before the next block.')}</p>
    </div>
    <div className="tr-variable-table-wrap">
      <table>
        <thead><tr><th>{t('Block')}</th><th>{t('Sets')}</th>{fields.map(field => <th key={field}>{label(field)}</th>)}
          <th>{t('Rest between sets')}</th><th>{t('Rest between blocks')}</th><th /></tr></thead>
        <tbody>{blocks.map((block, index) => <tr key={index} data-variable-block={index + 1}>
          <td data-label={t('Block')}>{index + 1}</td>
          <td data-label={t('Sets')}><input type="number" min={1} max={20} step="1" data-grid-input data-field="sets"
            aria-label={t('Block {0} · {1}',index+1,t('Sets'))} value={block.sets ?? 1}
            onInput={event => updateSets(index, numericValue(event))} onKeyDown={onGridFieldKeyDown} /></td>
          {fields.map(field => <td key={field} data-label={label(field)}>{fieldControl(block, index, field)}</td>)}
          <td data-label={t('Rest between sets')}>{restControl(block, index)}</td>
          <td data-label={t('Rest between blocks')}>{index < blocks.length - 1 ? restControl(block, index, true) : <span className="tr-variable-not-applicable">–</span>}</td>
          <td><button type="button" disabled={blocks.length <= 1} aria-label={t('Remove block {0}',index+1)} onClick={() => remove(index)}>×</button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="tr-variable-actions">
      <button type="button" data-action="add-variable-block" disabled={blocks.length >= 20 || totalSets >= 20}
        onClick={() => setBlocks(current => {
          const remaining = 20 - current.reduce((sum, block) => sum + setCount(block), 0)
          if (remaining <= 0) return current
          const previous = current.at(-1)
          return [...current, { ...previous, sets: Math.min(setCount(previous), remaining), blockRestSec: null, blockRestDisplayUnit: null }]
        })}>{t('+ Add block')}</button>
      {(row.variableBlocks || row.variableSets) && <button type="button" onClick={() => onSave(null)}>{t('Use identical sets')}</button>}
      <button type="button" onClick={onClose}>{t('Cancel')}</button>
      <button type="button" data-action="save-variable-sets" onClick={() => onSave(blocks.map((block, index) => {
        if (index < blocks.length - 1) return block
        const { blockRestSec: _rest, blockRestDisplayUnit: _unit, ...last } = block
        return last
      }))}>{t('Save blocks')}</button>
    </div>
  </section>
}
