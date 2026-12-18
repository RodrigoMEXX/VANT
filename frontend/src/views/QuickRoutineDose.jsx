import { useState } from 'react'
import { NumberField, Switch } from '../components/ui.jsx'
import { EFFORT, isPerSide, modeOf, pickedExerciseConfig } from '../lib/history.js'
import { exUnitOf, shownWeight, storedWeight } from '../lib/ex-unit.js'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { fromSpeed, speedLabel, speedUnitOf, toSpeed } from '../lib/speed.js'
import { HEART_RATE_ZONES } from '../lib/heart-rate-zones.js'
import { doseFields, EXERCISE_KINDS } from '../trainer/programs/dosage.js'
import { asQuickCardio, asQuickKind, asQuickRun, quickKindOf } from '../lib/quick-routine-dose.js'

const PACE_PATTERN = '(?:[0-9]{0,2}[1-9][0-9]{0,2}:[0-5][0-9]|0{1,3}:(?:[1-5][0-9]|0[1-9]))'
const whole = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)))
const replaceDose = (item, dose) => {
  for (const key of Object.keys(item)) delete item[key]
  Object.assign(item, dose)
}

export default function QuickRoutineDose({ slot, exercise, S, onChange }) {
  const format = quickKindOf(slot, exercise)
  const running = format === 'running'
  const cardio = format === 'cardio'
  const strength = format === 'strength'
  const sprint = format === 'sprint'
  const fields = doseFields(format)
  const run = running && (slot.quickRun ? slot : asQuickRun(slot))
  const mode = modeOf(run || slot)
  const cardioDefaults = () => pickedExerciseConfig(slot.id, 'cardio', S)
  const [scale, setScale] = useState(() => slot.targetRir != null ? 'rir' : 'rpe')
  const [effortKind, setEffortKind] = useState(() => run?.pace ? 'pace' : 'rpe')
  const set = (key, value) => onChange(item => {
    if (running && !item.quickRun) replaceDose(item, asQuickRun(item))
    if (cardio && !item.quickCardio) replaceDose(item, asQuickCardio(item, cardioDefaults()))
    if (['isometric', 'distance'].includes(format) && !item.quickDose) {
      item.quickDose = true
      item.prescriptionKind = format
    }
    if (key === 'restSec') {
      if (value === 0) item.restOff = true
      else delete item.restOff
    }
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
  const effortScale = strength ? scale : 'rpe'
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
  const formatLabels = {
    strength: t('Strength'), plyometric: t('Plyometrics'), ballistic: t('Ballistic'),
    isometric: t('Isometric'), sprint: t('Sprint'), running: t('Running'),
    distance: t('By distance'), cardio: t('Cardio'),
  }
  const percentage = (label, key) =>
    <label className="small">{label}<NumberField className="input" aria-label={label} nullable
      value={slot[key]} onChange={n => set(key, n == null ? null : Math.min(100, Math.max(0, n)))} /></label>
  return <div className="quick-routine-dose">
    {select(t('Exercise format'), format, value => {
      const next = value === 'running' ? asQuickRun(slot) : value === 'cardio' ? asQuickCardio(slot, cardioDefaults())
        : asQuickKind(slot, value, pickedExerciseConfig(slot.id, undefined, S))
      onChange(item => replaceDose(item, next))
      setEffortKind(next.pace ? 'pace' : 'rpe')
    }, Object.keys(EXERCISE_KINDS).map(key => [key, formatLabels[key]]))}
    {field(t('Sets'), slot.sets ?? 1, n => set('sets', whole(n, 1, slot.quickDose || running || cardio ? 50 : 99)))}
    {fields.includes('reps') && field(t('Reps'), running ? run.reps ?? 1 : slot.reps ?? (sprint ? 1 : 10), n => {
      if (running || sprint) return set('reps', whole(n, 1, 1000))
      onChange(item => {
        const step = isPerSide(item) ? 2 : 1
        item.reps = Math.max(step, Math.min(1000, Math.ceil(n / step) * step))
        if (item.repsMin > item.reps) item.repsMin = item.reps
      })
    })}
    {running && select(t('Measure intervals by'), mode, value => onChange(item => {
      const next = asQuickRun(item, value)
      if (value === 'time') delete next.trackRepTime
      replaceDose(item, next)
    }), [['distance', t('Distance')], ['time', t('Time')]])}
    {mode === 'distance' && field(t('Distance (m)'), (run || slot).m ?? 20, n => set('m', whole(n, 1, 100000)))}
    {mode === 'time' && field(t('Time (s)'), (run || slot).sec ?? 45, n => set('sec', whole(n, 1, 86400)))}
    {cardio && field(t('Duration (min)'), slot.min ?? 20, n => set('min', Math.max(1 / 60, Math.min(1440, Math.round(n * 60) / 60))), true)}
    {cardio && (!slot.quickCardio || slot.speed > 0) && field(t('Speed ({0})', speedLabel(speedUnit)), toSpeed(slot.speed ?? 8, speedUnit),
      n => set('speed', fromSpeed(Math.max(0, n), speedUnit)), true)}
    {cardio && select(t('Target heart-rate zone'), slot.targetHrZone ?? '',
      value => set('targetHrZone', value === '' ? null : Number(value)),
      [['', t('No target')], ...HEART_RATE_ZONES.map(zone => [zone, t('Zone {0}', zone)])])}
    {fields.includes('restSec') && field(t('Rest (s)'), slot.restSec ?? (slot.restOff ? 0 : S.restSec ?? 0),
      n => set('restSec', whole(n, 0, 3600)))}
    {fields.includes('load') && field(t('Load ({0})', unit), shownWeight(S, slot.id, slot.weight ?? 0),
      n => set('weight', storedWeight(S, slot.id, Math.max(0, n))), true)}
    {strength && select(t('Intensity scale'), scale, value => {
      setScale(value)
      set(value === 'rir' ? 'targetRpe' : 'targetRir', null)
    }, [['rpe', 'RPE'], ['rir', 'RIR']])}
    {running && select(t('Running target'), effortKind, value => {
      setEffortKind(value)
      set(value === 'pace' ? 'targetRpe' : 'pace', null)
    }, [['rpe', 'RPE'], ['pace', t('Pace')]])}
    {(strength || (fields.includes('rpe') && (!running || effortKind === 'rpe'))) && intensity}
    {sprint && percentage(t('Intensity (%)'), 'intensityPct')}
    {sprint && percentage(t('Velocity loss (%)'), 'velocityLossPct')}
    {(sprint || (running && mode === 'distance')) && <div className="row between quick-dose-option">
      <span className="small">{t('Track rep times')}</span>
      <Switch type="button" aria-label={t('Track rep times')} checked={!!slot.trackRepTime}
        onChange={enabled => set('trackRepTime', enabled || null)} />
    </div>}
    {running && effortKind === 'pace' && <label className="small">{t('Pace (min/km)')}
      <input className="input" value={run.pace ?? ''} placeholder="5:30" pattern={PACE_PATTERN}
        aria-label={t('Pace (min/km)')} onChange={event => set('pace', event.target.value)} />
    </label>}
  </div>
}
