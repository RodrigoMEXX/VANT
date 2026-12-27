import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { fmtDate, fmtNum, todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { flagText, sharesCoachData, trainerRoles } from '../lib/trainer-api.js'
import { useStore } from '../store/useStore.js'
import TrainerPageHeader from './TrainerPageHeader.jsx'
import SessionBars from './dashboard/SessionBars.jsx'
import { CoverageBar } from './dashboard/CoachMetricVisuals.jsx'
import { CoachNumber, useCoachReveal } from './dashboard/CoachMotion.jsx'
import TrainerAgendaRows from './dashboard/TrainerAgendaRows.jsx'
import { agendaEntryOrder, attentionLink, shiftAgendaDate, weekDates } from './dashboard/agenda-context.js'
import { visibleAttentionFlags } from './dashboard/selectors.js'
import { useTrainerMembers } from './dashboard/useTrainerMembers.js'

const sharesPlan = item => !item.paused && item.levels?.plans && item.levels.plans !== 'off'
const isAgendaSession = item => !item.pending && item.status !== 'pending' && item.status !== 'excused'
const pendingStatuses = new Set(['scheduled', 'rescheduled', 'in-progress'])
const verifiedOutcomes = new Set(['completed', 'partial', 'missed'])

function TeamMetrics({ active, shared, adherence }) {
  return <dl className="trainer-team-metrics coach-team-summary trainer-team-card" data-team-metrics>
    <div><dt>{t('Linked athletes')}</dt><dd><CoachNumber value={active} /></dd>
      <small>{t('{0} share data', shared)} · <Link to="/trainer/athletes?filter=unshared">{t('{0} without shared data', active - shared)}</Link></small>
      <CoverageBar numerator={shared} denominator={active} label={t('Linked athletes')} /></div>
    <div><dt>{t('Adherence · 7 days')}</dt>
      <dd><CoachNumber value={adherence?.percent} format={n => fmtNum(n) + '%'} /></dd>
      <small>{adherence ? t('{0} of {1} athletes with verified coverage', adherence.covered, adherence.denominator) : t('Team adherence is unavailable.')}</small>
      {adherence && <small>{t('Closed sessions · {0} – {1}', fmtDate(adherence.from, false), fmtDate(adherence.to, false))}</small>}
      {Number.isFinite(adherence?.percent) && <CoverageBar numerator={adherence.completed} denominator={adherence.eligible} label={t('Adherence · 7 days')} />}</div>
  </dl>
}

function TodaySessions({ day }) {
  const completed = day?.completed ?? null
  const count = day?.count ?? null
  const completedEnd = count ? (completed ?? 0) / count * 100 : 0
  const pendingEnd = count ? completedEnd + day.pending / count * 100 : 0
  return <div className="trainer-donut-layout" data-team-today>
    <div className="trainer-donut" data-coach-ring={count > 0 ? 'true' : undefined} style={count ? {
      '--trainer-donut-fill': `conic-gradient(var(--coach-status-completed) 0 ${completedEnd}%, var(--coach-status-pending) ${completedEnd}% ${pendingEnd}%, var(--coach-status-empty) ${pendingEnd}% 100%)`,
    } : undefined}>
      <strong>{count === null ? '—' : `${completed ?? '—'}/${count}`}</strong>
      <small>{t('Verified completions')}</small>
    </div>
    <dl className="trainer-donut-legend">
      <div data-chart-band="completed"><dt>{t('Verified completions')}</dt><dd>{completed ?? '—'}</dd></div>
      <div data-chart-band="pending"><dt>{t('Pending sessions')}</dt><dd>{day?.pending ?? '—'}</dd></div>
      <div data-chart-band="other"><dt>{t('Other or unverified')}</dt><dd>{day?.other ?? '—'}</dd></div>
    </dl>
  </div>
}

function TeamCards({ view, dates, selection, setSelection }) {
  const links = view.members.filter(item => !item.paused)
  const people = new Map(links.map(item => [item.member.id, item]))
  const active = [...people.values()]
  const shared = new Set(links.filter(sharesCoachData).map(item => item.member.id)).size
  const planPeople = new Map(links.filter(sharesPlan).map(item => [item.member.id, item]))
  const attention = new Map(links.filter(item => visibleAttentionFlags(item).length).map(item => [item.member.id, item]))
  const selected = dates.includes(selection) ? selection : dates.at(-1)
  const rowsByDate = new Map(dates.map(date => [date, []]))
  const rows = new Map()
  for (const item of view.agenda) {
    if (!planPeople.has(item.memberId) || !rowsByDate.has(item.date)) continue
    const key = JSON.stringify([item.memberId, item.occurrenceId || item.id])
    if (!rows.has(key)) rows.set(key, item)
  }
  for (const item of rows.values()) rowsByDate.get(item.date).push(item)
  const days = dates.map(date => {
    const sessions = rowsByDate.get(date).filter(isAgendaSession)
    const verified = sessions.filter(item => {
      const workouts = planPeople.get(item.memberId)?.levels?.workouts
      return workouts && workouts !== 'off' && item.occurrenceId && verifiedOutcomes.has(item.status)
    })
    const completed = verified.filter(item => item.status === 'completed').length
    const pending = sessions.filter(item => pendingStatuses.has(item.status)).length
    return { date, count: sessions.length, completed: verified.length || !sessions.length ? completed : null,
      pending, other: sessions.length - completed - pending }
  })
  const agenda = rowsByDate.get(selected).sort(agendaEntryOrder)
  const canShowAgenda = view.hasAgenda && planPeople.size > 0
  const { readiness, adherence } = view.data?.coachTeam || {}
  const bands = [['favorable', 'Favorable'], ['moderate', 'Moderate'], ['low', 'Low'], ['uncertain', 'Low-confidence estimate'], ['noData', 'No data']]
  const distribution = readiness?.distribution
  const favorableEnd = distribution ? distribution.favorable / readiness.denominator * 100 : 0
  const moderateEnd = distribution ? favorableEnd + distribution.moderate / readiness.denominator * 100 : 0
  const lowEnd = distribution ? moderateEnd + distribution.low / readiness.denominator * 100 : 0
  const uncertainEnd = distribution ? lowEnd + (distribution.uncertain || 0) / readiness.denominator * 100 : 0
  return <>
    <TeamMetrics adherence={adherence} active={active.length} shared={shared} />
    <div className="trainer-team-grid coach-visual-team">
      <div className="coach-mosaic-stack" data-coach-stack="team-main">
    <div className="trainer-team-card coach-agenda-block" data-team-block="agenda">
    <section data-team-card="sessions" aria-labelledby="trainer-team-sessions">
      <header className="trainer-panel-heading"><h2 id="trainer-team-sessions">{t('Workouts · 7 days')}</h2>
        {canShowAgenda && <p className="trainer-team-note">{fmtDate(dates[0], false)} – {fmtDate(dates.at(-1), false)}</p>}
      </header>
      {canShowAgenda && <>
        <p className="trainer-team-note">{t('Shared agenda for {0} of {1} active athletes.', planPeople.size, active.length)}</p>
        <SessionBars days={days} selected={selected} onSelect={setSelection} controls="trainer-team-agenda" />
      </>}
    </section>
    <section data-team-card="agenda" id="trainer-team-agenda" aria-labelledby="trainer-team-agenda-title">
      <header className="trainer-panel-heading"><h2 id="trainer-team-agenda-title">{t('Agenda')}</h2>
        <Link className="trainer-action" to={selected === dates.at(-1) ? '/trainer/calendar' : '/trainer/calendar?week=' + selected}>{t('Open calendar')}</Link>
      </header>
      {canShowAgenda && <p className="trainer-team-note"><time dateTime={selected}>{fmtDate(selected, true)}</time></p>}
      {!canShowAgenda ? <p className="trainer-team-note">{t(view.hasAgenda ? 'No athlete plans are shared.' : 'Team agenda is unavailable.')}</p>
        : agenda.length ? <TrainerAgendaRows items={agenda} people={people} context={{ from: 'home' }} />
          : <p className="trainer-team-note">{t('No shared agenda entries for this date.')}</p>}
    </section>
    </div>
      </div>
      <div className="coach-mosaic-stack" data-coach-stack="team-side">
    <section className="trainer-team-card trainer-team-coverage" data-team-card="coverage" aria-labelledby="trainer-team-coverage">
      <header className="trainer-panel-heading"><h2 id="trainer-team-coverage">{t('Team readiness')}</h2></header>
      <div className="trainer-donut-layout">
        <div className="trainer-donut" data-coach-ring={readiness?.denominator > 0 ? 'true' : undefined} style={readiness?.denominator ? {
          '--trainer-donut-fill': `conic-gradient(var(--coach-status-favorable) 0 ${favorableEnd}%, var(--coach-status-moderate) ${favorableEnd}% ${moderateEnd}%, var(--coach-status-low) ${moderateEnd}% ${lowEnd}%, var(--coach-status-uncertain) ${lowEnd}% ${uncertainEnd}%, var(--coach-status-empty) ${uncertainEnd}% 100%)`,
        } : undefined}><strong>{readiness ? `${readiness.assessed}/${readiness.denominator}` : '—'}</strong><small>{t('With assessment')}</small></div>
        <dl className="trainer-donut-legend">
          {bands.filter(([key]) => !['low','uncertain'].includes(key) || distribution?.[key] > 0).map(([key, label]) =>
            <div key={key} data-chart-band={key}><dt>{t(label)}</dt><dd>{distribution?.[key] ?? '—'}</dd></div>)}
        </dl>
      </div>
      <p className="trainer-team-note">{readiness ? t('Readiness coverage among athletes sharing Status.') : t('Readiness data is unavailable for this team.')}</p>
    </section>
    <section className="trainer-team-card" data-team-card="today" aria-labelledby="trainer-team-today-title">
      <header className="trainer-panel-heading"><h2 id="trainer-team-today-title">{t('Today’s sessions')}</h2>
        <time className="trainer-team-note" dateTime={dates.at(-1)}>{fmtDate(dates.at(-1), false)}</time>
      </header>
      <TodaySessions day={canShowAgenda ? days.at(-1) : null} />
    </section>
    <section className="trainer-team-card" data-team-card="priorities" aria-labelledby="trainer-team-priorities">
      <header className="trainer-panel-heading"><h2 id="trainer-team-priorities">{t('Needs attention')} <span>{attention.size}</span></h2>
        <Link to="/trainer/athletes?filter=attention">{t('View athletes')}</Link>
      </header>
      {attention.size ? <div className="trainer-attention-list">{[...attention.values()].flatMap(item =>
        visibleAttentionFlags(item).map((flag, index) => <Link key={JSON.stringify([item.member.id, flag.kind, index])}
          to={attentionLink(item.member.id, flag, item.levels)}>
          <span className="trainer-row-copy"><strong>{item.member.name}</strong>
            <small>{flagText(flag, item.exNames, item.summary?.unit).text}</small></span>
          <Icon name="chevronRight" />
        </Link>))}</div> : <p className="trainer-team-note">{t('No shared alerts to review.')}</p>}

    </section>
      </div>
    </div>
  </>
}

export default function TrainerHome() {
  const ownerId = useStore(state => state.user?.id)
  return <Team key={ownerId} ownerId={ownerId} />
}

function Team({ ownerId }) {
  const config = useStore(state => state.config)
  const [selection, setSelection] = useState('')
  const today = todayISO()
  const start = shiftAgendaDate(today, -6)
  const dates = weekDates(start)
  const { view, retry } = useTrainerMembers(ownerId, start, today)
  const ready = view.status === 'ready'
  const reveal = useCoachReveal(ready && view.members.length > 0, ownerId)
  return <main className="trainer-home" data-coach-reveal={reveal} data-state={ready && !view.members.length ? 'empty' : view.status} aria-busy={view.status === 'loading'}>
    <TrainerPageHeader title={t('Team')} status={<p><time dateTime={view.today}>{fmtDate(view.today, true)}</time></p>} />
    {view.status === 'loading' && <p role="status" className="trainer-empty">{t('Loading…')}</p>}
    {view.status === 'unauthorized' && <p role="alert" className="trainer-empty">{t('Team data is not shared with you.')}</p>}
    {view.status === 'error' && <div className="trainer-empty"><p role="alert">{t('Could not load the overview.')}</p>
      <Button size="sm" onClick={retry}>{t('Retry')}</Button></div>}
    {ready && !view.members.length && <section className="trainer-empty">
      <h2>{t('Nobody connected yet')}</h2>
      <Link className="trainer-action" to="/trainer/athletes">{t(trainerRoles(config).trainer ? 'Connect a member' : 'View athletes')}</Link>
    </section>}
    {ready && view.members.length > 0 && <TeamCards view={view} dates={dates} selection={selection} setSelection={setSelection} />}
  </main>
}

export function TrainerSection({ title, text }) {
  return <main className="trainer-home"><TrainerPageHeader title={t(title)} status={text && <p>{t(text)}</p>} /></main>
}
