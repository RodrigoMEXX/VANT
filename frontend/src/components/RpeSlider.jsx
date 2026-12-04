import { useRef, useState } from 'react'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { Slider } from './ui.jsx'

const anchors = [
  [0, 'No exertion'], [1, 'Very light effort'], [2, 'Light effort'],
  [3, 'Moderate effort'], [5, 'Strong effort'], [7, 'Very strong effort'],
  [10, 'Extremely intense effort'],
]

export default function RpeSlider({ value, onChange, onEnd }) {
  const hint = anchors.find(([score]) => score === value)?.[1]
  const rating = value == null ? t('Not rated yet') : t('RPE {0}', fmtNum(value))
  const description = hint ? `${rating} · ${t(hint)}` : rating
  return <div className="rpe-slider">
    <div className="row between small"><span>{t('Borg-inspired effort')}</span><strong>{description}</strong></div>
    <Slider value={value ?? 0} min={0} max={10} step={0.5} onChange={onChange} onEnd={onEnd} ariaLabel="RPE" ariaValueText={description} />
    <div className="row between muted small" aria-hidden="true">
      <span>0 · {t('No exertion')}</span><span>5 · {t('Strong effort')}</span><span>10 · {t('Extremely intense effort')}</span>
    </div>
  </div>
}

export function InlineRpeSlider({ value, onCommit, onClose }) {
  const draft = useRef(value)
  const [shown, setShown] = useState(value)
  const change = next => { draft.current = next; setShown(next) }
  const commit = () => onCommit(draft.current ?? 0)

  return <div className="inline-rpe" data-swipe-ignore onKeyDown={event => {
    if (event.target.getAttribute('role') !== 'slider') return
    if (event.key === 'Escape') onClose()
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      commit()
    }
  }}>
    <RpeSlider value={shown} onChange={change} onEnd={event => {
      if (event.type === 'pointerup') commit()
      if (event.type === 'pointercancel') change(value)
    }} />
    {value != null && <button type="button" className="chip" onClick={() => onCommit(null)}>{t('Clear rating')}</button>}
  </div>
}
