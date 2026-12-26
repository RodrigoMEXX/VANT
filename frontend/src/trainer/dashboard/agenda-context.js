const DAY = 86400000

export const validAgendaDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date
export const shiftAgendaDate = (date, days) => new Date(Date.parse(date) + DAY * days).toISOString().slice(0, 10)
export const agendaMonday = date => shiftAgendaDate(date, -((new Date(date).getUTCDay() + 6) % 7))
export const weekDates = date => Array.from({ length: 7 }, (_, index) => shiftAgendaDate(date, index))

export const agendaStatus = {
  scheduled: 'Scheduled',
  completed: 'Session completed',
  partial: 'Partial',
  rescheduled: 'Session rescheduled',
  pending: 'Awaiting acceptance',
  'in-progress': 'In progress',
  missed: 'Session not performed',
  excused: 'Session excused',
  unknown: 'Status unverified',
}

export function agendaEntryOrder(a, b) {
  return a.date.localeCompare(b.date) || Number(a.pending) - Number(b.pending) ||
    a.memberId.localeCompare(b.memberId) || a.position - b.position || a.id.localeCompare(b.id)
}

export const isUpcomingAgendaEntry = item => !item.pending && item.bindingVerified !== false &&
  ['scheduled', 'rescheduled', 'in-progress'].includes(item.status)

export function agendaReturn(search) {
  if (search.get('from') !== 'calendar') return search.get('from') === 'home' ? '/trainer/home' : null
  const filters = new URLSearchParams()
  for (const [context, filter] of [['week', 'week'], ['athlete', 'athlete'], ['program', 'program'], ['panel', 'panel']]) {
    if (search.get(context)) filters.set(filter, search.get(context))
  }
  return '/trainer/calendar' + (filters.size ? '?' + filters : '')
}

export function agendaEntryLink(item, context) {
  const member = encodeURIComponent(item.memberId)
  const query = new URLSearchParams(context)
  if (item.date) query.set('date', item.date)
  if (item.routineId && item.revision) {
    query.set('routine', item.routineId)
    query.set('revision', item.revision)
    return '/trainer/calendar/session/' + member + '?' + query
  }
  query.set('tab', item.pending ? 'activity' : 'plan')
  if (item.suggestionId) query.set('suggestion', item.suggestionId)
  return '/trainer/athletes/' + member + '?' + query
}

export function attentionLink(memberId, flag, levels) {
  const base = '/trainer/athletes/' + encodeURIComponent(memberId)
  if (flag.kind === 'pending') return base + '?tab=activity&from=home'
  if (flag.kind === 'weight') return base + '?tab=body&from=home'
  if (flag.kind === 'inactive' && levels?.workouts && levels.workouts !== 'off') return base + '?tab=workouts&from=home'
  if (flag.kind === 'missed' && flag.days?.length === 1 && validAgendaDate(flag.days[0]) &&
      levels?.plans && levels.plans !== 'off') {
    return '/trainer/calendar?' + new URLSearchParams({ week: agendaMonday(flag.days[0]), athlete: memberId })
  }
  return base + '?filter=attention&from=home'
}
