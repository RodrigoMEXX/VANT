import { fmtDate } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'

const measured = value => Number.isFinite(value) && value >= 0

// Values are closed/observed buckets from the existing performance projection.
// Missing buckets break paths; observed zero is an actual point, never an absence.
export default function PerformanceBars({ title, values, format, dates, variant = 'bars', tone = 'activity' }) {
  const available = values.filter(measured)
  const max = Math.max(1, ...available)
  const width = 240, height = 58, step = width / Math.max(1, values.length)
  const baseline = height - 2
  const points = values.map((value, index) => measured(value) ? {
    x: (index + .5) * step, y: baseline - value * (height - 5) / max, index,
  } : null)
  const runs = []
  for (const point of points) {
    if (!point) { if (runs.at(-1)?.length) runs.push([]); continue }
    if (!runs.length) runs.push([])
    runs.at(-1).push(point)
  }
  const coordinates = run => run.map(point => `${point.x},${point.y}`).join(' ')
  const isPath = variant === 'line' || variant === 'area'
  return <figure className="tr-performance-bars" data-chart-tone={tone} data-chart-variant={variant}>
    <figcaption><strong>{title}</strong><span>{available.length ? format(Math.max(...available)) : t('No recorded value')}</span></figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="tr-performance-axis" d={`M0,${height - 1}H${width}`} />
      {isPath ? <>
        {variant === 'area' && runs.filter(run => run.length > 1).map(run =>
          <polygon className="coach-chart-area" key={run[0].index} points={`${run[0].x},${baseline} ${coordinates(run)} ${run.at(-1).x},${baseline}`} />)}
        {runs.filter(run => run.length > 1).map(run => <polyline className="coach-chart-path" key={run[0].index}
          points={coordinates(run)} vectorEffect="non-scaling-stroke" />)}
        {points.filter(Boolean).map(point => <circle className="coach-chart-dot" key={point.index} cx={point.x} cy={point.y} r="2" vectorEffect="non-scaling-stroke" />)}
      </> : values.map((value, index) => {
        if (!measured(value)) return null
        if (value === 0) return <circle className="tr-performance-bar" key={index} cx={(index + 0.5) * step} cy={height - 3} r="2" />
        const bar = Math.max(1, value * (height - 5) / max)
        return <rect className="tr-performance-bar" key={index} x={index * step + step * 0.19}
          y={height - 2 - bar} width={step * 0.62} height={bar} rx="1" />
      })}
    </svg>
    <div className="tr-chart-labels" aria-hidden="true"><span>{format(0)}</span><span>{format(max)}</span></div>
    <div className="tr-chart-labels" aria-hidden="true"><span>{fmtDate(dates[0])}</span>
      <span>{fmtDate(dates.at(-1))}</span></div>
  </figure>
}
