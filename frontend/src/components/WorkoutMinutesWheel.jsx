import { useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { WheelColumn } from './DurationWheel.jsx'
import './WorkoutMinutesWheel.css'

const MAX_WORKOUT_WHEEL_MINUTES = 300
const minutes = Array.from({ length: MAX_WORKOUT_WHEEL_MINUTES / 5 }, (_, index) => (index + 1) * 5)

export function workoutMinutesLabel(total) {
  if (total < 60) return t('{0} min', total)
  const hours = Math.floor(total / 60)
  const remainder = total % 60
  return remainder === 0 ? t('{0}h', hours) : t('{0}h {1}min', hours, remainder)
}

export default function WorkoutMinutesWheel({ initialMinutes, readRef, compact = false }) {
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
  const text = selected === null ? t('Choose duration') : workoutMinutesLabel(selected)
  return <div className="dw workout-minutes-wheel" data-nodrag="" dir="ltr" style={compact ? {'--dw-item':'30px'} : undefined}>
    <span className="dw-band" aria-hidden="true" />
    <WheelColumn count={options.length} index={index} rowRef={live} step={6} itemHeight={compact ? 30 : undefined}
      label={t('Duration (minutes)')}
      format={i => options[i] === null ? '–' : workoutMinutesLabel(options[i])} valueText={text} onPick={setIndex} />
  </div>
}
