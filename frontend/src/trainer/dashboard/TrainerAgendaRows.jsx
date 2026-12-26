import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import { fmtDate } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { agendaEntryLink, agendaStatus } from './agenda-context.js'

export default function TrainerAgendaRows({ items, people, context, showWeek = false }) {
  return <div className="trainer-agenda-list">
    {items.map(item => <Link key={item.id} data-agenda-item to={agendaEntryLink(item, context)}>
      <span className="trainer-row-copy">
        <strong>{item.name || t('Session')}</strong>
        <small>{[people?.get(item.memberId)?.member.name, item.programName, showWeek && t('Week {0}', item.week)].filter(Boolean).join(' · ')}</small>
        <small>{[item.slotLabel, item.total > 1 && t('Session {0} of {1}', item.position, item.total)].filter(Boolean).join(' · ')}</small>
        <span className="trainer-agenda-status" data-status={item.status}>{t(item.bindingVerified === false ? 'Link unverified' : agendaStatus[item.status] || agendaStatus.unknown)}
          {item.sourceDate && <small>{t('Moved from {0}', fmtDate(item.sourceDate, true))}</small>}
        </span>
      </span>
      <Icon name="chevronRight" />
    </Link>)}
  </div>
}
