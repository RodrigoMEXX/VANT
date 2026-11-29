// The daily-form check-in before a workout (lib/daily-form.js): four quick 1-to-5 answers, all
// optional, then Start. On a rough day it offers to go lighter, never picks it for you. Opened by
// sheets.jsx startFlow; switched in Settings → Workout → Before and during.
import { useEffect, useId, useState } from 'react'
import { t } from '../lib/i18n.js'
import { Button, Segmented } from './ui.jsx'
import Icon from './Icon.jsx'
import { FORM_KEYS, formRatingQuality, isRough, sleepRatingOf } from '../lib/daily-form.js'
import { fmtNum } from '../lib/format.js'

// Each row: its icon, its question, and the words at both ends of the scale.
export const FORM_ROWS = {
  sleep: () => ({ icon: 'moon', label: t('Sleep'), lo: t('Barely slept'), hi: t('Slept like a log') }),
  energy: () => ({ icon: 'bolt', label: t('Energy'), lo: t('Running on fumes'), hi: t('Full of beans') }),
  sore: () => ({ icon: 'figureStrength', label: t('Soreness'), lo: t('Nothing aches'), hi: t('Everything aches') }),
  stress: () => ({ icon: 'cloud', label: t('Stress'), lo: t('Calm'), hi: t('Frazzled') }),
}

const QUALITY_COLORS = [
  'var(--red)', 'var(--orange)', 'var(--yellow)',
  'color-mix(in srgb, var(--yellow), var(--green))', 'var(--green)',
]

function Scale({ k, value, onChange }) {
  const row = FORM_ROWS[k]()
  const id = useId()
  const position = value ?? 3
  const colorAt = n => QUALITY_COLORS[formRatingQuality(k, n) - 1]
  const select = ev => onChange(ev.currentTarget.valueAsNumber)
  const description = value === 1 ? row.lo : value === 5 ? row.hi : null
  return <div className="dfc-row">
    <div className="dfc-q">
      <label htmlFor={id}><Icon name={row.icon} /><span>{row.label}</span></label>
      <span className="dfc-score" aria-hidden="true">{value == null ? '—' : fmtNum(value)}</span>
      {value != null && <button type="button" className="dfc-clear" aria-label={t('Clear {0} answer', row.label)}
        onClick={() => {
          document.getElementById(id)?.focus()
          onChange(null)
        }}>{t('Clear')}</button>}
    </div>
    <input className="dfc-scale" id={id} type="range" min={1} max={5} step={1} value={position}
      aria-valuetext={value == null ? t('Unanswered') : [fmtNum(value), description].filter(Boolean).join(', ')}
      aria-describedby={id + '-ends'}
      style={{
        '--dfc-low': colorAt(1),
        '--dfc-high': colorAt(5),
        '--dfc-value-color': value == null ? 'var(--label-2)' : colorAt(value),
        '--dfc-progress': value == null ? '0%' : `${(value - 1) * 25}%`,
      }}
      onChange={select}
      onClick={ev => { if (value == null) select(ev) }}
      onKeyDown={ev => {
        if (value == null && (ev.key === 'Enter' || ev.key === ' ')) {
          ev.preventDefault()
          select(ev)
        }
      }} />
    <div className="dfc-ends" id={id + '-ends'}><span>{row.lo}</span><span>{row.hi}</span></div>
  </div>
}

/**
 * `lighter`: which ways of going lighter this
 * session can take (['load', 'sets'], from lib/daily-form.js canGoLighter). `sleep`: a promise of
 * last night's sleep from the phone's health store ({ hours, platform } or null), to fill the sleep row.
 * `onDone({ form, lighter })` starts the workout; `onSkip()` starts it as planned.
 */
export default function DailyCheckin({ lighter = [], sleep = null, onDone, onSkip }) {
  const [f, setF] = useState({ sleep: null, energy: null, sore: null, stress: null })
  const [hours, setHours] = useState(null)
  const [source, setSource] = useState(null)
  const [pick, setPick] = useState('planned')
  useEffect(() => {
    if (!sleep || typeof sleep.then !== 'function') return
    let gone = false
    sleep.then(r => { if (!gone && r?.hours > 0) { setHours(r.hours); setSource(r.platform) } }).catch(() => {})
    return () => { gone = true }
  }, [sleep])
  // The phone's own number fills the row, once, until it is changed by hand.
  useEffect(() => { if (hours > 0) setF(x => (x.sleep == null ? { ...x, sleep: sleepRatingOf(hours) } : x)) }, [hours])
  const set = k => v => setF(x => ({ ...x, [k]: v }))
  const rough = isRough(f) && lighter.length > 0
  const options = [{ value: 'planned', label: t('As planned') },
    ...(lighter.includes('load') ? [{ value: 'load', label: t('10% lighter') }] : []),
    ...(lighter.includes('sets') ? [{ value: 'sets', label: t('One set fewer') }] : [])]
  const answered = FORM_KEYS.some(k => f[k] != null)
  const start = () => onDone({ form: f, lighter: rough && pick !== 'planned' ? pick : null })
  const h = Math.floor(hours || 0), min = Math.round(((hours || 0) - h) * 60)
  return <div className="dfc">
    <h3>{t('How are you today?')}</h3>
    <div className="muted small dfc-sub">{t('Slide to answer. Each question is optional.')}</div>
    {FORM_KEYS.map(k => <div key={k}>
      <Scale k={k} value={f[k]} onChange={set(k)} />
      {k === 'sleep' && hours > 0 && <div className="small dim dfc-hint">
        {t('{0} last night, from {1}', min ? t('{0} h {1} min', fmtNum(h), fmtNum(min)) : t('{0} h', fmtNum(h)), source === 'ios' ? t('Apple Health') : t('Health Connect'))}
      </div>}
    </div>)}
    {rough && <div className="dfc-light" role="group" aria-label={t('Take it easier today?')}>
      <div className="dfc-light-t">{t('Rough one. Take it easier today?')}</div>
      <Segmented className="seg-inline" options={options} value={pick} onChange={setPick} />
      <div className="small muted">{pick === 'planned'
        ? t('Your call. Nothing changes unless you pick it.')
        : t('Just today. This session sits out of progression, so your next targets stay put.')}</div>
    </div>}
    <Button variant="primary" icon="play" onClick={start}>{answered ? t('Start workout') : t('Start without answering')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={onSkip}>{t('Skip for today')}</Button>
  </div>
}
