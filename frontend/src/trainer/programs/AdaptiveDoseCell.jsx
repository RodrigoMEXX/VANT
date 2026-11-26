import { distanceWithUnit, durationForDisplay, durationFromDisplay, durationUnit } from './dosage.js'

const numberValue = event => event.currentTarget.value === '' ? null : Number(event.currentTarget.value)

function NumericDose({ field, label, placeholder = '10', suffix, value, onChange, onKeyDown }) {
  return <label className="tr-dose-control" data-dose-control title={label}>
    <input data-grid-input data-dose-field={field} data-field={field} type="number" step="any" min={0}
      aria-label={label} placeholder={placeholder} value={value ?? ''}
      onInput={event => onChange(numberValue(event))} onKeyDown={onKeyDown} />
    {suffix && <span>{suffix}</span>}
  </label>
}

export default function AdaptiveDoseCell({ row, onUpdate, onReplace, onKeyDown }) {
  const kind = row.kind || 'strength'
  const numeric = (field, label, suffix, placeholder) => <NumericDose key={field} field={field} label={label}
    suffix={suffix} placeholder={placeholder} value={row[field]} onChange={value => onUpdate(field, value)} onKeyDown={onKeyDown} />
  const duration = (selectable = false) => {
    const unit = durationUnit(row)
    return <label className="tr-dose-control" data-dose-control title="Duración">
      <input data-grid-input data-dose-field="duration" data-field="duration" type="number" step="any" min={0}
        aria-label={`Duración (${unit})`} placeholder="10" value={durationForDisplay(row.duration, unit)}
        onInput={event => onUpdate('duration', durationFromDisplay(event.currentTarget.value, unit))} onKeyDown={onKeyDown} />
      {selectable ? <select data-grid-input data-dose-unit="duration" data-field="durationDisplayUnit" aria-label="Unidad de duración"
        value={unit} onChange={event => onUpdate('durationDisplayUnit', event.currentTarget.value)} onKeyDown={onKeyDown}>
        <option value="s">s</option><option value="min">min</option>
      </select> : <span>s</span>}
    </label>
  }
  const distance = (selectable = false) => <label className="tr-dose-control" data-dose-control title="Distancia">
    <input data-grid-input data-dose-field="distance" data-field="distance" type="number" step="any" min={0}
      aria-label={`Distancia (${selectable ? row.distanceUnit || 'm' : 'm'})`} placeholder="10" value={row.distance ?? ''}
      onInput={event => onUpdate('distance', numberValue(event))} onKeyDown={onKeyDown} />
    {selectable ? <select data-grid-input data-dose-unit="distance" data-field="distanceUnit" aria-label="Unidad de distancia"
      value={row.distanceUnit || 'm'} onChange={event => onReplace(distanceWithUnit(row, event.currentTarget.value))} onKeyDown={onKeyDown}>
      <option value="m">m</option><option value="km">km</option>
    </select> : <span>m</span>}
  </label>

  return <div className="tr-dose-pack">
    {kind === 'strength' && numeric('load', 'Carga (kg)', 'kg')}
    {kind === 'isometric' && <>{duration()}{numeric('load', 'Carga opcional (kg)', 'kg', '0')}</>}
    {kind === 'sprint' && <>{distance()}{numeric('load', 'Carga opcional (kg)', 'kg', '0')}</>}
    {kind === 'running' && distance(true)}
    {kind === 'distance' && <>{distance()}{numeric('load', 'Carga opcional (kg)', 'kg', '0')}</>}
    {kind === 'cardio' && <>{duration(true)}{numeric('speed', 'Velocidad opcional', 'vel', '0')}</>}
  </div>
}
