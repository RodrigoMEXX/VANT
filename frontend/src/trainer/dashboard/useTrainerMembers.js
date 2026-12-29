import { todayISO } from '../../lib/format.js'
import { getMembers } from '../../lib/trainer-api.js'
import { useVisibleProjection } from './useVisibleProjection.js'

export function useTrainerMembers(ownerId, agendaFrom, agendaTo, callbacks) {
  const key = ownerId ? JSON.stringify([ownerId, agendaFrom, agendaTo]) : null
  const { result, retry, refreshSilently } = useVisibleProjection(key, async signal => {
    const data = await getMembers(agendaFrom ? { from: agendaFrom, to: agendaTo } : undefined, signal)
    if (!Array.isArray(data?.members) || data.members.some(row => !row?.member?.id || !row.levels ||
      typeof row.levels !== 'object' || Array.isArray(row.levels))) {
      throw new Error()
    }
    return data
  }, { ...callbacks, ownerId })

  const data = result?.data
  const view = {
    status: result?.status || 'loading',
    agenda: Array.isArray(data?.agenda) ? data.agenda : [],
    hasAgenda: Array.isArray(data?.agenda),
    members: data?.members || [],
    today: data?.today || todayISO(),
    data,
  }
  return { view, retry, refreshSilently }
}
