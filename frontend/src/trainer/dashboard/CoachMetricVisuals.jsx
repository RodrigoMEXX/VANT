import { useState } from 'react'
import { t } from '../../lib/i18n.js'

const valid = value => Number.isFinite(value) && value >= 0

// A visual encoding of already authorized, observed counts. Never invent coverage.
export function CoverageBar({ numerator, denominator, label, tone = 'activity' }) {
  if (!valid(numerator) || !valid(denominator) || denominator === 0 || numerator > denominator) return null
  return <div className="coach-metric-meter" data-chart-tone={tone} role="meter" aria-label={label}
    aria-valuemin={0} aria-valuemax={denominator} aria-valuenow={numerator}
    aria-valuetext={t('{0} / {1}', numerator, denominator)}>
    <span aria-hidden="true" style={{ width: `${numerator / denominator * 100}%` }} />
  </div>
}

// Dates and values come from the existing projection, with null distinct from observed zero.
// The focus/hover detail also supplies a readable alternative to the graphical marks.
export function MetricSeries({ points = [], label, format, maximum, tone = 'activity', variant = 'bars' }) {
  const [selected, setSelected] = useState(null)
  const validPoints = points.filter(point => valid(point.value))
  const ceiling = Math.max(1, ...validPoints.map(point => point.value), valid(maximum) ? maximum : 1)
  const active = points.find(point => point.key === selected) || points.at(-1)
  const describe = point => point.label + ' · ' + (valid(point.value) ? format(point.value) : t(point.missingLabel || 'Unavailable'))
  if (!points.length || !validPoints.length) return <p className="coach-metric-empty">{t('No recorded value')}</p>
  return <div className="coach-series" data-chart-tone={tone} data-chart-variant={variant}>
    <div className="coach-series-bars" role="group" aria-label={label}
      style={{ '--coach-points': Math.max(1, points.length) }}>
      {points.map(point => <button type="button" key={point.key} aria-pressed={active?.key === point.key}
        aria-label={describe(point)} onFocus={() => setSelected(point.key)} onMouseEnter={() => setSelected(point.key)}
        onClick={() => setSelected(point.key)}>
        <span className="coach-series-track" aria-hidden="true">
          {valid(point.value)
            ? <span className={'coach-series-fill' + (point.value === 0 ? ' is-zero' : '')} style={{ height: `${point.value / ceiling * 100}%` }} />
            : <span className="coach-series-missing" data-missing />}
        </span>
        <span className="coach-series-label" aria-hidden="true">{point.shortLabel || point.label}</span>
      </button>)}
    </div>
    <p className="coach-series-detail" aria-live="polite">{active ? describe(active) : ''}</p>
  </div>
}

export function ComparisonBars({ current, previous, label, tone = 'activity' }) {
  if (!valid(current) || !valid(previous)) return null
  const max = Math.max(1, current, valid(previous) ? previous : 0)
  return <div role="img" aria-label={label} className="coach-comparison-bars" data-chart-tone={tone}>
    <div><small>{t('Previous')}</small><span className="coach-comparison-track"><i className="coach-comparison-previous" style={{ width: `${previous / max * 100}%` }} /></span></div>
    <div><small>{t('Current')}</small><span className="coach-comparison-track"><i className="coach-comparison-current" style={{ width: `${current / max * 100}%` }} /></span></div>
  </div>
}

// Time-proportional evolution for recorded dates; the accessible range input
// reveals the exact observation and avoids inventing any intermediate samples.
export function MetricLine({ points = [], label, format, tone = 'weight' }) {
  const [selected, setSelected] = useState(null)
  const actual = points.filter(point => valid(point.value) && Number.isFinite(Date.parse(point.key)))
    .sort((a, b) => Date.parse(a.key) - Date.parse(b.key))
  if (actual.length < 2) return null
  const selectedIndex = actual.findIndex(point => point.key === selected)
  const index = selectedIndex < 0 ? actual.length - 1 : selectedIndex
  const lo = Math.min(...actual.map(point => point.value))
  const hi = Math.max(...actual.map(point => point.value))
  const from = Date.parse(actual[0].key), to = Date.parse(actual.at(-1).key)
  const coords = actual.map(point => ({
    x: 5 + (Date.parse(point.key) - from) / Math.max(1, to - from) * 90,
    y: hi === lo ? 24 : 42 - (point.value - lo) / (hi - lo) * 36,
  }))
  const point = coords[index]
  const choose = event => {
    const chosen = actual[Number(event.currentTarget.value)]
    if (chosen) setSelected(chosen.key)
  }
  return <div className="coach-metric-line" data-chart-tone={tone}>
    <svg viewBox="0 0 100 48" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={coords.map(point => point.x + ',' + point.y).join(' ')} vectorEffect="non-scaling-stroke" />
      <circle cx={point.x} cy={point.y} r="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
    <input type="range" min="0" max={actual.length - 1} step="1" value={index} aria-label={label}
      aria-valuetext={actual[index].label + ' · ' + format(actual[index].value)}
      onInput={choose} onChange={choose} />
    <p className="coach-series-detail" aria-live="polite">{actual[index].label} · {format(actual[index].value)}</p>
  </div>
}
