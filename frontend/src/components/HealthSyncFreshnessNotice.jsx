import { useEffect, useState } from 'react'
import { getLang } from '../lib/i18n.js'
import { MOBILE } from '../lib/mobile.js'
import { refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { HEALTHYSYNC_STORE_URL, healthSyncFreshness, isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import './HealthSyncFreshnessNotice.css'

const L = (en, es) => /^es(?:-|$)/i.test(getLang()) ? es : en

// Receives the owner's existing useHealthSync result. No additional API request on mount.
export default function HealthSyncFreshnessNotice({ health }) {
  const eligible = !MOBILE && isHealthSyncIPhone()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!eligible) return
    const update = () => { if (!document.hidden) setNow(Date.now()) }
    update()
    const interval = window.setInterval(update, 60_000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [eligible])
  // Math.max avoids momentarily treating a new upload as a future timestamp before the clock ticks.
  const stale = eligible ? healthSyncFreshness(health, Math.max(now, Date.now())) : null
  if (!stale) return null
  const last = new Date(stale.lastSync).toLocaleString(getLang() || undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return <aside className="vant-healthsync-freshness" aria-label={L('Health data update', 'Actualización de datos de Salud')}>
    <div className="vant-healthsync-freshness-copy">
      <strong>{L('Update your recovery data', 'Actualiza tu recuperación')}</strong>
      <p className="vant-healthsync-freshness-last">{L('Last records received:', 'Última recepción de registros:')} {last}</p>
      <p>{stale.reason === 'morning-sleep'
        ? L('Today’s sleep has not arrived yet.', 'Aún no hemos recibido el sueño de hoy.')
        : L('Your health data may be out of date.', 'Tus datos de Salud podrían estar desactualizados.')}</p>
      <p className="vant-healthsync-freshness-instructions">{L('In the App Store, tap Open, then Sync Last 24 Hours in HealthySync. Return to VANT when it finishes.', 'En App Store, pulsa Abrir y después Sync Last 24 Hours en HealthySync. Regresa a VANT cuando termine.')}</p>
    </div>
    <a className="btn tinted vant-healthsync-freshness-cta" href={HEALTHYSYNC_STORE_URL} target="_blank" rel="noopener noreferrer">
      {L('Sync now', 'Sincronizar ahora')} <span aria-hidden="true">↗</span>
    </a>
    <button type="button" className="btn ghost vant-healthsync-freshness-retry" onClick={() => refreshHealthWorkouts()}>
      {L('I already synced · Check again', 'Ya sincronicé · Comprobar')}
    </button>
  </aside>
}
