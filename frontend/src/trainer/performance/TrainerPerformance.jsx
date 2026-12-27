import TrainerAdherence from './TrainerAdherence.jsx'
import TrainerTrainingLoad from './TrainerTrainingLoad.jsx'
import PerformanceBars from './PerformanceBars.jsx'
import { CoverageBar, ComparisonBars } from '../dashboard/CoachMetricVisuals.jsx'
import { CoachNumber, useCoachReveal } from '../dashboard/CoachMotion.jsx'
import TrainerReport from './TrainerReport.jsx'
import { shift, presetRange, periodOptions, validRange } from './performance-range.js'
import { useId, useState } from 'react'
import { Button, Segmented } from '../../components/ui.jsx'
import { fmtDate, fmtDateRange, fmtNum } from '../../lib/format.js'
import { exerciseNameFor, t } from '../../lib/i18n.js'
import { exOr } from '../../lib/exercises.js'
import { usePerformanceDate, usePerformanceResult } from './usePerformanceResult.js'

const durations = new Set(['durationSeconds', 'typicalDurationSeconds'])
const metricTone = key => durations.has(key) ? 'duration' : ['workSets', 'reps', 'strengthVolume'].includes(key) ? 'strength' : 'activity'
const metricLabels = {
  sessions: 'Sessions recorded', activeDays: 'Active days', frequencyPerWeek: 'Sessions per week',
  durationSeconds: 'Total duration', typicalDurationSeconds: 'Typical duration',
  workSets: 'Completed work sets', reps: 'Recorded repetitions', strengthVolume: 'Strength volume',
}
const number = value => value == null ? '—' : fmtNum(value, 2)
const duration = seconds => seconds == null ? '—' : seconds >= 3600
  ? t('{0} h', number(seconds / 3600)) : t('{0} min', number(seconds / 60))
const valueText = (key, value) => durations.has(key) ? duration(value)
  : key === 'strengthVolume' && value != null ? `${number(value)} kg·${t('reps')}` : number(value)
const signed = value => (value > 0 ? '+' : '') + number(value)
const signedValue = (key, value) => (value > 0 ? '+' : value < 0 ? '−' : '') + valueText(key, Math.abs(value))
const dateSpan = range => fmtDateRange(range.from, range.to)
const seriesValue = entry => typeof entry === 'number' ? entry : entry?.value ?? null

function sampleText(key, sample) {
  if (!sample.eligible || ['sessions', 'activeDays', 'frequencyPerWeek'].includes(key)) return null
  return t('{0} of {1} observations', number(sample.observed), number(sample.eligible))
}

const periodGroups = [
  { id: 'activity', title: 'Activity', keys: ['sessions', 'activeDays', 'frequencyPerWeek'] },
  { id: 'duration', title: 'Duration', keys: ['durationSeconds', 'typicalDurationSeconds'] },
  { id: 'strength', title: 'Strength', keys: ['strengthVolume', 'workSets', 'reps'] },
]

function MetricValue({ result, metricKey }) {
  const sample = result.summary[metricKey]
  const label = metricLabels[metricKey]
  return <div data-mosaic-metric={metricKey}>
    <dt>{t(label)}</dt><dd><CoachNumber value={sample.value} format={n => durations.has(metricKey)
      ? (sample.value >= 3600 ? t('{0} h', number(n / 3600)) : t('{0} min', number(n / 60)))
      : valueText(metricKey, n)} /></dd>
    {sample.value == null && <small>{t('No recorded value')}</small>}
    {sampleText(metricKey, sample) && <>
      <small>{sampleText(metricKey, sample)}</small>
      <CoverageBar tone={metricTone(metricKey)} numerator={sample.observed} denominator={sample.eligible} label={t(label)} />
    </>}
  </div>
}

