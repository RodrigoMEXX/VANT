import { useState } from 'react'
import { Button, Segmented } from '../../components/ui.jsx'
import { dateLocale, t } from '../../lib/i18n.js'
import { fmtDate, fmtDateRange, fmtNum, fmtClock } from '../../lib/format.js'
import PerformanceBars from './PerformanceBars.jsx'
import { CoachNumber } from '../dashboard/CoachMotion.jsx'

const modalityLabels = { strength: 'Strength', cardio: 'Cardio', mixed: 'Mixed session', unknown: 'Unknown modality' }
const num = value => value == null ? '—' : fmtNum(value, 2)
const load = value => value == null ? '—' : t('{0} AU', num(value))
const dateSpan = row => row.from === row.to ? fmtDate(row.from) : fmtDateRange(row.from, row.to)
const clock = value => value == null ? '' : fmtClock(value)
const samples = model => t('{0} of {1} sessions with measurable load', model.observed, model.recorded)

function SourceSessions({ bucket, sessions, onInspect }) {
  const records = sessions.filter(row => row.date >= bucket.from && row.date <= bucket.to)
  return <ul className="tr-load-sources">
    {records.map(row => <li key={row.historyKey}>
      <div><strong>{row.name || t('Workout')}</strong>
        <div className="small muted">{[fmtDate(row.date), clock(row.start),
          row.partial ? t('Partial workout') : null].filter(Boolean).join(' · ')}</div></div>
      <div className="small">{row.sessionTrainingLoad == null ? t(row.rpe == null ? 'Effort not reported' : 'Duration unavailable')
        : t('{0} min × RPE {1} = {2}', num(row.durationSeconds / 60), row.rpe, load(row.sessionTrainingLoad))}
        {row.sessionTrainingLoad == null && row.rpe != null && <div>{t('Session RPE')} {row.rpe} / 10</div>}
        {row.recordedAt != null && <div className="muted">{t('Athlete self-report')} · <time dateTime={new Date(row.recordedAt).toISOString()}>
          {new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(row.recordedAt)}
        </time></div>}
        {onInspect && <button type="button" className="trainer-action" onClick={() => onInspect(row.date, row.date)}>{t('Open day in history')}</button>}
      </div>
    </li>)}
  </ul>
}

export default function TrainerTrainingLoad({ model, days, onInspect }) {
  const [interval, setInterval] = useState(days <= 14 ? 'daily' : 'weekly')
  const [selected, setSelected] = useState('')
  const timeline = model[interval]
  const labels = [{ value: 'daily', label: t('Daily') }, { value: 'weekly', label: t('Weekly') }]
  const knownModalities = model.modalities.filter(row => row.id !== 'unknown' && row.observed > 0)
  const comparison = model.comparison
  return <section className="tr-performance-section tr-training-load" aria-label={t('Training load')}>
    <div className="tr-performance-section-head">
      <h3>{t('Training load')}</h3>
      <p>{t('Internal load uses recorded minutes × athlete-reported Session RPE.')}</p>
    </div>
    <dl className="tr-performance-metrics">
      <div><dt>{t(model.status === 'subtotal' || model.unmeasuredActivities ? 'Observed load subtotal' : 'Accumulated internal load')}</dt>
        <dd><CoachNumber value={model.load} format={load} /></dd>
        {model.load == null && <small>{t('No recorded value')}</small>}
        <small>{samples(model)}</small>
        {model.undated > 0 && <small>{t('Undated workouts limit coverage.')}</small>}
        {comparison.status === 'available' && <small>{t('Previous: {0}', load(comparison.previous))} · {t('Change: {0}', load(comparison.delta))}</small>}
        {comparison.status !== 'available' && <small>{t('Training load needs two closed periods with full coverage for comparison.')}</small>}
      </div>
      <div><dt>{t('Average Session RPE (arithmetic mean)')}</dt>
        <dd><CoachNumber value={model.averageRpe} format={n => t('{0} / 10', num(n))} /></dd>
        <small>{t('{0} of {1} sessions rated', model.evaluated, model.recorded)}</small>
      </div>
    </dl>
    {model.unmeasuredActivities && <p className="small muted">{t('Some activities have no comparable training load and are excluded.')}</p>}
    {model.origins && <dl className="tr-performance-metrics">
      {[['prescribed', 'Prescribed workouts'], ['additional', 'Complementary training'], ['unclassified', 'Unclassified workouts']].map(([key, label]) => {
        const row = model.origins[key]
        return row && <div key={key}><dt>{t(label)}</dt><dd>{load(row.load)}</dd><small>{samples(row)}</small></div>
      })}
    </dl>}
    {model.recorded === 0 && <p className="small muted">{t('No sessions in this range to assess.')}</p>}
    {model.recorded > 0 && model.observed === 0 && <p className="small muted">{t('Load requires both an effort rating and a valid duration.')}</p>}
    {model.observed > 0 && timeline.length > 0 && <div className="tr-load-trend">
      <Segmented value={interval} options={labels} onChange={value => { setInterval(value); setSelected('') }} />
      <PerformanceBars tone="load" variant="area" title={t('Internal load over time')} values={timeline.map(row => row.load)} format={load}
        dates={[timeline[0].from, timeline.at(-1).to]} />
    </div>}
    {knownModalities.length > 0 && <details className="tr-performance-disclosure">
      <summary>{t('Load by modality')}</summary>
      <ul className="tr-performance-values">{model.modalities.filter(row => row.observed > 0).map(row => <li key={row.id}>
        <strong>{t(modalityLabels[row.id] || 'Unknown modality')}</strong>
        <span>{load(row.load)} · {samples(row)}</span>
      </li>)}</ul>
    </details>}
    {model.recorded > 0 && <details className="tr-performance-disclosure">
      <summary>{t('Training load values and source sessions')}</summary>
      {timeline.filter(row => row.recorded > 0).map(row => <div className="tr-load-bucket" key={row.from}>
        <Button size="sm" variant="ghost" aria-expanded={selected === row.from}
          onClick={() => setSelected(selected === row.from ? '' : row.from)}>
          {dateSpan(row)} · {load(row.load)} · {samples(row)}
        </Button>
        {selected === row.from && <SourceSessions bucket={row} sessions={model.sessions} onInspect={onInspect} />}
      </div>)}
    </details>}
  </section>
}
