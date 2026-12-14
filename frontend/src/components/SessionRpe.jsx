import { useId, useState } from 'react'
import { t, dateLocale } from '../lib/i18n.js'
import { sessionRpeOf } from '../lib/session-rpe.js'
import { workoutMetricsMessage } from './WorkoutFinishMetrics.jsx'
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

export default function SessionRpe({ rating, onSave, initialOpen = false }) {
  const name = useId()
  const [open, setOpen] = useState(initialOpen)
  const saved = sessionRpeOf(rating)
  const close = () => setOpen(false)
  const save = value => {
    if (value !== saved?.value) onSave(value)
    close()
  }
  return <section className="session-rpe" aria-labelledby={name + '-title'}>
    <h4 id={name + '-title'}>{t('Session RPE')}</h4>
    {saved && <p>{t('{0} / 10', saved.value)} · {t(descriptor(saved.value))} <time dateTime={new Date(saved.recordedAt).toISOString()}>
      {new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(saved.recordedAt)}
    </time></p>}
    {!open ? <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{t(saved ? 'Edit session RPE' : 'Rate session effort')}</Button>
      : <>
        <p>{t('How hard was the whole session?')} {workoutMetricsMessage()}</p>
        <QuickEffortSlider className="session-rpe-picker" levels={scores} initialPosition={null} keyboardStart={5}
          question={t('Effort from 0 to 10')} describedBy={name + '-help'}
          ends={[t('No effort'), t('Maximal effort')]} label={value => value} description={value => t(descriptor(value))}
          valueText={value => t('{0} — {1}', value, t(descriptor(value)))} emptyLabel={t('Not rated yet')}
          colorAt={colorAt} gradient={gradient} ticks={[0, 5, 10]} onCommit={save} onCancel={close} />
        <p id={name + '-help'}>{t('Release to save, or use the arrow keys and press Enter.')}</p>
        <Button type="button" size="sm" variant="ghost" onClick={close}>{t(initialOpen && !saved ? 'Skip rating' : 'Cancel')}</Button>
      </>}
  </section>
}
