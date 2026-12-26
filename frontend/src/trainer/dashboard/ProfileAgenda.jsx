import { useId } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui.jsx'
import { fmtDate } from '../../lib/format.js'
import { dateLocale, t } from '../../lib/i18n.js'
import TrainerAgendaRows from './TrainerAgendaRows.jsx'
import { agendaEntryLink, agendaEntryOrder, agendaStatus, isUpcomingAgendaEntry, weekDates } from './agenda-context.js'

export default function ProfileAgenda({ member, shared, levels, roster, status, from, today, date, retry, selectedDate, onSelectDate }) {
  const dates = weekDates(from)
  const initialDate = dates.includes(date) ? date : dates.includes(today) ? today : from
  const selected = dates.includes(selectedDate) ? selectedDate : initialDate
  const detailId = useId()
  const athlete = member.id
  const grant = roster?.members?.find(row => row.member.id === athlete && !row.paused &&
    row.levels?.plans && row.levels.plans !== 'off')
  const canReadAgenda = shared && !!grant && Array.isArray(roster?.agenda)
  const canReadResults = canReadAgenda && levels?.workouts && levels.workouts !== 'off' &&
    grant.levels.workouts && grant.levels.workouts !== 'off'
  const days = new Map(dates.map(day => [day, []]))
  const items = canReadAgenda
    ? roster.agenda.filter(item => item.memberId === athlete && days.has(item.date)).sort(agendaEntryOrder)
      .map(item => canReadResults || ['scheduled', 'rescheduled', 'pending'].includes(item.status)
        ? item : { ...item, status: 'unknown', bindingVerified: false })
    : []
  for (const item of items) days.get(item.date).push(item)
  const next = items.find(item => item.date >= today && isUpcomingAgendaEntry(item))
  const last = canReadResults && items.findLast(item => item.date <= today && item.status === 'completed' &&
    item.occurrenceId && item.bindingVerified !== false)
  const chosen = days.get(selected) || []
  const calendarQuery = new URLSearchParams({ athlete })
  if (selected !== today) calendarQuery.set('week', selected)
  const context = new URLSearchParams({ from: 'calendar', athlete, week: from })
  const weekday = new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', timeZone: 'UTC' })

  return <section className="trainer-team-card trainer-profile-agenda" data-profile-agenda>
    <header className="trainer-panel-heading">
      <h3>{t('Training agenda')}</h3>
      <span className="trainer-team-note">{fmtDate(from)} – {fmtDate(dates.at(-1))}</span>
    </header>
    {!shared ? <p className="trainer-team-note">{t('This athlete does not share their plan.')}</p>
      : status === 'loading' ? <p className="trainer-team-note" role="status">{t('Loading…')}</p>
      : (status === 'error' || status === 'unauthorized') ? <div>
        <p className="trainer-team-note" role="alert">{t('Could not load the calendar.')}</p>
        <Button size="sm" onClick={retry}>{t('Retry')}</Button>
      </div>
      : !canReadAgenda ? <p className="trainer-team-note">{t('The shared agenda is unavailable.')}</p>
      : <>
        <div className="trainer-agenda-strip" role="group" aria-label={t('Weekly schedule')}
          onKeyDown={event => {
            if (!event.target.dataset.date) return
            const index = dates.indexOf(event.target.dataset.date)
            const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1
            const indices = { ArrowLeft: index - direction, ArrowRight: index + direction, Home: 0, End: 6 }
            const nextIndex = indices[event.key]
            if (nextIndex == null) return
            event.preventDefault()
            event.currentTarget.children[Math.max(0, Math.min(6, nextIndex))].focus()
          }}>
          {dates.map(day => {
            const rows = days.get(day)
            const states = [...new Set(rows.map(item => t(item.bindingVerified === false
              ? 'Link unverified' : agendaStatus[item.status] || agendaStatus.unknown)))]
            const state = rows.some(item => item.status === 'completed' && item.occurrenceId && item.bindingVerified !== false)
              ? 'completed' : rows.some(isUpcomingAgendaEntry) ? 'scheduled' : rows.length ? 'other' : 'empty'
            return <button type="button" key={day} data-date={day} data-day-state={state}
              aria-label={`${fmtDate(day, true)} · ${states.join(', ') || t('No sessions in the shared agenda')}`}
              aria-current={day === today ? 'date' : undefined} aria-controls={detailId}
              aria-pressed={selected === day} onClick={() => onSelectDate(day)}>
              <small>{weekday.format(new Date(day))}</small><strong>{Number(day.slice(-2))}</strong><i aria-hidden="true" />
            </button>
          })}
        </div>
        <div id={detailId} className="trainer-profile-agenda-detail">
          <p role="status" className="trainer-team-note">{fmtDate(selected, true)} · {chosen.length
            ? t(chosen.length === 1 ? '{0} session in the shared agenda' : '{0} sessions in the shared agenda', chosen.length)
            : t('No sessions in the shared agenda')}</p>
          {!!chosen.length && <TrainerAgendaRows items={chosen} context={context} />}
        </div>
        <dl className="trainer-profile-agenda-summary">
          {[[t('Next session this week'), next, t('No upcoming session confirmed in this week’s shared agenda.')],
            [t('Last verified session this week'), last, canReadResults
              ? t('No verified completion in this week’s shared agenda.') : t('Unavailable')]].map(([label, item, fallback]) => <div key={label}>
            <dt>{label}</dt>
            <dd>{item ? <Link to={agendaEntryLink(item, context)}>{fmtDate(item.date)} · {item.name || t('Session')}</Link> : fallback}</dd>
          </div>)}
        </dl>
      </>}
    {shared && <Link className="trainer-action" to={'/trainer/calendar?' + calendarQuery}>{t('Open calendar')}</Link>}
  </section>
}
