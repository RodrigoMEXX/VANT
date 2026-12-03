import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { effortColor } from '../lib/effort.js'
import { fmtNum } from '../lib/format.js'
import { QUICK_RIR_LEVELS, positionFor, positionAt, rirAt } from './QuickRIR.model.js'
import './QuickRIR.css'

// Mount with a key for the selected row. Parent owns persistence and completion.
// Pointer release is the only pointer commit, including a tap on the current stop.
const copy = ['4 or more reps possible', '3 more reps', '2 more reps', 'Only 1 more rep', 'Maybe half a rep more', 'No more reps · failure']
export default function QuickRIR({ value, onCommit, onCancel, onPreview }) {
  const [position, setPosition] = useState(() => positionFor(value))
  const current = useRef(position)
  const gesture = useRef(null)
  const committed = useRef(false)
  const track = useRef(null)
  const colors = QUICK_RIR_LEVELS.map(effortColor)
  const label = i => i === 0 ? '4+' : fmtNum(rirAt(i))
  const preview = i => {
    if (i == null || committed.current) return
    current.current = i
    setPosition(i)
    onPreview?.(rirAt(i))
  }
  const locate = e => {
    const rect = track.current?.getBoundingClientRect()
    return rect && positionAt(e.clientX, rect.left, rect.width)
  }
  const commit = i => {
    if (i == null || committed.current) return
    committed.current = true // prevents pointerup/click or key repeat double commits
    onCommit(rirAt(i))
  }
  const cancelGesture = () => {
    const g = gesture.current
    gesture.current = null
    if (g) preview(g.before)
  }
  return <div className="quick-rir" style={{ '--qr-color': colors[position], '--qr-gradient': `linear-gradient(90deg, ${colors.join(', ')})` }}>
    <div className="quick-rir__head">
      <span className="quick-rir__question">{t('How many reps were left?')}</span>
      <span className="quick-rir__answer" aria-live="polite"><span className="quick-rir__badge">{label(position)}</span><span>{t(copy[position])}</span></span>
    </div>
    <div className="quick-rir__ends"><span>{t('Easy')}</span><span>{t('Failure')}</span></div>
    <div className="quick-rir__slider" role="slider" tabIndex={0}
      aria-label={t('How many reps were left?')} aria-valuemin={0} aria-valuemax={5} aria-valuenow={position}
      aria-valuetext={`${label(position)} RIR — ${t(copy[position])}`}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || gesture.current || committed.current) return
        const i = locate(e)
        if (i == null) return
        e.preventDefault(); e.stopPropagation()
        gesture.current = { id: e.pointerId, before: current.current }
        e.currentTarget.setPointerCapture?.(e.pointerId)
        preview(i)
      }}
      onPointerMove={e => {
        if (gesture.current?.id !== e.pointerId) return
        e.stopPropagation(); preview(locate(e))
      }}
      onPointerUp={e => {
        if (gesture.current?.id !== e.pointerId) return
        e.preventDefault(); e.stopPropagation()
        gesture.current = null
        commit(locate(e) ?? current.current)
      }}
      onPointerCancel={e => { if (gesture.current?.id === e.pointerId) cancelGesture() }}
      onLostPointerCapture={e => { if (gesture.current?.id === e.pointerId) cancelGesture() }}
      onKeyDown={e => {
        const k = e.key
        if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel?.(); return }
        if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); commit(current.current); return }
        const dir = ['ArrowRight','ArrowUp'].includes(k) ? 1 : ['ArrowLeft','ArrowDown'].includes(k) ? -1 : 0
        if (dir || k === 'Home' || k === 'End') {
          e.preventDefault(); e.stopPropagation()
          preview(k === 'Home' ? 0 : k === 'End' ? 5 : Math.max(0, Math.min(5, current.current + dir)))
        }
      }}>
      <span ref={track} className="quick-rir__track" aria-hidden="true"><span className="quick-rir__thumb" style={{ left: `${position * 20}%` }} /></span>
    </div>
    <div className="quick-rir__ticks" aria-label={t('RIR')}>
      {QUICK_RIR_LEVELS.map((n, i) => <button type="button" key={n} style={{ color: colors[i] }}
        aria-label={`${label(i)} RIR — ${t(copy[i])}`} onClick={e => { e.stopPropagation(); commit(i) }}>{label(i)}</button>)}
    </div>
  </div>
}
