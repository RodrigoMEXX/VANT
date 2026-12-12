import { useEffect, useState } from 'react'
import { todayISO } from '../../lib/format.js'
import { getMembers } from '../../lib/trainer-api.js'

export function useTrainerMembers(ownerId, agendaFrom, agendaTo) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    getMembers(agendaFrom ? { from: agendaFrom, to: agendaTo } : undefined).then(response => {
      if (live) setResult({ ownerId, attempt, agendaFrom, agendaTo, agenda: response.agenda || [], status: 'ready', members: response.members || [], today: response.today || todayISO() })
    }).catch(() => {
      if (live) setResult({ ownerId, attempt, agendaFrom, agendaTo, agenda: [], status: 'error', members: [], today: todayISO() })
    })
    return () => { live = false }
  }, [ownerId, attempt, agendaFrom, agendaTo])

  const view = result && result.ownerId === ownerId && result.attempt === attempt && result.agendaFrom === agendaFrom && result.agendaTo === agendaTo
    ? result : { status: 'loading', agenda: [], members: [], today: todayISO() }
  return { view, retry: () => setAttempt(value => value + 1) }
}
