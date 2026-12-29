import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import WorkoutMinutesWheel from './WorkoutMinutesWheel.jsx'
import { Button } from './ui.jsx'
import { NOTE_MAX } from '../lib/history.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import './WorkoutFinishMetrics.css'

export const workoutMetricsMessage = () => t('Logging your effort and duration is part of training. Record both every time so you can measure your load, adjust your training, and get better results.')

export default function WorkoutFinishMetrics({ duration, initialNote = '', onSave, onCancel }) {
  const readMinutes = useRef(null)
  const [effort, setEffort] = useState('')
  const [error, setError] = useState(false)
  const [note, setNote] = useState(typeof initialNote === 'string' ? initialNote : '')
  const noteRef = useRef(null)
  const noteFocus = useSheetKeyboard(noteRef)
  return <form className="finish-metrics" noValidate onSubmit={event => {
    event.preventDefault()
    const rpe = Number(effort)
    const length = readMinutes.current?.()
    if (!effort || !Number.isInteger(rpe) || rpe < 0 || rpe > 10 ||
        !length) {
      setError(true)
      return
    }
    onSave(rpe, length, note.trim().slice(0, NOTE_MAX))
  }}>
    <h3>{t('Log your session')}</h3>
    <p>{workoutMetricsMessage()}</p>
    <div style={{ display: 'grid', gap: 12, marginBlock: 16 }}>
      <fieldset className="finish-rpe">
        <legend>{t('Session RPE (0–10)')}</legend>
        <div className="finish-rpe-scale">
          {Array.from({ length: 11 }, (_, value) => <label key={value}>
            <input type="radio" name="finish-rpe" value={value} checked={effort === String(value)}
              onChange={event => setEffort(event.target.value)} />
            <span>{value}</span>
          </label>)}
        </div>
        <div className="finish-rpe-ends"><span>{t('No effort')}</span><span>{t('Maximal effort')}</span></div>
      </fieldset>
      <div>
        <strong>{t('Duration (minutes)')}</strong>
        <WorkoutMinutesWheel initialMinutes={duration} readRef={readMinutes} />
      </div>
      <small className="muted">{t('Enter the total time you actually trained. You can correct the suggested minutes.')}</small>
      <label className="finish-note">{t('Session note')}
        <textarea ref={noteRef} className="input" rows={2} maxLength={NOTE_MAX} value={note}
          onFocus={noteFocus} onChange={event => setNote(event.target.value)}
          placeholder={t('How the session went as a whole.')} />
      </label>
      {error && <p className="small" role="alert">{t('Select an RPE and a duration to save the workout.')}</p>}
    </div>
    <div className="row between">
      <Button type="button" variant="ghost" onClick={onCancel}>{t('Back to workout')}</Button>
      <Button type="submit" variant="primary">{t('Save workout')}</Button>
    </div>
  </form>
}
