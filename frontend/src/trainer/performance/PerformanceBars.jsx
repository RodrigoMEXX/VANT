import { fmtDate } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'

export default function PerformanceBars({ title, values, format, dates }) {
  const available = values.filter(value => value != null)
  const max = Math.max(1, ...available)
  const width = 240, height = 58, step = width / Math.max(1, values.length)
  return <figure className="tr-performance-bars">
    <figcaption><strong>{title}</strong><span>{available.length ? format(Math.max(...available)) : t('No recorded value')}</span></figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="tr-performance-axis" d={`M0,${height - 1}H${width}`} />
      {values.map((value, index) => {
        if (value == null) return null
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
