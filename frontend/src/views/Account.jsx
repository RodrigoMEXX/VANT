import { useNavigate } from 'react-router-dom'
import { AvatarFace } from '../components/Avatar.jsx'
import Icon from '../components/Icon.jsx'
import { openPreferredName } from '../components/PasswordAuth.jsx'
import { StreakFlame } from '../components/Streak.jsx'
import { Row, Section } from '../components/ui.jsx'
import { t } from '../lib/i18n.js'
import { isOn } from '../lib/modules.js'
import { streakInfo } from '../lib/streak.js'
import { supervisedOf } from '../lib/supervised.js'
import { calendarSheet } from '../sheets.jsx'
import { useStore } from '../store/useStore.js'

export default function Account() {
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const S = useStore(s => s.S)
  const supervised = useStore(supervisedOf)
  const count = isOn(S, 'motivation') ? streakInfo(S).current : null
  const name = user?.preferredName || user?.name || t('Guest')

  return <div className="narrow">
    <div className="hdr vant-account-header">
      <h1>{t('Account')}</h1>
      {count != null && <button type="button" className="home-streak" aria-label={t('{0} week streak', count)}
        aria-haspopup={!supervised ? 'dialog' : undefined} onClick={() => supervised ? nav('/stats') : calendarSheet()}>
        <span className="streak-flame-wrap" aria-hidden="true"><StreakFlame lit={count > 0} /></span><span>{count}</span>
      </button>}
    </div>
    <Section>
      <button type="button" className="lrow tap sp-acct vant-account-profile" onClick={() => user ? openPreferredName(user) : nav('/settings/account')}>
        <AvatarFace name={user ? name : null} />
        <span className="lrow-m"><span className="lrow-t">{name}</span><span className="lrow-s">{t(user ? 'Edit profile' : 'Account, devices and sync')}</span></span>
        <Icon name="chevronRight" className="lrow-c" />
      </button>
    </Section>
    <Section>
      <Row icon="gear" title={t('Settings')} accessory="chevron" tour="settings-gear" onClick={() => nav('/settings')} />
      <Row icon="bell" title={t('Notifications')} accessory="chevron" onClick={() => nav('/settings/reminders')} />
      <Row icon="shield" title={t('Privacy & data')} accessory="chevron" onClick={() => nav('/settings/data')} />
    </Section>
  </div>
}
