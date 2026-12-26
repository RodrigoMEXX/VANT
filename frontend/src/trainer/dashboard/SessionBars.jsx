import { useState } from 'react'
import { fmtDate } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'

export default function SessionBars({ days, selected, onSelect, controls, closed = false }) {
  const [preview, setPreview] = useState(null)
  const peak = Math.max(1, ...days.map(day => day.count))
  const detail = days.find(day => day.date === preview) || days.find(day => day.date === selected)
  const sessionLabel = count => t(closed
    ? (count === 1 ? '{0} closed prescribed session' : '{0} closed prescribed sessions')
    : (count === 1 ? '{0} agenda session' : '{0} agenda sessions'), count)
  const completionLabel = count => count === null ? t('Completion unverified')
    : t(count === 1 ? '{0} verified completion' : '{0} verified completions', count)
  return <>
    <ul className="trainer-chart-legend">
      <li>{t(closed ? 'Closed prescribed sessions' : 'Agenda sessions')}</li>
      <li>{t('Verified completions')}</li>
    </ul>
    <div className="trainer-team-chart" role="group" aria-label={t(closed ? 'Adherence by date' : 'Agenda sessions by date')}
      onMouseLeave={() => setPreview(null)}>
      {days.map(({ date, count, completed }) => <button type="button" key={date} data-date={date}
        aria-pressed={date === selected} aria-controls={controls}
        aria-label={[fmtDate(date, true), sessionLabel(count), count > 0 && completionLabel(completed)].filter(Boolean).join(', ')}
        onClick={() => { onSelect(date); setPreview(null) }} onMouseEnter={() => setPreview(date)}
        onFocus={() => setPreview(date)} onBlur={() => setPreview(null)}>
        <span aria-hidden="true">{count}</span>
        <span className="trainer-chart-track" aria-hidden="true">
          <span style={{ height: `${count / peak * 100}%` }} />
          {completed !== null && <span className="trainer-chart-completed" style={{ height: `${completed / peak * 100}%` }} />}
        </span>
        <time dateTime={date} aria-hidden="true">{date.slice(-2)}</time>
      </button>)}
    </div>
    <p className="trainer-chart-detail" aria-live="polite">
      <time dateTime={detail.date}>{fmtDate(detail.date, true)}</time> · {sessionLabel(detail.count)}
      {detail.count > 0 && <> · {completionLabel(detail.completed)}</>}
    </p>
  </>
}
