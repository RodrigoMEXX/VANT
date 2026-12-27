import { fmtNum } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { CoachNumber } from '../dashboard/CoachMotion.jsx'

// The API deliberately returns null for incomplete or unverified adherence. Do
// not derive a percentage from a partial denominator or colour missing as zero.
export default function AdherenceRing({ ratio }) {
  const { percent, completed, eligible } = ratio || {}
  if (!Number.isFinite(percent) || percent < 0 || percent > 100
    || !Number.isInteger(completed) || !Number.isInteger(eligible) || eligible <= 0
    || completed < 0 || completed > eligible) return null
  return <div className="coach-adherence-visual" data-adherence-ring role="meter"
    aria-label={t('Verifiable adherence')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
    aria-valuetext={t('{0} completed of {1} eligible', completed, eligible) + ' · ' + fmtNum(percent) + '%'}>
    <div className="trainer-donut coach-adherence-ring" data-coach-ring="true" aria-hidden="true" style={{
      '--trainer-donut-fill': `conic-gradient(var(--coach-status-favorable) 0 ${percent}%, var(--coach-status-empty) ${percent}% 100%)`,
    }}><strong><CoachNumber value={percent} format={n => fmtNum(n) + '%'} /></strong></div>
    <div aria-hidden="true"><strong className="trainer-profile-metric">{completed} / {eligible}</strong>
      <p className="trainer-team-note">{t('Completed / eligible sessions')}</p></div>
  </div>
}
