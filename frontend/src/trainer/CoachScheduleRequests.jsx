import { useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useVisibleProjection } from './dashboard/useVisibleProjection.js'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.js'
import { scheduleRequestReason } from '../lib/schedule-requests.js'
import { Button, Section } from '../components/ui.jsx'

const PATH = '/api/trainer/schedule-requests'
const refreshOnError = new Set(['target-past', 'schedule-changed', 'connection-changed', 'no-request', 'request-closed', 'outside-week', 'active-session', 'level'])

export default function CoachScheduleRequests({ members, ...props }) {
  const ownerId = useStore(state => state.user?.id)
  if (!ownerId) return null
  // Discard the entire view, including pending actions, when access changes.
  const grants = members?.filter(row => !row.paused && row.levels?.plans && row.levels.plans !== 'off')
    .map(row => [row.member.id, row.grantId, row.levels.plans])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  const scope = JSON.stringify([ownerId, grants])
  return <RequestList key={scope} ownerId={ownerId} grants={grants} {...props} />
}

function RequestList({ ownerId, grants, onChanged, compact = false }) {
  const [dismissed, setDismissed] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const mounted = useRef(false)
  const pendingAnswer = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const { result, retry } = useVisibleProjection(ownerId, async signal => {
    const data = await api(PATH, { signal, cache: 'no-store' })
    if (!Array.isArray(data.requests)) throw new Error()
    return data.requests.filter(row => !grants || grants.some(([id]) => id === row.member?.id))
  }, { ownerId, budget: 'schedule-requests' })
  const requests = (result?.data || []).filter(row => !dismissed.includes(row.id))
  const error = message || (result?.error ? t('Could not load schedule requests.') : '')
  const refresh = () => { setMessage(''); retry() }

  const answer = async (id, accept) => {
    // A second click can arrive before React commits the disabled buttons.
    if (pendingAnswer.current) return
    pendingAnswer.current = true
    setBusy(id)
    setMessage('')
    try {
      await api(PATH + '/answer', { method: 'POST', body: JSON.stringify({ id, accept }) })
      if (!mounted.current) return
      setDismissed(ids => [...ids, id])
      onChanged?.()
    } catch (e) {
      if (!mounted.current) return
      const code = e?.data?.code
      if ([401, 403, 404, 409].includes(e?.status) || refreshOnError.has(code)) retry()
      setMessage(scheduleRequestReason(code) || t('Could not resolve the request. Refresh the list and try again.'))
    } finally {
      pendingAnswer.current = false
      if (mounted.current) setBusy('')
    }
  }
  const pending = requests.filter(request => request.status === 'pending')
  const expired = requests.filter(request => request.needsClosure && ['expired', 'superseded'].includes(request.status))
  const row = (request, stale = false) => <div className="lrow tr-req" key={request.id}>
    <span className="lrow-m">
      <span className="lrow-t">{request.member?.name} · {request.routineName}</span>
      <span className="lrow-s">{fmtDate(request.sourceDate, true)} → {fmtDate(request.targetDate, true)}</span>
      {(request.reason || !request.sameWeek) && <span className="lrow-s">{scheduleRequestReason(request.reason || 'outside-week')}</span>}
      {request.canReplan && request.member?.id && <Link className="trainer-action" to={'/trainer/programs/assigned/' + encodeURIComponent(request.member.id) + '?' + new URLSearchParams({ date: request.sourceDate, session: request.routineId, from: 'calendar', week: request.sourceDate, panel: 'requests' })}
        state={{ athleteName: request.member.name }}>{t('Open programme builder')}</Link>}
    </span>
    {!stale && request.sameWeek && request.canApply !== false && <Button size="xs" variant="tinted" disabled={!!busy} onClick={() => answer(request.id, true)}>{t('Approve')}</Button>}
    <Button size="xs" variant="plain" disabled={!!busy} onClick={() => answer(request.id, false)}>{t(stale ? 'Close request' : 'Reject')}</Button>
  </div>
  const content = <Section title={compact ? undefined : t('Session change requests')}>
    {error && <p role="alert" className="small muted">{error}</p>}
    {!pending.length && !expired.length && !error && <p className="small muted">{t('No pending requests.')}</p>}
    {pending.map(request => row(request))}
    {!!expired.length && <>
      <h3 className="small muted">{t('Expired requests')}</h3>
      {expired.map(request => row(request, true))}
    </>}
    <Button size="xs" variant="plain" disabled={!!busy} onClick={() => refresh()}>{t('Refresh requests')}</Button>
  </Section>
  if (!compact) return content
  const count = pending.length + expired.length
  return <details className="tr-schedule-requests" open={count > 0 || !!error || dismissed.length > 0}>
    <summary>{t('Session change requests')}{count > 0 && ` (${count})`}</summary>
    {content}
  </details>
}