function GroupComparison({ result, keys }) {
  const comparison = result.comparison
  const compared = keys.filter(key => comparison.metrics[key])
  if (!compared.length) return null
  return <details className="tr-performance-disclosure coach-group-comparison">
    <summary>{t('Previous period')}</summary>
    <dl>{compared.map(key => {
      const sample = result.summary[key], change = comparison.metrics[key], label = t(metricLabels[key])
      return <div key={key}><dt>{label}</dt>
        <dd>{comparison.status === 'available' && <ComparisonBars tone={metricTone(key)} current={sample.value} previous={change.previous}
          label={label + ' · ' + valueText(key, sample.value) + ' · ' + t('Previous: {0}', valueText(key, change.previous))} />}
          <div className="tr-period-change">
            {change.percent != null && <small className="tr-performance-comparison">{t('{0}% vs. previous period', signed(change.percent))}</small>}
            <small>{t('Previous: {0}', valueText(key, change.previous))}
              {change.delta != null && <> · {t('Change: {0}', signedValue(key, change.delta))}</>}</small>
          </div>
        </dd>
      </div>
    })}</dl>
  </details>
}

function Metrics({ result, onInspect }) {
  const comparison = result.comparison
  const timeline = Array.isArray(result.timeline) ? result.timeline : []
  const hasTrends = result.coverage.sessions > 0 && timeline.length > 0
  return <section className="tr-performance-section" data-performance-trends>
    <div className="tr-performance-section-head">
      <h3>{t('Period summary')}</h3>
      {comparison.status === 'available' && <p>{t('Compared with {0}', dateSpan(comparison.range))}</p>}
      {comparison.status === 'open-period' && <p>{t('Comparisons require closed periods.')}</p>}
      {['undated-records', 'insufficient', 'unavailable'].includes(comparison.status) && <p>{t('The previous period cannot be compared with this data.')}</p>}
    </div>
    <div className="coach-period-groups">
      {periodGroups.map(({ id, title, keys }) => {
        const key = keys[0]
        return <section className="coach-period-card trainer-team-card" data-period-group={id} key={id}>
          <h4>{t(title)}</h4>
          <dl className="coach-period-values">
            {keys.map(metricKey => <MetricValue key={metricKey} result={result} metricKey={metricKey} />)}
          </dl>
          {hasTrends && <PerformanceBars tone={metricTone(key)} variant={key === 'durationSeconds' ? 'line' : 'bars'}
            title={t('Week by week')} dates={[timeline[0].from, timeline.at(-1).to]}
            values={timeline.map(week => seriesValue(week[key]))} format={value => valueText(key, value)} />}
          <GroupComparison result={result} keys={keys} />
        </section>
      })}
    </div>
    {hasTrends && <details className="tr-performance-disclosure coach-weekly-details">
      <summary>{t('Weekly values and sessions')}</summary>
      <ul className="tr-performance-values">
        {timeline.map(week => <li key={week.from}>
          <button type="button" className="trainer-action" onClick={() => onInspect(week.from, week.to)}>{dateSpan(week)}</button>
          <span>{[t('{0} sessions', number(week.sessions)), duration(week.durationSeconds.value),
            valueText('strengthVolume', week.strengthVolume.value), week.open ? t('Open week') : !week.complete ? t('Partial week') : null].filter(Boolean).join(' · ')}</span>
        </li>)}
      </ul>
    </details>}
  </section>
}

const sideLabels = { L: 'Left side', R: 'Right side', single: 'Unilateral', bilateral: 'Bilateral' }
const loadLabels = { total: 'Total external load', 'per-limb': 'Load per limb', unknown: 'Load as entered' }

