import { useId, useState } from 'react'
import { t, dateLocale } from '../lib/i18n.js'
import { sessionRpeOf } from '../lib/session-rpe.js'
import { workoutMetricsMessage } from './WorkoutFinishMetrics.jsx'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import QuickEffortSlider from './QuickEffortSlider.jsx'
import './SessionRpe.css'

const scores = Array.from({ length: 11 }, (_, index) => index)
const gradient = ['var(--green)', 'var(--yellow)', 'var(--red)']
const descriptor = value => {
  if (value === 0) return 'No effort'
  if (value <= 2) return 'Light effort'
  if (value <= 5) return 'Moderate effort'
  if (value <= 7) return 'Hard effort'
  if (value <= 9) return 'Very hard effort'
  return 'Maximal effort'
}
const colorAt = value => value <= 2 ? gradient[0] : value <= 5 ? gradient[1] : value <= 7 ? 'var(--orange)' : gradient[2]

export default function SessionRpe({ rating, onSave, initialOpen = false, durationAction }) {
  const name = useId()
  const [open, setOpen] = useState(initialOpen)
  const saved = sessionRpeOf(rating)
  const close = () => setOpen(false)
  const save = value => {
    if (value !== saved?.value) onSave(value)
    close()
  }
  const ratingDetails = saved && <p>{t('{0} / 10', saved.value)} · {t(descriptor(saved.value))}
    <time dateTime={new Date(saved.recordedAt).toISOString()}>
      {new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(saved.recordedAt)}
    </time>
  </p>
  const editLabel = t(saved ? 'Edit session RPE' : 'Rate session effort')
  return <section className="session-rpe" aria-label={t('Session RPE')}>
    {durationAction ? <div className="session-metric-row">
      {durationAction}
      <button type="button" className="session-metric" aria-label={editLabel} aria-expanded={open}
        onClick={() => setOpen(value => !value)}>
        <span><Icon name="bolt" /> {t('Session RPE')}</span>
        <strong>{saved ? t('{0} / 10', saved.value) : '—'}</strong>
      </button>
    </div> : <>
      <h4>{t('Session RPE')}</h4>
      {ratingDetails}
      {!open && <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{editLabel}</Button>}
    </>}
    {open && <div className="session-rpe-editor">
        {durationAction && ratingDetails}
        <p>{t('How hard was the whole session?')} {workoutMetricsMessage()}</p>
        <QuickEffortSlider className="session-rpe-picker" levels={scores} initialPosition={null} keyboardStart={5}
          question={t('Effort from 0 to 10')} describedBy={name + '-help'}
          ends={[t('No effort'), t('Maximal effort')]} label={value => value} description={value => t(descriptor(value))}
          valueText={value => t('{0} — {1}', value, t(descriptor(value)))} emptyLabel={t('Not rated yet')}
          colorAt={colorAt} gradient={gradient} ticks={[0, 5, 10]} onCommit={save} onCancel={close} />
        <p id={name + '-help'}>{t('Release to save, or use the arrow keys and press Enter.')}</p>
        <Button type="button" size="sm" variant="ghost" onClick={close}>{t(initialOpen && !saved ? 'Skip rating' : 'Cancel')}</Button>
      </div>}
  </section>
}
