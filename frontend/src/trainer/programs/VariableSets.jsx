import { useState } from 'react'
import { DOSE_LABELS, doseFields, durationForDisplay, durationFromDisplay, durationUnit, exerciseKind } from './dosage.js'
import { onGridFieldKeyDown } from './grid-navigation.js'

export default function VariableSets({ row, onSave, onClose }) {
  const kind = exerciseKind(row)
  const fields = doseFields(kind).filter(field => field !== 'distanceUnit')
  const baseDose = Object.fromEntries(fields.flatMap(key => row[key] == null ? [] : [[key, row[key]]]))
  const [series, setSeries] = useState(() => row.variableSets?.map(set => ({ ...baseDose, ...set }))
    || Array.from({ length: Math.max(1, row.sets || 1) }, () => ({ ...baseDose })))
  const unit = durationUnit(row)
  const update = (index, field, value) => setSeries(current => current.map((set, at) => {
    if (at !== index) return set
    return { ...set, [field]: field === 'duration' ? durationFromDisplay(value, unit) : value === '' ? null : Number(value) }
  }))
  const label = field => `${DOSE_LABELS[field]}${field === 'distance' ? ` (${row.distanceUnit || 'm'})` : field === 'duration' ? ` (${unit})` : ''}`
  const value = (set, field) => field === 'duration' ? durationForDisplay(set[field], unit) : set[field] ?? ''

  return <section className="tr-variable-sets" data-grid-navigation aria-label={`Series variables de ${row.name}`}>
    <h3>Series variables · {row.name}</h3>
    <table>
      <thead><tr><th>Serie</th>{fields.map(field => <th key={field}>{label(field)}</th>)}<th /></tr></thead>
      <tbody>{series.map((set, index) => <tr key={index} data-variable-set={index + 1}>
        <td data-label="Serie">{index + 1}</td>
        {fields.map(field => <td key={field} data-label={label(field)}>
          <input type="number" min={0} step="any" data-grid-input data-field={field} value={value(set, field)}
            aria-label={`Serie ${index + 1} · ${label(field)}`} onInput={event => update(index, field, event.currentTarget.value)} onKeyDown={onGridFieldKeyDown} />
        </td>)}
        <td><button type="button" disabled={series.length <= 1} aria-label={`Quitar serie ${index + 1}`}
          onClick={() => setSeries(current => current.filter((_, at) => at !== index))}>×</button></td>
      </tr>)}</tbody>
    </table>
    <div className="tr-variable-actions">
      <button type="button" disabled={series.length >= 20} onClick={() => setSeries(current => [...current, { ...current.at(-1) }])}>+ Añadir serie</button>
      {row.variableSets && <button type="button" onClick={() => onSave(null)}>Usar series iguales</button>}
      <button type="button" onClick={onClose}>Cancelar</button>
      <button type="button" data-action="save-variable-sets" onClick={() => onSave(series)}>Guardar series</button>
    </div>
  </section>
}