function ExerciseTrend({ result, onInspect }) {
  const [selected, setSelected] = useState('')
  const seriesId = useId()
  const group = result.exercises.find(item => item.id === selected) || result.exercises[0]
  const labelOf = item => {
    const builtIn = exOr(item.exerciseId)
    const name = builtIn.missing ? item.name : exerciseNameFor(builtIn)
    return [name, item.brand || (item.equipment && t(item.equipment)), t(sideLabels[item.side]),
      item.loadConvention === 'unknown' && t('Load as entered')].filter(Boolean).join(' · ')
  }
  const labels = result.exercises.map(labelOf)
  const counts = new Map()
  for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1)
  const seen = new Map()
  const options = result.exercises.map((item, index) => {
    const text = labels[index]
    const order = (seen.get(text) || 0) + 1
    seen.set(text, order)
    return { id: item.id, label: counts.get(text) > 1 ? `${text} · ${t('Variant {0}', order)}` : text }
  })
  const selectedLabel = options.find(item => item.id === group?.id)?.label
  return <section className="tr-performance-section" data-performance-exercise>
    <div className="tr-performance-section-head"><h3>{t('Exercise progression')}</h3></div>
    {!group ? <p className="muted small">{t('No comparable load records in this period.')}</p> : <>
      <label className="tr-performance-select" htmlFor={seriesId}>{t('Exercise and variant')}</label>
      <select id={seriesId} aria-describedby={seriesId + '-selected'} value={group.id} onChange={event => setSelected(event.target.value)}>
        {options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <p id={seriesId + '-selected'} className="tr-performance-selected-name">{selectedLabel}</p>
      <p className="tr-performance-legend"><span>{t(loadLabels[group.loadConvention])} · kg</span>
        {group.points.some(point => point.estimate) && <span>{t('Estimated 1RM / recorded single')} · kg</span>}</p>
      <ExerciseChart points={group.points} />
      <details className="tr-performance-disclosure">
        <summary>{t('Exercise values and sessions')}</summary>
        <ul className="tr-performance-values">
          {group.points.map(point => <li key={point.date}>
            <button type="button" className="trainer-action" onClick={() => onInspect(point.date, point.date)}>{fmtDate(point.date, true)}</button>
            <span>{point.loadKg == null ? '—' : `${number(point.loadKg)} kg`}
              {point.estimate && ` · ${t(point.estimate.kind === 'estimated' ? 'Estimated 1RM' : 'Recorded single')} ${number(point.estimate.kg)} kg · ${number(point.estimate.fromKg)} × ${number(point.estimate.reps)} · ${point.estimate.rir == null ? t('RIR not recorded') : 'RIR ' + number(point.estimate.rir)}`}
            </span>
          </li>)}
        </ul>
      </details>
    </>}
  </section>
}

function ExerciseChart({ points }) {
  const plot = { width: 420, height: 88, margin: 7 }
  const max = Math.max(1, ...points.flatMap(point => [point.loadKg ?? 0, point.estimate?.kg ?? 0]))
  const start = Date.parse(points[0].date)
  const timeSpan = Date.parse(points.at(-1).date) - start
  const xOf = point => timeSpan === 0 ? plot.width / 2
    : plot.margin + (plot.width - 2 * plot.margin) * (Date.parse(point.date) - start) / timeSpan
  const yOf = value => plot.height - plot.margin - (plot.height - 2 * plot.margin) * value / max
  return <figure className="tr-performance-exercise-figure">
    <figcaption className="tr-chart-labels"><span>{number(max)} kg</span><span>0 kg</span></figcaption>
    <svg className="tr-performance-line" viewBox={`0 0 ${plot.width} ${plot.height}`} preserveAspectRatio="none" aria-hidden="true">
    <path className="tr-performance-axis" d={`M0,${plot.height - plot.margin}H${plot.width}`} />
    {[['load', point => point.loadKg], ['estimate', point => point.estimate?.kg]].map(([key, get]) => {
      const values = points.filter(point => get(point) != null)
      return <g key={key} data-line={key}>
        <polyline points={values.map(point => `${xOf(point)},${yOf(get(point))}`).join(' ')} />
        {values.map(point => <circle key={point.date} cx={xOf(point)} cy={yOf(get(point))} r="2.5" />)}
      </g>
    })}
    </svg>
    <div className="tr-chart-labels"><span>{fmtDate(points[0].date)}</span><span>{fmtDate(points.at(-1).date)}</span></div>
  </figure>
}

function FormulaNotes({ version }) {
  return <details className="tr-performance-disclosure tr-performance-formulas">
    <summary>{t('How these metrics are calculated')} · v{version}</summary>
    <ul>
      <li>{t('Frequency uses recorded sessions divided by calendar days, multiplied by seven. Typical duration is the median of valid session durations.')}</li>
      <li>{t('Work sets exclude warm-ups. Each completed side counts once. Strength volume is known external load in kilograms multiplied by recorded reps.')}</li>
      <li>{t('Estimated 1RM uses Epley for 2–12 reps. A logged single is recorded load. RIR is shown where recorded and does not change the estimate.')}</li>
      <li>{t('Comparisons use the immediately preceding period of equal length and require sufficient observed data.')}</li>
    </ul>
  </details>
}

