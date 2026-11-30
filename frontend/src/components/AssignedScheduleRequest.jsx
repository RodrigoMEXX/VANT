import { useEffect, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { api } from '../lib/api.js'
import { fmtDate, todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { Button } from './ui.jsx'

const PATH = '/api/sharing/schedule-requests'
const STATUS = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' }

export function useAssignedScheduleRequests(enabled = true, refresh = 0) {
  const [data, setData] = useState({ requests: [], error: false })
  useEffect(() => {
    if (!enabled) return
    let current = true
    api(PATH).then(({ requests }) => {
      if (current) setData({ requests: Array.isArray(requests) ? requests : [], error: false })
    }).catch(() => {
      if (current) setData(previous => ({ ...previous, error: true }))
    })
    return () => { current = false }
  }, [enabled, refresh])
  return data
}

export function AssignedRequestStatus({ request }) {
  const status = STATUS[request?.status]
  if (!status) return null
  return <span className={'tag' + (request.status === 'accepted' ? ' acc' : '')}>{t(status)}</span>
}

export function AssignedScheduleRequests() {
  // A date request sheet can close immediately after a successful submission.
  const sheetCount = useUI(s => s.sheets.length)
  const { requests, error } = useAssignedScheduleRequests(sheetCount === 0, sheetCount)
  if (!requests.length && !error) return null
  return <section aria-label={t('Schedule requests')}>
    <h2 className="sec">{t('Schedule requests')}</h2>
    {error && <p className="small dim">{t('Could not load schedule requests.')}</p>}
    <div className="list">
      {requests.map(request => <div className="lrow" key={request.id}>
        <span className="lrow-m">
          <span className="lrow-t">{request.routineName}</span>
          <span className="lrow-s">{fmtDate(request.sourceDate, true)} → {fmtDate(request.targetDate, true)}</span>
        </span>
        <AssignedRequestStatus request={request} />
      </div>)}
    </div>
  </section>
}

function RequestSheet({ sourceDate, routine, close }) {
  const [targetDate, setTargetDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const min = todayISO()
  const valid = targetDate >= min && targetDate !== sourceDate
  const send = async event => {
    event.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(false)
    try {
      await api('/api/sharing/schedule-request', {
        method: 'POST',
        body: JSON.stringify({ sourceDate, targetDate, routineId: routine.id }),
      })
      close()
      useUI.getState().toast(t('Schedule request sent'))
      useStore.getState().pullState?.()
    } catch {
      setError(true)
      setBusy(false)
    }
  }
  return <form onSubmit={send}>
    <h3>{t('Request a change')}</h3>
    <p className="muted">{routine.name} · {fmtDate(sourceDate, true)}</p>
    <label>
      <span className="small">{t('Requested date')}</span>
      <input className="input" type="date" required min={min} value={targetDate} onChange={event => setTargetDate(event.target.value)} />
    </label>
    {error && <p className="small" role="alert">{t('Could not send the schedule request. Try again.')}</p>}
    <div className="list" style={{ marginTop: 16 }}>
      <Button type="submit" variant="primary" disabled={!valid || busy}>{t(busy ? 'Sending…' : 'Send request')}</Button>
      <Button variant="ghost" disabled={busy} onClick={close}>{t('Cancel')}</Button>
    </div>
  </form>
}

export const assignedScheduleRequestSheet = (sourceDate, routine) => useUI.getState().openSheet(close =>
  <RequestSheet sourceDate={sourceDate} routine={routine} close={close} />)
