import { fmtDate, fmtDateRange, fmtNum } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { Button } from '../../components/ui.jsx'
import { CoverageBar, MetricSeries } from '../dashboard/CoachMetricVisuals.jsx'
import { CoachNumber } from '../dashboard/CoachMotion.jsx'

const has = value => Number.isFinite(value) && value >= 0
const num = value => has(value) ? fmtNum(value, 2) : '—'
const minutes = seconds => has(seconds) ? t('{0} min', num(seconds / 60)) : '—'
const load = value => has(value) ? t('{0} AU', num(value)) : '—'
const metricTone = { sessions: 'activity', durationSeconds: 'duration', workSets: 'strength', strengthVolume: 'strength' }
const volume = value => has(value) ? `${num(value)} kg·${t('reps')}` : '—'
const metrics = [
  ['sessions', 'Sessions recorded', num], ['durationSeconds', 'Total duration', minutes],
  ['workSets', 'Completed work sets', num], ['strengthVolume', 'Strength volume', volume],
]

// This is a read-only view of the same scoped performance response already used for the
// adherence card. No requests, derivation of training load, or alternate permissions.
export default function ProfilePerformanceCards({ result, onOpen, reveal }) {
  if (!['available', 'empty', 'partial'].includes(result?.coverage?.status)) return null
  const summary = result.summary || {}
  const measured = metrics.filter(([key]) => summary[key] && has(summary[key].value))
  const model = result.trainingLoad
  const range = result.range
  if (!measured.length && !model) return null
  return <section className="trainer-team-card coach-profile-period" data-profile-period data-coach-reveal={reveal}>
    <header className="trainer-panel-heading"><h3>{t('Period summary')}</h3>
      <span className="trainer-team-note">{fmtDateRange(range.from, range.to)}</span>
    </header>
    {measured.length > 0 && <section className="coach-profile-performance" data-profile-performance-summary>
      <dl className="coach-profile-stat-grid">
        {metrics.map(([key, label, format]) => {
          const sample = summary[key]
          return <div key={key}><dt>{t(label)}</dt><dd><CoachNumber value={sample?.value} format={format} /></dd>
            {has(sample?.observed) && has(sample?.eligible) && sample.eligible > 0
              && <small>{t('{0} of {1} observations', sample.observed, sample.eligible)}</small>}
            <CoverageBar tone={metricTone[key]} numerator={sample?.observed} denominator={sample?.eligible} label={t(label)} />
          </div>
        })}
      </dl>
      {result.coverage.status === 'partial' && <p className="trainer-team-note">{t('Partial coverage. Some records or fields could not be used.')}</p>}
    </section>}
    {model && <section className="coach-profile-load" data-profile-training-load>
      <header className="trainer-panel-heading"><h3>{t('Training load')}</h3></header>
      <p className="trainer-team-note">{t(model.status === 'subtotal' || model.unmeasuredActivities ? 'Observed load subtotal' : 'Accumulated internal load')}</p>
      <strong className="trainer-profile-metric"><CoachNumber value={model.observed > 0 ? model.load : null} format={load} /></strong>
      {has(model.observed) && has(model.recorded) && <p className="trainer-team-note">{t('{0} of {1} sessions with measurable load', model.observed, model.recorded)}</p>}
      {model.observed > 0 && Array.isArray(model.daily) && <MetricSeries label={t('Internal load over time')} tone="load"
        points={model.daily.map(day => ({ key: day.from, label: fmtDate(day.from, true),
          shortLabel: day.from.slice(-2), value: day.load, missingLabel: day.status === 'empty' ? 'No sessions in this range to assess.' : 'No recorded value' }))} format={load} />}
      {model.recorded === 0 && <p className="trainer-team-note">{t('No sessions in this range to assess.')}</p>}
      {model.recorded > 0 && model.observed === 0 && <p className="trainer-team-note">{t('Load requires both an effort rating and a valid duration.')}</p>}
      {model.unmeasuredActivities && <p className="trainer-team-note">{t('Some activities have no comparable training load and are excluded.')}</p>}
      {model.undated > 0 && <p className="trainer-team-note">{t('Undated workouts limit coverage.')}</p>}
    </section>}
    <Button variant="plain" size="sm" onClick={onOpen}>{t('Performance')}</Button>
  </section>
}
