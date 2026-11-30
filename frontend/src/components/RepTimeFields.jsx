import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'

const partsOf = (value, kind) => {
  const total = Math.max(0, Math.round((Number(value) || 0) * 100))
  return { minutes: String(Math.floor(total / 6000)),
    seconds: String(kind === 'sprint' ? Math.floor(total / 100) : Math.floor(total / 100) % 60), cents: String(total % 100).padStart(2, '0') }
}

function TimeEntry({ value, kind, label, onSave, disabled }) {
  const [parts, setParts] = useState(() => partsOf(value, kind))
  const [error, setError] = useState(false)
  const container = useRef(null)
  useEffect(() => { if (!container.current?.contains(document.activeElement)) setParts(partsOf(value, kind)) }, [value, kind])
  const sprint = kind === 'sprint'
  const fields = sprint
    ? [['seconds', t('Seconds'), 'seg'], ['cents', t('Hundredths'), 'centés.']]
    : [['minutes', t('Minutes'), 'min'], ['seconds', t('Seconds'), 'seg'], ['cents', t('Hundredths'), 'centés.']]
  const save = nextParts => {
    const { minutes, seconds, cents } = nextParts
    if ((!sprint && Number(seconds) > 59) || Number(cents) > 99) {
      setError(true)
      return
    }
    const total = (sprint ? 0 : Number(minutes) * 60) + Number(seconds) + Number(cents) / 100
    setError(false)
    onSave(total)
  }
  return <div ref={container} className="rep-time-entry" aria-label={label}>
    <div className="rep-time-input">
      {fields.map(([key, name, short]) => <label className="rep-time-unit" key={key}>
        <span>{short}</span>
        <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={key === 'minutes' ? 5 : 2} aria-label={name}
          value={parts[key]} disabled={disabled}
          onFocus={event => event.target.select()}
          onBlur={() => { if (!error) setParts(partsOf(value, kind)) }}
          onChange={event => { const next = { ...parts, [key]: event.target.value.replace(/\D/g, '').slice(0, key === 'minutes' ? 5 : 2) }; setParts(next); save(next) }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save(parts); event.currentTarget.blur() } }} />
      </label>)}
    </div>
    {error && <span className="rep-time-error" role="alert">{t('Seconds must be below 60.')}</span>}
  </div>
}

export default function RepTimeFields({ count, metres, values, onChange, disabled, kind = 'running', checked = false }) {
  const times = Array.isArray(values) ? values : []
  const reps = Math.max(1, Math.min(999, Math.round(Number(count) || 1)))
  return <div className="rep-time-fields" role="group" aria-label={t('Time per repetition')}>
    {Array.from({ length: reps }, (_, index) => {
      const label = t('Rep {0} · {1} m', index + 1, metres || '–')
      return <div className="rep-time-row" key={index}>
        {reps > 1 && <span className="rep-time-label">{t('Rep {0}', index + 1)}</span>}
        {checked && <TimeEntry value={times[index]} kind={kind} label={label} disabled={disabled}
          onSave={value => { const next = [...times]; next[index] = value; onChange(next) }} />}
      </div>
    })}
  </div>
}
