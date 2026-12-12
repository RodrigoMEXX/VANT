const DAY = 86400000
const isISO = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
const atNoon = value => Date.parse(`${value}T12:00:00Z`)
const addDays = (value, days) => new Date(atNoon(value) + days * DAY).toISOString().slice(0, 10)
const daysBetween = (from, to) => Math.round((atNoon(to) - atNoon(from)) / DAY)
const weekday = value => new Date(atNoon(value)).getUTCDay()
const mondayOf = value => addDays(value, -((weekday(value) + 6) % 7))

export function assignmentWeek(assignment, date) {
  const start = assignment?.startDate
  if (!isISO(start) || !isISO(date) || date < start) return 0
  const initial = Math.max(1, Math.round(Number(assignment.initialWeek) || 1))
  return initial + Math.floor((assignment.startMode === 'exact' ? daysBetween(start, date) + (Number(assignment.startDayOffset) || 0) : daysBetween(mondayOf(start), date)) / 7)
}

const asList = value => Array.isArray(value) ? value : []

export const visibleAttentionFlags = member => asList(member?.summary?.flags).filter(flag => {
  if (!flag?.kind || flag.kind === 'pr') return false
  if (flag.kind === 'pending') return true
  if (flag.kind === 'weight') return member.summary?.shares?.includes('bodyweight') && member.levels?.bodyweight !== 'off'
  return member.summary?.shares?.includes('metrics') && member.levels?.metrics !== 'off'
})

/** Counts describe the visible weekly projections, which may use different week starts. */
export function trainerSummary(members) {
  const live = asList(members).filter(member => member && !member.paused)
  let recorded = null, plannedDays = null
  const seen = new Set()
  for (const member of live) {
    if (member.levels?.metrics === 'off' || !member.summary?.shares?.includes('metrics')) continue
    const week = member.summary.week
    if (!week || seen.has(member.member.id)) continue
    seen.add(member.member.id)
    if (Number.isInteger(week?.done) && week.done >= 0) recorded = (recorded ?? 0) + week.done
    if (Number.isInteger(week?.planned) && week.planned >= 0) plannedDays = (plannedDays ?? 0) + week.planned
  }
  return {
    active: new Set(live.map(item => item.member.id)).size,
    recorded,
    plannedDays,
    attention: new Set(live.filter(member => visibleAttentionFlags(member).length).map(item => item.member.id)).size,
  }
}
