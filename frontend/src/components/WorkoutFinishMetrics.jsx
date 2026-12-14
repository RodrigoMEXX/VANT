import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import WorkoutMinutesWheel from './WorkoutMinutesWheel.jsx'
import { Button } from './ui.jsx'

export const workoutMetricsMessage = () => t('Logging your effort and duration is part of training. Record both every time so you can measure your load, adjust your training, and get better results.')

export default function WorkoutFinishMetrics({ duration, onSave, onCancel }) {
  const readMinutes = useRef(null)
  const [effort, setEffort] = useState('')
  const [error, setError] = useState(false)
  return <form noValidate onSubmit={event => {
    event.preventDefault()
    const rpe = Number(effort)
    const length = readMinutes.current?.()
    if (!effort || !Number.isInteger(rpe) || rpe < 0 || rpe > 10 ||
        !length) {
      setError(true)
      return
    }
    onSave(rpe, length)
  }}>
    <h3>{t('Log your session')}</h3>
    <p>{workoutMetricsMessage()}</p>
    <div style={{ display: 'grid', gap: 12, marginBlock: 16 }}>
      <label>
        {t('Session RPE (0–10)')}
        <select className="input" style={{ display: 'block', width: '100%' }} value={effort}
          required onChange={event => setEffort(event.target.value)}>
          <option value="">{t('Select effort')}</option>
          {Array.from({ length: 11 }, (_, value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <div>
        <strong>{t('Duration (minutes)')}</strong>
        <WorkoutMinutesWheel initialMinutes={duration} readRef={readMinutes} />
      </div>
      <small className="muted">{t('Enter the total time you actually trained. You can correct the suggested minutes.')}</small>
      {error && <p className="small" role="alert">{t('Select an RPE and a duration to save the workout.')}</p>}
    </div>
    <div className="row between">
      <Button type="button" variant="ghost" onClick={onCancel}>{t('Back to workout')}</Button>
      <Button type="submit" variant="primary">{t('Save workout')}</Button>
    </div>
  </form>
}
