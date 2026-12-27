import { describe, expect, it } from 'vitest'
import { coachTeam } from '../../../../api/trainers/coach-status.js'
import { GRACE_DAYS, occurrenceDate, zonedOccurrenceDay } from '../../../../api/trainers/occurrence-log.js'
import { closedAdherenceRange, presetRange } from './performance-range.js'

describe('closed profile adherence window', () => {
  it.each(['2026-12-27T00:00:00Z', '2026-12-27T23:59:59Z', '2027-01-03T00:30:00Z', '2028-03-01T04:30:00Z'])(
    'matches the server reporting dates and is closed across timezone boundaries at %s', stamp => {
    const now = Date.parse(stamp)
    const utcToday = stamp.slice(0, 10)
    const { from, to } = coachTeam([{ status: null, adherence: null }], now).adherence
    expect(closedAdherenceRange(utcToday)).toEqual({ from, to })
    expect(Date.parse(to) - Date.parse(from)).toBe(6 * 86400000)
    for (const zone of ['Etc/GMT+12', 'UTC', 'America/Mexico_City', 'Pacific/Kiritimati']) {
      expect(occurrenceDate(to, GRACE_DAYS) < zonedOccurrenceDay(zone, now)).toBe(true)
      const localToday = zonedOccurrenceDay(zone, now)
      const recent = presetRange(localToday, 7)
      expect(occurrenceDate(recent.from, GRACE_DAYS) < localToday).toBe(false)
    }
  })
})
