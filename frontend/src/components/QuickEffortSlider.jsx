import { useRef, useState } from 'react'
import { positionAt } from './QuickRIR.model.js'
import './QuickRIR.css'

// Ordinal stops let the shared gesture work for a descending RIR scale or an ascending RPE scale.
// A null initial position is a preview with no selection. Enter and release commit only a stop.
export default function QuickEffortSlider({
  levels, initialPosition, keyboardStart = 0, question, describedBy, ends, label, description,
  valueText, emptyLabel, colorAt, gradient, ticks, ticksLabel, clickableTicks = false,
  className, onCommit, onCancel, onPreview, repeatable = false,
}) {
  const last = levels.length - 1
  const [position, setPosition] = useState(initialPosition)
  const current = useRef(position)
  const gesture = useRef(null)
  const committed = useRef(false)
  const track = useRef(null)
  const preview = i => {
    if (!repeatable && committed.current) return
    current.current = i
    setPosition(i)
    if (i != null || repeatable) onPreview?.(i == null ? null : levels[i])
  }
  const locate = e => {
    const rect = track.current?.getBoundingClientRect()
    return rect && positionAt(e.clientX, rect.left, rect.width, last)
  }
  const commit = i => {
    if (i == null || (!repeatable && committed.current)) return
    if (repeatable) { preview(i); onCommit(levels[i]); return }
    committed.current = true // prevents pointerup/click or key repeat double commits
    onCommit(levels[i])
  }
  const cancelGesture = () => {
    const g = gesture.current
    gesture.current = null
    if (g) preview(g.before)
  }
  return <div className={className ? `quick-rir ${className}` : 'quick-rir'}
    style={{ '--qr-color': position == null ? undefined : colorAt(position), '--qr-gradient': `linear-gradient(90deg, ${gradient.join(', ')})` }}>
    <div className="quick-rir__head">
      <span className="quick-rir__question">{question}</span>
      <span className="quick-rir__answer" aria-live="polite"><span className="quick-rir__badge" hidden={position == null}>{position == null ? null : label(position)}</span><span>{position == null ? emptyLabel : description(position)}</span></span>
    </div>
    <div className="quick-rir__ends"><span>{ends[0]}</span><span>{ends[1]}</span></div>
    <div className="quick-rir__slider" role="slider" tabIndex={0}
      aria-label={question} aria-describedby={describedBy} aria-valuemin={0} aria-valuemax={last} aria-valuenow={position ?? keyboardStart}
      aria-valuetext={position == null ? emptyLabel : valueText(position)}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || gesture.current || (!repeatable && committed.current)) return
        const i = locate(e)
        if (i == null) return
        e.preventDefault(); e.stopPropagation()
        gesture.current = { id: e.pointerId, before: current.current }
        e.currentTarget.setPointerCapture?.(e.pointerId)
        preview(i)
      }}
      onPointerMove={e => {
        if (gesture.current?.id !== e.pointerId) return
        e.stopPropagation()
        const i = locate(e)
        if (i != null) preview(i)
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
          preview(k === 'Home' ? 0 : k === 'End' ? last : Math.max(0, Math.min(last, (current.current ?? keyboardStart) + dir)))
        }
      }}>
      <span ref={track} className="quick-rir__track" aria-hidden="true">{position != null && <span className="quick-rir__thumb" style={{ left: `${position / last * 100}%` }} />}</span>
    </div>
    {ticks && <div className="quick-rir__ticks" aria-label={ticksLabel} aria-hidden={!clickableTicks || undefined}>
      {ticks.map(i => clickableTicks ? <button type="button" key={i} style={{ color: colorAt(i) }}
        aria-label={valueText(i)} aria-pressed={repeatable ? position === i : undefined} data-effort-tick={repeatable ? i : undefined} onClick={e => { e.stopPropagation(); commit(i) }}>{label(i)}</button>
        : <span key={i}>{label(i)}</span>)}
    </div>}
  </div>
}
