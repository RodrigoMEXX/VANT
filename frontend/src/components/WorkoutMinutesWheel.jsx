import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { WheelColumn } from './DurationWheel.jsx'

export const MAX_WORKOUT_WHEEL_MINUTES = 300
const minutes = Array.from({ length: MAX_WORKOUT_WHEEL_MINUTES / 5 }, (_, index) => (index + 1) * 5)

export default function WorkoutMinutesWheel({ initialMinutes, readRef }) {
  const initial = Number.isInteger(initialMinutes) && initialMinutes >= 5 &&
    initialMinutes <= MAX_WORKOUT_WHEEL_MINUTES ? initialMinutes : null
  const [options] = useState(() => [
    null,
    ...(initial !== null && !minutes.includes(initial)
      ? [...minutes, initial].sort((a, b) => a - b)
      : minutes),
  ])
  const [index, setIndex] = useState(() => options.indexOf(initial))
  const live = useRef(null)
  readRef.current = () => options[live.current?.() ?? index]
  const selected = options[index]
  const text = selected === null ? t('Choose duration') : t('{0} min', selected)
  return <div className="dw" data-nodrag="" dir="ltr">
    <span className="dw-band" aria-hidden="true" />
    <WheelColumn count={options.length} index={index} rowRef={live} step={6}
      label={t('Duration (minutes)')} unit={selected !== null ? t('min') : null}
      format={i => options[i] ?? '—'} valueText={text} onPick={setIndex} />
  </div>
}
