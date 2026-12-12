import { useId } from 'react'
import { durationText } from '../lib/duration.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import './WorkoutEffortChart.css'

const phaseLabels = {
  work: 'Work', warmup: 'Warm-up', rest: 'Rest', transition: 'Transition',
}
const disciplineLabels = { cardio: 'Cardio', running: 'Running', sprint: 'Sprint', distance: 'Distance' }
const isPause = s => s.phase === 'rest' || s.phase === 'transition'
const distance = m => m >= 1000 ? `${Number((m / 1000).toFixed(3))} km` : `${Number(m.toFixed(3))} m`
const intensityText = intensity => intensity.scale === 'rpe' ? `RPE ${intensity.value}` : `${intensity.value}%`

function describeSegment(s, getExercise) {
  const name = s.exerciseId ? exerciseNameFor(getExercise(s.exerciseId)) : null
  return [
    t(phaseLabels[s.phase]),
    s.round != null ? t('Round {0}', String(s.round + 1)) : null,
    name,
    s.reps > 1 ? t('{0} reps', String(s.reps)) : null,
    s.distanceM != null ? distance(s.distanceM) : null,
    s.sec != null ? durationText(s.sec) : t('Duration unknown'),
    s.intensity ? intensityText(s.intensity) : null,
    s.origin === 'operational' ? t('Rest timer setting') : null,
  ].filter(Boolean).join(' · ')
}

const palette = ['--blue', '--teal', '--orange', '--purple', '--green', '--pink', '--indigo', '--red']

export function effortColors(structure) {
  const ids = new Set(structure?.segments.map(s => s.exerciseId).filter(Boolean))
  return new Map(Array.from(ids, (id, i) => [
    id, i < palette.length ? `var(${palette[i]})` : `hsl(${(i * 137.508) % 360} 72% 46%)`,
  ]))
}

export default function WorkoutEffortChart({ structure, colors, getExercise = exOr }) {
  const titleId = useId()
  const descId = useId()
  const { segments, layout, intensityScale, summary } = structure
  if (layout === 'none') return null

  const temporal = layout === 'time'
  const width = Math.max(320, segments.length * 15)
  const height = 68
  const weight = s => temporal ? s.sec : isPause(s) ? 0.55 : 1
  const total = segments.reduce((n, s) => n + weight(s), 0)
  const scale = intensityScale === 'rpe' ? 10 : 100
  const subtitle = temporal
    ? [durationText(summary.totalSec), t(summary.operational ? 'Estimated' : 'Prescribed')].join(' · ')
    : t('Schematic · no time scale')
  const volumes = Object.entries(summary.distanceByKind).map(([kind, m]) =>
    Object.keys(summary.distanceByKind).length > 1 ? `${t(disciplineLabels[kind])} ${distance(m)}` : distance(m))
  const details = [
    ...volumes.map(volume => summary.partialDistance ? t('{0} known distance', volume) : volume),
    !temporal && summary.workSec > 0 ? t('{0} known work', durationText(summary.workSec)) : null,
    summary.restSec > 0 ? t('{0} known rest', durationText(summary.restSec)) : null,
    intensityScale === 'rpe' ? t('Target RPE') : intensityScale === 'percent' ? t('Target sprint intensity') : t('Intensity not quantified'),
    summary.operational ? t('Includes rest timer settings') : null,
    summary.groupedReps ? t('Grouped reps · intra-set rest unknown') : null,
  ].filter(Boolean).join(' · ')
  const labels = segments.map(segment => describeSegment(segment, getExercise))
  const scroll = width > 320
  let x = 0

  return <figure className="workout-effort" aria-labelledby={titleId}>
    <figcaption className="workout-effort-head">
      <strong id={titleId}>{t('Effort curve')}</strong>
      <span className="muted small">{subtitle}</span>
    </figcaption>
    <div className="workout-effort-scroll" tabIndex={scroll ? 0 : undefined}>
      <svg role="img" aria-labelledby={titleId} aria-describedby={descId} viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none" style={{ minWidth: scroll ? width : undefined }}>
        {segments.map((s, i) => {
          const span = weight(s) / total * width
          const gap = Math.min(3, span * 0.2)
          const h = isPause(s) ? 15 : s.phase === 'warmup' ? 23 : intensityScale === 'schematic'
            ? 49 : 20 + 46 * s.intensity.value / scale
          const rect = <rect key={i} x={x + gap / 2} width={span - gap} y={height - h} height={h}
            fill={isPause(s) ? 'var(--label-2)' : colors.get(s.exerciseId)} rx={3} opacity={isPause(s) ? 0.33 : s.phase === 'warmup' ? 0.6 : 1}>
            <title>{labels[i]}</title>
          </rect>
          x += span
          return rect
        })}
      </svg>
    </div>
    <p id={descId} className="muted small workout-effort-details">{details}</p>
    <ol className="vh" aria-label={t('Effort blocks in order')}>
      {labels.map((label, i) => <li key={i}>{label}</li>)}
    </ol>
  </figure>
}
