import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { fmtDate, todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { flagText, trainerRoles } from '../lib/trainer-api.js'
import { useStore } from '../store/useStore.js'
import TrainerPageHeader from './TrainerPageHeader.jsx'
import TrainerAgendaRows from './dashboard/TrainerAgendaRows.jsx'
import { agendaEntryOrder, attentionLink } from './dashboard/agenda-context.js'
import { trainerSummary, visibleAttentionFlags } from './dashboard/selectors.js'
import { useTrainerMembers } from './dashboard/useTrainerMembers.js'

export default function TrainerHome() {
  const ownerId = useStore(state => state.user?.id)
  const config = useStore(state => state.config)
  const { view, retry } = useTrainerMembers(ownerId, todayISO())
  const people = new Map(view.members.map(item => [item.member.id, item]))
  const attention = [...people.values()].filter(item => !item.paused && visibleAttentionFlags(item).length)
  const agenda = [...view.agenda].sort(agendaEntryOrder)
  const summary = trainerSummary(view.members)
  const metrics = [
    ['active', 'Linked athletes', summary.active],
    ['recorded', 'Sessions recorded', summary.recorded],
    ['planned', 'Planned athlete-days', summary.plannedDays],
  ]
  const ready = view.status === 'ready'
  return <main className="trainer-home" data-state={ready && !view.members.length ? 'empty' : view.status} aria-busy={view.status === 'loading'}>
    <TrainerPageHeader title={t('Overview')} status={<p><time dateTime={view.today}>{fmtDate(view.today, true)}</time></p>} />
    {view.status === 'loading' && <p role="status" className="trainer-empty">{t('Loading…')}</p>}
    {view.status === 'error' && <div className="trainer-empty"><p role="alert">{t('Could not load the overview.')}</p>
      <Button size="sm" onClick={retry}>{t('Retry')}</Button></div>}
    {ready && !view.members.length && <section className="trainer-empty">
      <h2>{t('Nobody connected yet')}</h2>
      <Link className="trainer-action" to="/trainer/athletes">{t(trainerRoles(config).trainer ? 'Connect a member' : 'View athletes')}</Link>
    </section>}
    {ready && view.members.length > 0 && <>
      <section className="trainer-metrics" aria-labelledby="trainer-metrics-title">
        <header><h2 id="trainer-metrics-title">{t('This week')}</h2><p id="trainer-metrics-context">
          {t('Counts follow each athlete’s week. A dash indicates no shared value.')}
        </p></header>
        <dl className="trainer-summary-grid" aria-describedby="trainer-metrics-context">
          {metrics.map(([id, label, value]) => <div key={id} data-summary={id}>
            <dt>{t(label)}</dt><dd>{value ?? '—'}</dd>
          </div>)}
        </dl>
      </section>
      <div className="trainer-dashboard-columns">
        <section className="trainer-panel">
          <header className="trainer-panel-heading"><h2>{t('Needs attention')} <span>{summary.attention}</span></h2>
            <Link to="/trainer/athletes?filter=attention">{t('View athletes')}</Link></header>
          {attention.length ? <div className="trainer-attention-list">{attention.flatMap(item =>
            visibleAttentionFlags(item).map((flag, index) => <Link key={JSON.stringify([item.member.id, flag.kind, index])}
              to={attentionLink(item.member.id, flag, item.levels)}>
              <span className="trainer-row-copy"><strong>{item.member.name}</strong>
                <small>{flagText(flag, item.exNames, item.summary?.unit).text}</small></span>
              <Icon name="chevronRight" />
            </Link>))}</div> : <p className="muted">{t('No alerts to review.')}</p>}
        </section>
        <section className="trainer-panel">
          <header className="trainer-panel-heading"><h2>{t('Today’s sessions')} <span>{agenda.filter(item => !item.pending).length}</span></h2>
            <Link to="/trainer/calendar">{t('Open calendar')}</Link></header>
          {agenda.length ? <TrainerAgendaRows items={agenda} people={people} context={{ from: 'home' }} /> : <p className="muted">{t('No sessions scheduled today.')}</p>}
        </section>
      </div>
    </>}
  </main>
}

export function TrainerSection({ title, text }) {
  return <main className="trainer-home"><TrainerPageHeader title={t(title)} status={text && <p>{t(text)}</p>} /></main>
}
