import { t } from '../../lib/i18n.js'
import { useEffect, useState } from 'react'
import { parseDistanceQuantity, parseTimeQuantity } from './quantity-input.js'

const shown = (mode, value, unit) => {
  if (value == null || value === '') return ''
  if (mode === 'time' && unit === 'min') return Number((Number(value) / 60).toFixed(6))
  return value
}

export default function UnitValueInput({
  mode, value, unit = 's', fixedUnit = false, label, placeholder = '10', field,
  doseField, unitField = `${field}DisplayUnit`, onCommit, onUnitChange, onKeyDown,
}) {
  const [draft, setDraft] = useState(() => String(shown(mode, value, unit)))

  useEffect(() => setDraft(String(shown(mode, value, unit))), [mode, value, unit])

  const commitRaw = raw => {
    if (!raw.trim()) {
      onCommit(null, unit)
      return { empty: true }
    }
    const parsed = mode === 'time'
      ? parseTimeQuantity(raw, unit)
      : parseDistanceQuantity(raw, unit, fixedUnit)
    if (!parsed) return null
    if (mode === 'time') onCommit(parsed.valueSec, parsed.displayUnit)
    else onCommit(parsed.value, parsed.unit)
    return parsed
  }
  const commit = () => {
    const parsed = commitRaw(draft)
    if (!parsed) {
      setDraft(String(shown(mode, value, unit)))
    } else if (parsed.empty) {
      setDraft('')
    } else if (mode === 'time') {
      setDraft(String(shown(mode, parsed.valueSec, parsed.displayUnit)))
    } else {
      setDraft(String(shown(mode, parsed.value, parsed.unit)))
    }
  }

  const units = mode === 'time' ? [['s', 's'], ['min', 'min']] : [['m', 'm'], ['km', 'km']]

  return <label className="tr-dose-control" data-dose-control title={label}>
    <input data-grid-input data-unit-input={mode} data-dose-field={doseField} data-field={field}
      type="text" inputMode="decimal" aria-label={`${label} (${unit})`} placeholder={placeholder} value={draft}
      onInput={event => {
        const raw = event.currentTarget.value
        setDraft(raw)
        commitRaw(raw)
      }} onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') commit()
        onKeyDown?.(event)
      }} />
    {fixedUnit ? <span>{unit}</span> : <select data-dose-unit={doseField} data-field={unitField}
      aria-label={t('Unit for {0}', label.toLowerCase())} value={unit}
      onChange={event => onUnitChange?.(event.currentTarget.value)} onKeyDown={onKeyDown}>
      {units.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>}
  </label>
}
