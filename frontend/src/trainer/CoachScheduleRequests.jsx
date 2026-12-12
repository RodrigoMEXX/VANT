import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.js'
import { Button, Section } from '../components/ui.jsx'

export default function CoachScheduleRequests({ onChanged, compact = false }) {
  const [requests, setRequests] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const refresh = useCallback(async signal => {
    try {
      const result = await api('/api/trainer/schedule-requests', { signal })
      if (!signal?.aborted) { setRequests(result.requests || []); setError('') }
    } catch {
      if (!signal?.aborted) setError('No se pudieron cargar las solicitudes.')
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const answer = async (id, accept) => {
    setBusy(id)
    setError('')
    try {
      await api('/api/trainer/schedule-requests/answer', { method: 'POST', body: JSON.stringify({ id, accept }) })
      setRequests(current => current.filter(request => request.id !== id))
      onChanged?.()
    } catch (e) {
      setError(e?.data?.code === 'outside-week'
        ? 'Esta solicitud requiere actualizar el programa desde el constructor.'
        : 'No se pudo resolver la solicitud. Actualiza la lista e inténtalo de nuevo.')
    } finally {
      setBusy('')
    }
  }
  const pending = requests.filter(request => request.status === 'pending')
  const content = <Section title={compact ? undefined : t("Session change requests")}>
    {error && <p role="alert" className="small muted">{error}</p>}
    {!pending.length && !error && <p className="small muted">No hay solicitudes pendientes.</p>}
    {pending.map(request => <div className="lrow tr-req" key={request.id}>
      <span className="lrow-m">
        <span className="lrow-t">{request.member?.name} · {request.routineName}</span>
        <span className="lrow-s">{fmtDate(request.sourceDate, true)} → {fmtDate(request.targetDate, true)}</span>
        {!request.sameWeek && <span className="lrow-s">Fuera de la semana programada. Ajusta el programa desde el constructor.</span>}
      </span>
      {request.sameWeek && request.canApply !== false && <Button size="xs" variant="tinted" disabled={!!busy} onClick={() => answer(request.id, true)}>Aprobar</Button>}
      <Button size="xs" variant="plain" disabled={!!busy} onClick={() => answer(request.id, false)}>Rechazar</Button>
    </div>)}
    <Button size="xs" variant="plain" disabled={!!busy} onClick={() => refresh()}>Actualizar solicitudes</Button>
  </Section>
  if (!compact) return content
  return <details className="tr-schedule-requests" open={pending.length > 0 || !!error}>
    <summary>{t('Session change requests')}{pending.length > 0 && ` (${pending.length})`}</summary>
    {content}
  </details>
}
