import { t } from '../lib/i18n.js'

export default function RepTimeFields({ count, metres, values = [], onChange, disabled }) {
  const reps = Math.max(1, Math.min(999, Math.round(Number(count) || 1)))
  return <div className="rep-time-fields" role="group" aria-label={t('Time per repetition')}>
    {Array.from({ length: reps }, (_, index) => {
      const label = t('Rep {0} · {1} m', index + 1, metres || '–')
      return <label key={index}>{label}
        <input type="number" inputMode="decimal" min="0.01" max="86400" step="0.01" placeholder="0.00"
          aria-label={`${label} (${t('Seconds')})`} value={values[index] ?? ''} disabled={disabled}
          onInput={event => {
            const value = event.target.valueAsNumber
            const next = Array.from(values)
            next[index] = value > 0 && value <= 86400 ? Math.round(value * 100) / 100 : null
            while (next.length && next.at(-1) == null) next.pop()
            onChange(next)
          }} />
        <span>s</span>
      </label>
    })}
  </div>
}
