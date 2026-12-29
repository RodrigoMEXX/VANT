import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui.jsx'
import { fmtDate, todayISO } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { useStore } from '../../store/useStore.js'
import CoachScheduleRequests from '../CoachScheduleRequests.jsx'
import TrainerPageHeader from '../TrainerPageHeader.jsx'
import TrainerAgendaRows from '../dashboard/TrainerAgendaRows.jsx'
import { agendaEntryOrder, agendaMonday, shiftAgendaDate, validAgendaDate, weekDates } from '../dashboard/agenda-context.js'
import { useTrainerMembers } from '../dashboard/useTrainerMembers.js'

export default function TrainerCalendar() {
  const ownerId = useStore(state => state.user?.id)
  const [search, setSearch] = useSearchParams()
  const anchor = search.get('week')
  const currentWeek = agendaMonday(validAgendaDate(anchor) ? anchor : todayISO())
  const dates = weekDates(currentWeek)
  const { view, retry, refreshSilently } = useTrainerMembers(ownerId, currentWeek, dates.at(-1))
  const people = new Map(view.members.filter(item => !item.paused && item.levels?.plans && item.levels.plans !== 'off')
    .map(item => [item.member.id, item]))
  const programmes = new Map(view.agenda.map(item => [item.programId, item.programName]))
  const athlete = search.get('athlete') || ''
  const program = search.get('program') || ''
  const showRequests = search.get('panel') === 'requests'
  const agenda = view.agenda.filter(item => (!athlete || item.memberId === athlete) && (!program || item.programId === program))
    .sort(agendaEntryOrder)
  const days = new Map(dates.map(date => [date, []]))
  for (const item of agenda) days.get(item.date)?.push(item)
  const context = new URLSearchParams({ from: 'calendar', week: validAgendaDate(anchor) ? anchor : currentWeek })
  if (athlete) context.set('athlete', athlete)
  if (program) context.set('program', program)
  if (showRequests) context.set('panel', 'requests')
  const update = fields => {
    const next = new URLSearchParams(search)
    for (const [key, value] of Object.entries(fields)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearch(next)
  }

  return <main className="trainer-home trainer-calendar" data-state={view.status === 'ready' && !agenda.length ? 'empty' : view.status} aria-busy={view.status === 'loading'}>
    <TrainerPageHeader title={t('Calendar')} status={<p aria-live="polite">{fmtDate(currentWeek, true)} – {fmtDate(dates.at(-1), true)}</p>}
      actions={<Button size="sm" variant={showRequests ? 'tinted' : 'ghost'} aria-pressed={showRequests}
        onClick={() => update({ panel: showRequests ? '' : 'requests' })}>{t('Session change requests')}</Button>} />
    {showRequests && view.status === 'ready' && <CoachScheduleRequests members={view.members} onChanged={refreshSilently} />}
    <div className="trainer-calendar-controls">
      <div className="trainer-week-nav" aria-label={t('Calendar dates')}>
        <Button size="sm" variant="ghost" icon="chevronLeft" aria-label={t('Previous week')} onClick={() => update({ week: shiftAgendaDate(currentWeek, -7) })} />
        <Button size="sm" variant="tinted" onClick={() => update({ week: view.today })}>{t('Today')}</Button>
        <Button size="sm" variant="ghost" icon="chevronRight" aria-label={t('Next week')} onClick={() => update({ week: shiftAgendaDate(currentWeek, 7) })} />
        <label className="trainer-calendar-field"><span>{t('Date')}</span><input type="date" value={validAgendaDate(anchor) ? anchor : currentWeek}
          onChange={event => { if (validAgendaDate(event.target.value)) update({ week: event.target.value }) }} /></label>
      </div>
      <div className="trainer-calendar-filters">
        <label className="trainer-calendar-field"><span>{t('Athlete')}</span><select value={athlete} onChange={event => update({ athlete: event.target.value })}>
          <option value="">{t('All athletes')}</option>
          {athlete && !people.has(athlete) && <option value={athlete}>{t('Selected athlete')}</option>}
          {[...people].sort(([, a], [, b]) => a.member.name.localeCompare(b.member.name)).map(([id, item]) => <option key={id} value={id}>{item.member.name}</option>)}
        </select></label>
        <label className="trainer-calendar-field"><span>{t('Program')}</span><select value={program} onChange={event => update({ program: event.target.value })}>
          <option value="">{t('All programs')}</option>
          {program && !programmes.has(program) && <option value={program}>{t('Selected program')}</option>}
          {[...programmes].sort(([, a], [, b]) => (a || '').localeCompare(b || '')).map(([id, name]) => <option key={id} value={id}>{name || t('Program')}</option>)}
        </select></label>
      </div>
    </div>
    {view.status === 'loading' && <p role="status" className="trainer-empty">{t('Loading…')}</p>}
    {view.status === 'unauthorized' && <p role="alert" className="trainer-empty">{t('Team data is not shared with you.')}</p>}
    {view.status === 'error' && <div className="trainer-empty"><p role="alert">{t('Could not load the calendar.')}</p>
      <Button size="sm" onClick={retry}>{t('Retry')}</Button></div>}
    {view.status === 'ready' && (!agenda.length
      ? <section className="trainer-empty"><h2>{t(athlete || program ? 'No sessions match the filters' : 'No scheduled sessions')}</h2>
        {athlete || program ? <Button size="sm" onClick={() => update({ athlete: '', program: '' })}>{t('Clear filters')}</Button>
          : <Link className="trainer-action" to="/trainer/programs">{t('Programs')}</Link>}</section>
      : <section className="trainer-calendar-days" aria-label={t('Weekly schedule')}>{[...days].map(([date, items]) => <article key={date}
        data-empty={!items.length} data-today={date === view.today}>
        <h2><time dateTime={date} aria-current={date === view.today ? 'date' : undefined}>{fmtDate(date, true)}</time></h2>
        {items.length ? <TrainerAgendaRows items={items} people={people} context={context} showWeek /> : <span aria-hidden="true" className="muted">—</span>}
      </article>)}</section>
    )}
  </main>
}
