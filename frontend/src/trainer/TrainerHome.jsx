import { Link } from 'react-router-dom'
import { t } from '../lib/i18n.js'

const CARDS = [
  { to: '/trainer/athletes', title: 'Athletes', text: 'Review your athletes and the work that needs attention.' },
  { to: '/trainer/programs', title: 'Programs', text: 'Build and organize training plans.' },
  { to: '/trainer/calendar', title: 'Calendar', text: 'See upcoming sessions and important dates.' },
]

export default function TrainerHome() {
  return (
    <main className="trainer-home">
      <header className="trainer-heading">
        <p className="trainer-eyebrow">{t('Trainer workspace')}</p>
        <h1>{t('Overview')}</h1>
        <p>{t('Your athletes, programs, and schedule in one place.')}</p>
      </header>
      <section className="trainer-home-grid" aria-label={t('Trainer shortcuts')}>
        {CARDS.map(card => (
          <Link className="trainer-home-card" to={card.to} key={card.to}>
            <strong>{t(card.title)}</strong>
            <span>{t(card.text)}</span>
          </Link>
        ))}
      </section>
    </main>
  )
}

export function TrainerSection({ title, text }) {
  return (
    <main className="trainer-home">
      <header className="trainer-heading">
        <p className="trainer-eyebrow">{t('Trainer workspace')}</p>
        <h1>{t(title)}</h1>
        {text && <p>{t(text)}</p>}
      </header>
    </main>
  )
}
