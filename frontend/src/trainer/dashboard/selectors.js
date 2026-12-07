const DAY = 86400000
const isISO = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
const atNoon = value => Date.parse(`${value}T12:00:00Z`)
const addDays = (value, days) => new Date(atNoon(value) + days * DAY).toISOString().slice(0, 10)
const daysBetween = (from, to) => Math.round((atNoon(to) - atNoon(from)) / DAY)
const weekday = value => new Date(atNoon(value)).getUTCDay()
const mondayOf = value => addDays(value, -((weekday(value) + 6) % 7))
const slotRank = slot => ({ AM: 0, PM: 1, custom: 2 }[slot] ?? 3)

export function assignmentWeek(assignment, date) {
  const start = assignment?.startDate
  if (!isISO(start) || !isISO(date) || date < start) return 0
  const initial = Math.max(1, Math.round(Number(assignment.initialWeek) || 1))
  return initial + Math.floor((assignment.startMode === 'exact' ? daysBetween(start, date) + (Number(assignment.startDayOffset) || 0) : daysBetween(mondayOf(start), date)) / 7)
}

const asMap = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
const asList = value => Array.isArray(value) ? value : []

export const visibleAttentionFlags = member => asList(member?.summary?.flags).filter(flag => {
  if (!flag?.kind || flag.kind === 'pr') return false
  if (flag.kind === 'pending') return true
  if (flag.kind === 'weight') return member.summary?.shares?.includes('bodyweight') && member.levels?.bodyweight !== 'off'
  return member.summary?.shares?.includes('metrics') && member.levels?.metrics !== 'off'
})

function programmeVersion(program, version) {
  if (!program) return null
  if (Number(program.published?.version) === Number(version)) return program.published
  if (program.versions?.[version]) return program.versions[version]
  if (Number(program.version) === Number(version)) return program
  return null
}

const rangeDates = (today, range) => {
  if (!isISO(today)) return []
  if (range && typeof range === 'object') {
    const from = isISO(range.from) ? range.from : today
    const to = isISO(range.to) ? range.to : from
    const length = Math.max(0, Math.min(366, daysBetween(from, to) + 1))
    return Array.from({ length }, (_, index) => addDays(from, index))
  }
  const length = Math.max(0, Math.min(366, Math.round(Number(range) || 1)))
  return Array.from({ length }, (_, index) => addDays(today, index))
}

/** Scheduled programme sessions derived only from trainer-owned assignments and programmes. */
export function trainerAgenda(assignments, programmes, today, range = 1) {
  const dates = rangeDates(today, range)
  const programs = asMap(programmes)
  const items = []
  for (const assignment of asList(assignments)) {
    if (!assignment || assignment.status !== 'active' || !isISO(assignment.startDate)) continue
    const snapshot = programmeVersion(programs[assignment.programId], assignment.version)
    if (!snapshot) continue
    const startWeek = mondayOf(assignment.startDate)
    const initialWeek = Math.max(1, Math.round(Number(assignment.initialWeek) || 1))
    for (const date of dates) {
      if (date < assignment.startDate) continue
      const elapsed = assignment.startMode === 'exact' ? daysBetween(assignment.startDate, date) + (Number(assignment.startDayOffset) || 0) : daysBetween(startWeek, date)
      const weekIndex = initialWeek - 1 + Math.floor(elapsed / 7)
      const plannedDay = assignment.startMode === 'exact' ? (1 + elapsed % 7) % 7 : weekday(date)
      const week = asList(snapshot.weeks)[weekIndex]
      if (!week) continue
      for (const session of asList(week.sessions)) {
        if (Number(session.weekday) !== plannedDay) continue
        items.push({
          id: `${assignment.id}:${date}:${session.id}`,
          assignmentId: assignment.id,
          memberId: assignment.memberId,
          programId: assignment.programId,
          version: assignment.version,
          date,
          week: weekIndex + 1,
          sessionId: session.id,
          name: session.name || 'Sesión',
          slot: session.slot || 'custom',
          slotLabel: session.slot === 'custom' ? session.slotLabel || '' : session.slot || '',
        })
      }
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || slotRank(a.slot) - slotRank(b.slot) || a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId))
}

/** Four privacy-safe overview numbers. Missing or unshared metrics never enter adherence. */
export function trainerSummary(members, assignments, today, programmes = null) {
  const live = asList(members).filter(member => member && !member.paused)
  let done = 0, planned = 0
  for (const member of live) {
    if (member.levels?.metrics === 'off' || !member.summary?.shares?.includes('metrics')) continue
    const week = member.summary?.week
    if (!week || !Number.isFinite(Number(week.planned)) || Number(week.planned) <= 0) continue
    planned += Number(week.planned)
    done += Math.max(0, Number(week.done) || 0)
  }
  const attention = live.filter(member => visibleAttentionFlags(member).length).length
  return {
    active: live.length,
    adherence: planned ? Math.round(done / planned * 100) : 0,
    attention,
    sessionsToday: programmes ? trainerAgenda(assignments, programmes, today, 1).length : 0,
  }
}
