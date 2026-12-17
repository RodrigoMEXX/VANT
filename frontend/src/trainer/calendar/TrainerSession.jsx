import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { PreviewSession } from '../../components/StartSheets.jsx'
import { WorkoutCard } from '../../components/TrainerMember.jsx'
import { Button } from '../../components/ui.jsx'
import { fmtDate } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { getAgendaSession, trainerError } from '../../lib/trainer-api.js'
import { useStore } from '../../store/useStore.js'
import { useMemberAccess } from '../use-member-access.js'
import TrainerPageHeader from '../TrainerPageHeader.jsx'
import { agendaReturn, agendaStatus, validAgendaDate } from '../dashboard/agenda-context.js'

export default function TrainerSession() {
  const { id } = useParams()
  const location = useLocation()
  const ownerId = useStore(state => state.user?.id)
  return <Session key={JSON.stringify([ownerId, id, location.search])} id={id} query={new URLSearchParams(location.search)} />
}

function Session({ id, query }) {
  const date = query.get('date')
  const routine = query.get('routine')
  const revision = query.get('revision')
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const valid = validAgendaDate(date) && !!routine && !!revision
  useEffect(() => {
    if (!valid) return
    const controller = new AbortController()
    getAgendaSession(id, { date, routine, revision }, controller.signal).then(response => {
      if (!controller.signal.aborted) setResult(response)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure)
    })
    return () => controller.abort()
  }, [id, date, routine, revision, valid, attempt])

  useMemberAccess(id, failure => {
    setResult(null)
    setError(failure)
  }, { enabled: !!result && !error, category: 'plans' })

  const memberUrl = '/trainer/athletes/' + encodeURIComponent(id)
  const profile = new URLSearchParams(query)
  profile.delete('routine')
  profile.delete('revision')
  profile.set('tab', 'plan')
  const fallback = memberUrl + '?' + profile
  if (!valid || (result && !result.session)) {
    profile.set('sessionChanged', '1')
    return <Navigate replace to={memberUrl + '?' + profile} />
  }
  const back = agendaReturn(query) || '/trainer/calendar'
  const requestsUrl = new URLSearchParams(back.startsWith('/trainer/calendar?') ? back.split('?')[1] : '')
  if (!requestsUrl.has('week')) requestsUrl.set('week', date)
  requestsUrl.set('panel', 'requests')
  const session = result?.session
  const editor = new URLSearchParams({ date, session: routine, from: query.get('from') || 'calendar' })
  for (const key of ['week', 'athlete', 'program', 'panel']) {
    if (query.has(key)) editor.set(key, query.get(key))
  }
  const actions = <Link className="trainer-action" to={back}>{t(query.get('from') === 'home' ? 'Back to overview' : 'Back to calendar')}</Link>
  return <main className="trainer-home trainer-session">
    <TrainerPageHeader title={session?.name || t('Session')} context={result?.member?.name}
      status={<p><time dateTime={date}>{fmtDate(date, true)}</time>{session && <>
        {' · '}{[session.programName, t('Week {0}', session.week), session.slotLabel, session.prescriptionVersion != null && t('Version {0}', session.prescriptionVersion), session.total > 1 && t('Session {0} of {1}', session.position, session.total)].filter(Boolean).join(' · ')}
      </>}</p>} actions={actions} />
    {!result && !error && <p role="status" className="trainer-empty">{t('Loading…')}</p>}
    {error && <div className="trainer-empty"><p role="alert">{trainerError(error)}</p>
      {![401, 403, 404].includes(error.status) && <Button size="sm" onClick={() => { setError(null); setAttempt(value => value + 1) }}>{t('Retry')}</Button>}
    </div>}
    {session && <>
      <div className="trainer-session-actions">
        <span className="trainer-agenda-status" data-status={session.status}>{t(session.bindingVerified === false ? 'Link unverified' : agendaStatus[session.status])}
          {session.sourceDate && <small>{t('Moved from {0}', fmtDate(session.sourceDate, true))}</small>}
        </span>
        <Link className="trainer-action" to={fallback}>{t('Athlete profile')}</Link>
        {result.editable && !result.result && <Link className="trainer-action"
          to={'/trainer/programs/assigned/' + encodeURIComponent(id) + '?' + editor}
          state={{ athleteName: result.member.name }}>{t('Edit prescription')}</Link>}
        <Link className="trainer-action" to={'/trainer/calendar?' + requestsUrl}>{t('Session change requests')}</Link>
      </div>
      <section className="trainer-panel">
        <h2>{t('Prescription')}</h2>
        <PreviewSession st={{ ...result.prescription, workouts: [] }} ids={[session.routineId]} date={session.prescriptionDate || date} supervised readOnly prescriptionOnly />
      </section>
      {result.result && <section className="trainer-panel">
        <h2>{t('Training log')}</h2>
        <WorkoutCard w={result.result.record} d={result.result} comments={[]} initialOpen />
      </section>}
      {!result.result && session.status === 'unknown' && <p className="muted">{t('No training log could be verified for this session.')}</p>}
    </>}
  </main>
}
