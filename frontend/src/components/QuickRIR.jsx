import { t } from '../lib/i18n.js'
import { effortColor } from '../lib/effort.js'
import { fmtNum } from '../lib/format.js'
import { QUICK_RIR_LEVELS, positionFor, rirAt } from './QuickRIR.model.js'
import QuickEffortSlider from './QuickEffortSlider.jsx'

const copy = ['4 or more reps possible', '3 more reps', '2 more reps', 'Only 1 more rep', 'Maybe half a rep more', 'No more reps · failure']
const stops = QUICK_RIR_LEVELS.map((_, index) => index)
const colors = QUICK_RIR_LEVELS.map(effortColor)
const label = i => i === 0 ? '4+' : fmtNum(rirAt(i))
const description = i => t(copy[i])

// Keep the ordinal RIR stops and its default preview. Parent owns persistence.
export default function QuickRIR({ value, onCommit, onCancel, onPreview }) {
  return <QuickEffortSlider levels={QUICK_RIR_LEVELS} initialPosition={positionFor(value)}
    question={t('How many reps were left?')} ends={[t('Easy'), t('Failure')]}
    label={label} description={description} valueText={i => `${label(i)} RIR — ${description(i)}`}
    colorAt={i => colors[i]} gradient={colors} ticks={stops} ticksLabel={t('RIR')} clickableTicks
    onCommit={onCommit} onCancel={onCancel} onPreview={onPreview} />
}
