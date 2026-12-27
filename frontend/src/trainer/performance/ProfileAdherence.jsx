import { useState } from 'react'
import { useCoachReveal } from '../dashboard/CoachMotion.jsx'
import { Button } from '../../components/ui.jsx'
import { fmtDateRange } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { weekDates } from '../dashboard/agenda-context.js'
import SessionBars from '../dashboard/SessionBars.jsx'
import AdherenceRing from './AdherenceRing.jsx'
import ProfilePerformanceCards from './ProfilePerformanceCards.jsx'
import { presetRange, closedAdherenceRange } from './performance-range.js'
import { usePerformanceDate, usePerformanceResult } from './usePerformanceResult.js'

export default function ProfileAdherence({ athleteId, onOpen }) {
  const [selection, setSelection] = useState('')
  const { today, attempt, retry } = usePerformanceDate()
  const recentRange = presetRange(today, 7)
  const range = closedAdherenceRange(new Date().toISOString().slice(0, 10))
  // Keep recent activity and closed prescription outcomes separate: last
  // week's workouts are useful now but their grace periods have not expired.
  const { current: recent } = usePerformanceResult(athleteId, recentRange, today, attempt)
  const { current: closed } = usePerformanceResult(athleteId, range, today, attempt)
  // Either permission failure invalidates both projections, even if the
  // other response completed before the revocation.
  const denied = recent?.denied ? recent : closed?.denied ? closed : null
  const current = denied || closed
  const recentData = denied ? null : recent?.data
  const recentReveal = useCoachReveal(Boolean(recentData), 'profile-stats:' + athleteId + ':' + recentRange.from + ':' + recentRange.to)
  const reveal = useCoachReveal(Boolean(current?.data), 'profile-adherence:' + athleteId + ':' + range.from + ':' + range.to)
  const model = current?.data?.adherence
  const covered = ['available', 'empty'].includes(model?.coverage?.status)
  const ratio = model?.summary?.adherence
  const byDate = new Map(weekDates(range.from).map(date => [date, { date, count: 0, completed: 0 }]))
  const seen = new Set()
  if (covered) {
    for (const row of model.rows || []) {
      const day = byDate.get(row.date)
      if (!day || !row.closed || row.state === 'excused' || seen.has(row.id)) continue
      seen.add(row.id)
      day.count++
      if (row.state === 'completed') day.completed++
    }
  }
  const selected = byDate.has(selection) ? selection : range.to
  return <>
  <ProfilePerformanceCards result={recentData} onOpen={onOpen} reveal={recentReveal} />
  <section className="trainer-team-card" data-profile-adherence data-coach-reveal={reveal}>
    <header className="trainer-panel-heading"><h3>{t('Plan and adherence')}</h3>
      <span className="trainer-team-note">{fmtDateRange(range.from, range.to)}</span>
    </header>
    {covered && Number.isFinite(ratio?.percent) && ratio?.eligible > 0
      ? <AdherenceRing ratio={ratio} />
      : <strong className="trainer-profile-metric">—</strong>}
    {!current ? <p role="status">{t('Loading…')}</p>
      : current.error ? <p className="trainer-team-note" role="status">{current.error}</p>
        : covered ? <SessionBars closed days={[...byDate.values()]} selected={selected} onSelect={setSelection} />
          : <p className="trainer-team-note">{t('Adherence is unavailable.')}</p>}
    {!denied && recent?.error && <p className="trainer-team-note" role="status">{recent.error}</p>}
    {!denied && (current?.error || recent?.error) && <Button size="sm" onClick={retry}>{t('Retry')}</Button>}
    <Button size="sm" variant="plain" onClick={onOpen}>{t('View adherence')}</Button>
  </section>
  </>
}
