import { useState } from 'react'
import { NumberField } from '../components/ui.jsx'
import { EFFORT, isPerSide, modeOf, pickedExerciseConfig } from '../lib/history.js'
import { exUnitOf, shownWeight, storedWeight } from '../lib/ex-unit.js'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { fromSpeed, speedLabel, speedUnitOf, toSpeed } from '../lib/speed.js'
import { HEART_RATE_ZONES } from '../lib/heart-rate-zones.js'
import { asQuickCardio, asQuickRun, asStandardDose, quickRunOf } from '../lib/quick-routine-dose.js'

const PACE_PATTERN = '(?:[0-9]{0,2}[1-9][0-9]{0,2}:[0-5][0-9]|0{1,3}:(?:[1-5][0-9]|0[1-9]))'
const whole = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)))
const replaceDose = (item, dose) => {
  for (const key of Object.keys(item)) delete item[key]
  Object.assign(item, dose)
}

export default function QuickRoutineDose({ slot, exercise, S, onChange }) {
  const running = quickRunOf(slot, exercise)
  const run = running && (slot.quickRun ? slot : asQuickRun(slot))
  const mode = modeOf(run || slot)
  const strength = !running && mode === 'reps'
  const cardio = !running && mode === 'cardio'
  const format = running ? 'run' : cardio ? 'cardio' : 'standard'
  const cardioDefaults = () => pickedExerciseConfig(slot.id, 'cardio', S)
  const [scale, setScale] = useState(() => slot.targetRir != null ? 'rir' : 'rpe')
  const [effortKind, setEffortKind] = useState(() => run?.pace ? 'pace' : 'rpe')
  const set = (key, value) => onChange(item => {
    if (running && !item.quickRun) replaceDose(item, asQuickRun(item))
    if (cardio && !item.quickCardio) replaceDose(item, asQuickCardio(item, cardioDefaults()))
    if (value === '' || value == null) delete item[key]
    else item[key] = value
  })
  const field = (label, value, onValue, decimal = false) =>
    <label className="small">{label}<NumberField className="input" value={value} aria-label={label}
      onChange={onValue} decimal={decimal} /></label>
  const select = (label, value, onValue, choices) =>
    <label className="small">{label}<select className="input" aria-label={label} value={value}
      onChange={event => onValue(event.target.value)}>
      {choices.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select></label>
  const effortScale = running || cardio ? 'rpe' : scale
  const effort = EFFORT[effortScale]
  const effortKey = effortScale === 'rir' ? 'targetRir' : 'targetRpe'
  const intensity = select(effortScale === 'rir' ? t('Target RIR (0–10)') : t('Target RPE (6–10)'),
    (run || slot)[effortKey] ?? '', value => set(effortKey, value === '' ? null : Number(value)),
    [['', t('No target')], ...Array.from({ length: (effort.max - effort.min) / effort.step + 1 }, (_, index) => {
      const value = effort.min + index * effort.step
      return [value, fmtNum(value)]
    })])
  const unit = exUnitOf(S, slot.id)
  const speedUnit = speedUnitOf(S)
  return <div className="quick-routine-dose">
    {select(t('Exercise format'), format, value => {
      const next = value === 'run' ? asQuickRun(slot) : value === 'cardio' ? asQuickCardio(slot, cardioDefaults())
        : asStandardDose(slot, pickedExerciseConfig(slot.id, 'reps', S))
      onChange(item => replaceDose(item, next))
      setEffortKind(next.pace ? 'pace' : 'rpe')
    }, [['standard', t('Standard')], ['run', t('Running')], ['cardio', t('Cardio')]])}
    {field(t('Sets'), slot.sets ?? 1, n => set('sets', whole(n, 1, running || cardio ? 50 : 99)))}
    {(strength || running) && field(t('Reps'), running ? run.reps ?? 1 : slot.reps ?? 10, n => {
      if (running) return set('reps', whole(n, 1, 1000))
      onChange(item => {
        const step = isPerSide(item) ? 2 : 1
        item.reps = Math.max(step, Math.min(1000, Math.ceil(n / step) * step))
        if (item.repsMin > item.reps) item.repsMin = item.reps
      })
    })}
    {running && select(t('Measure intervals by'), mode, value => onChange(item => {
      replaceDose(item, asQuickRun(item, value))
    }), [['distance', t('Distance')], ['time', t('Time')]])}
    {mode === 'distance' && field(t('Distance (m)'), (run || slot).m ?? 20, n => set('m', whole(n, 1, 100000)))}
    {mode === 'time' && field(t('Time (s)'), (run || slot).sec ?? 45, n => set('sec', whole(n, 1, 86400)))}
    {cardio && field(t('Duration (min)'), slot.min ?? 20, n => set('min', Math.max(1 / 60, Math.min(1440, Math.round(n * 60) / 60))), true)}
    {cardio && (!slot.quickCardio || slot.speed > 0) && field(t('Speed ({0})', speedLabel(speedUnit)), toSpeed(slot.speed ?? 8, speedUnit),
      n => set('speed', fromSpeed(Math.max(0, n), speedUnit)), true)}
    {cardio && select(t('Target heart-rate zone'), slot.targetHrZone ?? '',
      value => set('targetHrZone', value === '' ? null : Number(value)),
      [['', t('No target')], ...HEART_RATE_ZONES.map(zone => [zone, t('Zone {0}', zone)])])}
    {(cardio || running) && field(t('Rest (s)'), slot.restSec ?? S.restSec ?? 0,
      n => set('restSec', whole(n, 0, 3600)))}
    {!running && !cardio && field(t('Load ({0})', unit), shownWeight(S, slot.id, slot.weight ?? 0),
      n => set('weight', storedWeight(S, slot.id, Math.max(0, n))), true)}
    {strength && select(t('Intensity scale'), scale, value => {
      setScale(value)
      set(value === 'rir' ? 'targetRpe' : 'targetRir', null)
    }, [['rpe', 'RPE'], ['rir', 'RIR']])}
    {running && select(t('Running target'), effortKind, value => {
      setEffortKind(value)
      set(value === 'pace' ? 'targetRpe' : 'pace', null)
    }, [['rpe', 'RPE'], ['pace', t('Pace')]])}
    {((running && effortKind === 'rpe') || strength || cardio) && intensity}
    {running && effortKind === 'pace' && <label className="small">{t('Pace (min/km)')}
      <input className="input" value={run.pace ?? ''} placeholder="5:30" pattern={PACE_PATTERN}
        aria-label={t('Pace (min/km)')} onChange={event => set('pace', event.target.value)} />
    </label>}
  </div>
}