export default function TrainerPerformance({ athleteId, athlete, reportAthletes, reportGymId, showAdherence = true, onInspect }) {
  const [reportOpen, setReportOpen] = useState(false)
  const [period, setPeriod] = useState('28')
  const [custom, setCustom] = useState(null)
  const [formError, setFormError] = useState(false)
  const { today, attempt, retry } = usePerformanceDate()
  const until = shift(today, -1)
  const range = period === 'custom' ? custom : presetRange(today, period)
  const { key, current } = usePerformanceResult(athleteId, range, today, attempt)
  const submit = event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const start = String(form.get('from') || ''), end = String(form.get('to') || '')
    if (!validRange({ from: start, to: end }, today)) {
      setFormError(true)
      return
    }
    setFormError(false)
    setCustom({ from: start, to: end })
  }
  const result = current?.data
  const reveal = useCoachReveal(Boolean(result && result.coverage.status !== 'unavailable'), 'performance:' + athleteId + ':' + range?.from + ':' + range?.to)
  return <div className="tr-performance" data-coach-reveal={reveal}>
    <header className="tr-performance-header">
      <div><h3>{t('Performance')}</h3>
        <p>{range ? dateSpan(range) : t('Choose a date range.')}</p></div>
      <div className="tr-performance-actions">
        <Segmented value={period} onChange={setPeriod} options={periodOptions.map(item => ({ ...item, label: t(item.label) }))} />
        {athlete && <Button size="sm" variant="tinted" disabled={!range || current?.denied}
          onClick={() => setReportOpen(true)}>{t('Generate report')}</Button>}
      </div>
    </header>
    {reportOpen && athlete && <TrainerReport key={athleteId} athlete={athlete} athletes={reportAthletes}
      gymId={reportGymId} period={period} range={range} onClose={() => setReportOpen(false)} />}
    {period === 'custom' && <form className="tr-history-range" onSubmit={submit}>
      <label>{t('From date')}<input type="date" name="from" defaultValue={custom?.from || shift(today, -28)} max={today} required /></label>
      <label>{t('To date')}<input type="date" name="to" defaultValue={custom?.to || until} max={today} required /></label>
      <Button type="submit" size="sm" variant="tinted">{t('Apply range')}</Button>
      {formError && <p role="alert">{t('Choose up to 366 days, ending today or earlier.')}</p>}
    </form>}
    {range && !current && <p role="status" className="tr-empty">{t('Loading performance…')}</p>}
    {current?.error && <div className="tr-empty"><p role="alert">{current.error}</p>
      {!current.denied && <Button onClick={retry}>{t('Retry')}</Button>}</div>}
    {result?.coverage.status === 'unavailable' && <p className="tr-empty">{t('Workout history has not synced yet.')}</p>}
    {result && result.coverage.status !== 'unavailable' && <>
      {result.coverage.status === 'empty' && <p className="tr-empty">{t('No recorded workouts in this range.')}</p>}
      {result.coverage.status === 'partial' && <p className="tr-performance-coverage">{t('Partial coverage. Some records or fields could not be used.')}</p>}
      <Metrics result={result} onInspect={onInspect} />
      <div className="coach-performance-mosaic">
        <div className="coach-mosaic-stack" data-coach-stack="performance-analysis">
          {result.trainingLoad && <TrainerTrainingLoad key={key} model={result.trainingLoad}
            days={result.range.days} onInspect={onInspect} />}
        </div>
        <div className="coach-mosaic-stack" data-coach-stack="performance-adherence">
          <TrainerAdherence athleteId={athleteId} model={showAdherence ? result.adherence : undefined} onChanged={retry} />
        </div>
        {result.coverage.sessions > 0 && <div className="coach-mosaic-stack coach-exercise-wide" data-coach-stack="performance-detail">
          <ExerciseTrend result={result} onInspect={onInspect} />
        </div>}
      </div>
      <FormulaNotes version={result.version} />
    </>}
  </div>
}
