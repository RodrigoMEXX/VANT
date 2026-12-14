import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { offlineBuild } from '../lib/build-caps.js'
import { t } from '../lib/i18n.js'
import { connectHealthSharing, HEALTH_CONNECT_ROOT, stopHealthSharing, syncHealthSharing } from '../lib/health-connect-sharing.js'
import { useStore } from '../store/useStore.js'
import { Section, Row, Switch, Button } from './ui.jsx'

const CATEGORIES = {
  workouts: 'External workouts', recovery: 'Sleep and recovery', activity: 'Daily activity',
  body: 'Body measurements', advanced: 'Detailed sports samples',
}

export default function HealthConnectSharing({ userId }) {
  const [status, setStatus] = useState(null)
  const [scopes, setScopes] = useState([])
  const [history, setHistory] = useState(false)
  const [configure, setConfigure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirmErase, setConfirmErase] = useState(false)
  const [report, setReport] = useState(null)
  const alive = useRef(false)
  const current = useCallback(() => alive.current && useStore.getState().user?.id === userId, [userId])
  const refresh = useCallback(async () => {
    if (!userId || offlineBuild()) return
    const response = await api(HEALTH_CONNECT_ROOT).catch(() => null)
    if (current()) setStatus(response)
  }, [current, userId])
  useEffect(() => {
    alive.current = true
    refresh()
    return () => { alive.current = false }
  }, [refresh])

  async function act(task) {
    setBusy(true)
    setMessage('')
    try { await task() } catch (error) {
      const code = String(error?.message || '')
      if (code === 'health-https-required') setMessage(t('Connect to a VANT server using HTTPS first.'))
      else if (code === 'health-connection-required' || code === 'health-upload-401') {
        setMessage(t('Authorize Health Connect sharing on this phone.'))
        setConfigure(true)
      } else if (code === 'health-no-permissions') setMessage(t('No Health Connect read permissions were granted.'))
      else setMessage(t('Health Connect sync stopped. You can retry from the saved position.'))
    } finally { await refresh(); setBusy(false) }
  }

  async function sync() {
    setReport(await syncHealthSharing(userId, current))
  }

  if (!status?.enabled && !status?.scopes?.length) return null
  return <Section title={t('Health Connect sharing')}>
    <Row title={t('Server receipt')} subtitle={status.verifiedAt
      ? new Date(status.verifiedAt).toLocaleString() : t('No health data received yet')} />
    {status.connected && <Row title={t('Health Connect data received')} subtitle={t('{0} metric types received', status.metrics.length)} />}
    {status.enabled && (configure || !status.connected) && <>
      <p className="sect-f">{t('Choose the Health Connect categories to send to your VANT account.')}</p>
      <p className="sect-f">{t('Detailed series are kept for 90 days. Summaries and workout history are kept for 760 days.')}</p>
      {Object.entries(CATEGORIES).map(([scope, label]) => <Row key={scope} title={t(label)}
        accessory={<Switch checked={scopes.includes(scope)} disabled={busy} aria-label={t(label)}
          onChange={on => setScopes(old => on ? [...old, scope] : old.filter(value => value !== scope))} />} />)}
      <Row title={t('Import up to one year with history permission')}
        accessory={<Switch checked={history} disabled={busy} aria-label={t('Import up to one year with history permission')}
          onChange={setHistory} />} />
      <Button disabled={busy || scopes.length === 0} onClick={() => act(async () => {
        await connectHealthSharing(userId, scopes, history)
        setConfigure(false)
        await sync()
      })}>{t('Authorize and sync')}</Button>
    </>}
    {status.enabled && status.connected && <>
      <Button disabled={busy} onClick={() => act(sync)}>{t(report?.remaining ? 'Continue sync' : 'Sync now')}</Button>
      <Button disabled={busy} onClick={() => { setScopes(status.scopes); setConfigure(!configure) }}>{t('Change sharing permissions')}</Button>
      <Button disabled={busy} onClick={() => act(async () => {
        await stopHealthSharing()
        setReport(null)
      })}>{t('Disconnect Health Connect sharing')}</Button>
    </>}
    {status.scopes.length > 0 && <Button disabled={busy} onClick={() => setConfirmErase(true)}>{t('Delete imported Android health data')}</Button>}
    {confirmErase && <Row title={t('Delete the Android health data stored in VANT?')}
      accessory={<><Button disabled={busy} onClick={() => setConfirmErase(false)}>{t('Cancel')}</Button>
        <Button disabled={busy} onClick={() => act(async () => {
          await stopHealthSharing({ erase: true })
          setConfirmErase(false)
          setReport(null)
        })}>{t('Delete')}</Button></>} />}
    {message && <p className="sect-f" role="alert">{message}</p>}
    {report && <div className="sect-f" aria-live="polite">
      <p>{t('{0} records received and {1} discarded in this pass.', report.received, report.discarded)}</p>
      {report.remaining && <p>{t('More data is available. Keep the app open and continue sync.')}</p>}
      {report.missingPermissions > 0 && <p>{t('{0} data types are missing read permission.', report.missingPermissions)}</p>}
      {report.recoveries > 0 && <p>{t('A Health Connect cursor expired. A new historical scan is required.')}</p>}
    </div>}
  </Section>
}
