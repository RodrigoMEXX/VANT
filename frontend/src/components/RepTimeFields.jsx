import { t } from '../lib/i18n.js'
import { useEffect, useRef, useState } from 'react'

const parseTime = (raw, kind) => {
  const value = String(raw || '').trim()
  if (!value) return null
  const parts = value.split(':')
  if (kind === 'sprint') {
    if (parts.length !== 2 || !/^\d{1,2}$/.test(parts[0]) || !/^\d{1,2}(?:\.\d{1,2})?$/.test(parts[1])) return null
    const seconds = Number(parts[0]) + Number(parts[1]) / 100
    return seconds > 0 && seconds <= 99.99 ? Math.round(seconds * 100) / 100 : null
  }
  if (parts.length !== 3 || !/^\d{1,2}$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1]) || !/^\d{1,2}(?:\.\d{1,2})?$/.test(parts[2])) return null
  const hours = Number(parts[0]), minutes = Number(parts[1]), seconds = Number(parts[2])
  if (minutes > 59 || seconds > 59.99) return null
  const total = hours * 3600 + minutes * 60 + seconds
  return total > 0 ? Math.round(total * 100) / 100 : null
}

const formatTime = (seconds, kind) => {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0) return ''
  const total = Math.round(Number(seconds) * 100)
  const centiseconds = total % 100
  const whole = Math.floor(total / 100)
  if (kind === 'sprint') return `${whole}.${String(centiseconds).padStart(2, '0')}`
  const hh = Math.floor(whole / 3600)
  const mm = Math.floor((whole % 3600) / 60)
  const ss = whole % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`
}

export default function RepTimeFields({ count, metres, values = [], onChange, disabled, kind = 'running', checked = false }) {
  const reps = Math.max(1, Math.min(999, Math.round(Number(count) || 1)))
  const inputRefs = useRef([])
  const [drafts, setDrafts] = useState({})
  const sprint = kind === 'sprint'
  useEffect(() => { setDrafts({}) }, [values, kind, checked])
  return <div className={'rep-time-fields' + (checked ? ' rep-time-checked' : '')} role="group" aria-label={t('Time per repetition')}>
    {Array.from({ length: reps }, (_, index) => {
      const label = sprint ? t('Rep {0}', index + 1) : t('Rep {0} · {1} m', index + 1, metres || '–')
      const display = formatTime(values[index], kind)
      const draft = drafts[index] ?? display
      const save = () => {
        const parsed = parseTime(draft, kind)
        if (parsed == null) {
          setDrafts(current => ({ ...current, [index]: display }))
          return
        }
        const next = Array.from(values)
        next[index] = parsed
        onChange(next)
        setDrafts(current => { const updated = { ...current }; delete updated[index]; return updated })
      }
      return <div className="rep-time-row" key={index}>
        <span className="rep-time-label">{label}</span>
        {checked ? <label className="rep-time-input">
          <input ref={el => { inputRefs.current[index] = el }} type="text" inputMode="decimal"
            autoComplete="off" placeholder={sprint ? '00.00' : '00:00:00.00'}
            aria-label={t('Time for {0}', label)} value={draft} disabled={disabled}
            enterKeyHint="done" onChange={event => setDrafts(current => ({ ...current, [index]: event.target.value }))}
            onBlur={save} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save(); event.currentTarget.blur() } }} />
          <button type="button" className="rep-time-save" aria-label={t('Save time')} disabled={disabled}
            onMouseDown={event => event.preventDefault()} onClick={() => { save(); inputRefs.current[index]?.blur() }}>{t('Done')}</button>
          <span>{sprint ? t('ss.ms') : t('hh:mm:ss.ms')}</span>
        </label> : <span className="rep-time-prompt">{t('Check the circle to record the time')}</span>}
      </div>
    })}
  </div>
}
