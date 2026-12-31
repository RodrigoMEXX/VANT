import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import WorkoutMinutesWheel, { workoutMinutesLabel } from './WorkoutMinutesWheel.jsx'
import QuickEffortSlider from './QuickEffortSlider.jsx'
import { scores, gradient, descriptor, colorAt } from './session-rpe-scale.js'
import { Button } from './ui.jsx'
import { NOTE_MAX } from '../lib/history.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import './WorkoutFinishMetrics.css'

export const workoutMetricsMessage = () => t('Logging your effort and duration is part of training. Record both every time so you can measure your load, adjust your training, and get better results.')

export default function WorkoutFinishMetrics({ duration, initialNote = '', onSave, onCancel }) {
  const readMinutes = useRef(null)
  const [effort, setEffort] = useState(null)
  const [error, setError] = useState(false)
  const [note, setNote] = useState(typeof initialNote === 'string' ? initialNote : '')
  const noteRef = useRef(null)
  const noteFocus = useSheetKeyboard(noteRef, true, {reveal:true})
  return <form className="finish-metrics kb-lift" noValidate onSubmit={event => {
    event.preventDefault()
    const rpe = Number(effort)
    const length = readMinutes.current?.()
    if (effort == null || !Number.isInteger(rpe) || rpe < 0 || rpe > 10 ||
        !length) {
      setError(true)
      return
    }
    onSave(rpe, length, note.trim().slice(0, NOTE_MAX))
  }}>
    <div className="finish-intro">
      <div className="finish-step"><span>{t('Workout')} · 01/02</span><span className="finish-progress" aria-hidden="true"><i/><i/></span></div>
      <h3>{t('Log your session')}</h3>
      <p>{t('Record your effort and duration to measure your training load.')}</p>
    </div>
    <div className="finish-fields">
      <fieldset className="finish-rpe" data-nodrag="">
        <legend>{t('Session RPE')} <small>0–10</small></legend>
        <QuickEffortSlider levels={scores} initialPosition={null} keyboardStart={5}
          question={t('How hard was it?')} ends={[t('No effort'), t('Maximal effort')]}
          label={value=>value} description={value=>t(descriptor(value))}
          valueText={value=>t('{0} — {1}', value, t(descriptor(value)))} emptyLabel={t('Not rated yet')}
          colorAt={colorAt} gradient={gradient} ticks={scores} clickableTicks repeatable
          onPreview={setEffort} onCommit={value=>{setEffort(value);setError(false)}} />
      </fieldset>
      <div className="finish-duration">
        <div className="finish-labelrow"><strong>{t('Duration (minutes)')}</strong>
          {duration>=5 && duration<=300 && <small>{t('Suggested duration: {0}',workoutMinutesLabel(duration))}</small>}</div>
        <WorkoutMinutesWheel initialMinutes={duration} readRef={readMinutes} compact />
        <small className="muted">{t('Swipe to adjust the time you actually trained.')}</small>
      </div>
      <label className="finish-note">{t('Session note')} <small>{t('Optional')}</small>
        <textarea ref={noteRef} className="input" rows={2} maxLength={NOTE_MAX} value={note}
          onFocus={noteFocus} onChange={event => setNote(event.target.value)}
          placeholder={t('How the session went as a whole.')} />
      </label>
      {error && <p className="small" role="alert">{t('Select an RPE and a duration to save the workout.')}</p>}
    </div>
    <div className="finish-buttons">
      <Button type="submit" variant="primary">{t('Save workout')}</Button>
      <Button type="button" variant="ghost" onClick={onCancel}>{t('Back to workout')}</Button>
    </div>
  </form>
}
