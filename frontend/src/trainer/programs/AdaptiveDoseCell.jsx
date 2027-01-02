import { t } from '../../lib/i18n.js'
import { distanceWithUnit, durationUnit } from './dosage.js'
import UnitValueInput from './UnitValueInput.jsx'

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
    return <UnitValueInput mode="time" value={row.duration} unit={unit} fixedUnit={!selectable} label={t('Duration')}
      field="duration" doseField="duration" placeholder="10" onKeyDown={onKeyDown}
      onCommit={(duration, displayUnit) => onReplace({ ...row, duration, durationUnit: 's',
        ...(selectable ? { durationDisplayUnit: displayUnit } : {}) })}
      onUnitChange={displayUnit => onUpdate('durationDisplayUnit', displayUnit)} />
  }
  const distance = (selectable = false) => <UnitValueInput mode="distance" value={row.distance} unit={selectable ? row.distanceUnit || 'm' : 'm'}
    fixedUnit={!selectable} label={t('Distance')} field="distance" unitField="distanceUnit" doseField="distance" placeholder="10" onKeyDown={onKeyDown}
    onCommit={(distance, distanceUnit) => onReplace({ ...row, distance, distanceUnit })}
    onUnitChange={distanceUnit => onReplace(distanceWithUnit(row, distanceUnit))} />

  return <div className="tr-dose-pack">
    {['strength', 'plyometric', 'ballistic'].includes(kind) && numeric('load', t('Load (kg)'), 'kg')}
    {kind === 'isometric' && <>{duration()}{numeric('load', t('Optional load (kg)'), 'kg', '0')}</>}
    {kind === 'sprint' && <>{distance()}{numeric('load', t('Optional load (kg)'), 'kg', '0')}</>}
    {kind === 'running' && distance(true)}
    {kind === 'distance' && <>{distance()}{numeric('load', t('Optional load (kg)'), 'kg', '0')}</>}
    {kind === 'cardio' && duration(true)}
  </div>
}
