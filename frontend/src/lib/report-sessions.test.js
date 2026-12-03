import { describe, expect, it } from 'vitest'
import { reportData } from './report.js'
import { reportPrintHTML } from './report-print.js'

const today = '2026-12-02'
const start = Date.parse(today + 'T15:00:00Z')
const run = { id: 'run', d: today, sport: 'run', activity: 'running', start, end: start + 120000, seconds: 120 }
const sparse = { ...run, id: 'ride', sport: 'ride', activity: 'cycling', start: start + 600000, end: start + 720000 }
const state = { workouts: [], activities: {}, unit: 'kg' }

describe('cross-device session reports', () => {
  it('uses the same metric schema for rich and sparse records and keeps measured zero', () => {
    const healthRows = [run, { ...run, id: 'full', meters: 300, kcal: 0, avgHr: 130, sourceName: '<private>' }, sparse]
    const data = reportData(state, { today, healthRows })
    expect(data.sessionReport.coverage).toEqual({ seconds: 2, meters: 1, kcal: 1, avgHr: 1, maxHr: 0 })
    expect(data.sessionReport.sessions).toMatchObject([
      { meters: 300, kcal: 0, avgHr: 130, maxHr: null, sourceName: '<private>' },
      { meters: null, kcal: null, avgHr: null, maxHr: null },
    ])
    const html = reportPrintHTML(state, { today, healthRows })
    expect(html).toContain('2 workouts')
    expect(html).toContain('0/2')
    expect(html).toContain('<td>0</td>')
    expect(html).toContain('<td>—</td>')
    expect(html).not.toContain('private')
  })

  it('keeps linked strength as one session with the watch duration and VANT sets', () => {
    const workout = { id: 'gym', name: 'Squat day', d: today, start, end: start + 120000,
      entries: [{ id: 'squat', sets: [{ r: 5, w: 100, done: true }] }] }
    const healthRows = [{ ...run, sport: 'strength', completedWorkoutId: 'gym', seconds: 90, kcal: 100 }]
    const data = reportData({ ...state, workouts: [workout] }, { today, healthRows })
    expect(data.sessionReport.sessions).toMatchObject([{ source: 'linked', seconds: 90, kcal: 100 }])
    expect(data.workouts[0].entries).toBe(workout.entries)
  })
})

describe('cross-device recovery reports', () => {
  const recovery = { daily: [
    { d: '2026-12-01', sleep: 21600, restingHr: 52, phases: { asleep_unspecified: 21600 } },
    { d: today, sleep: 28800, hrv: 49, respiratoryRate: 16,
      phases: { asleep_core: 14400, asleep_deep: 7200, asleep_rem: 7200 } },
  ] }

  it('uses only measured days, keeps SDNN separate and never infers absent sleep stages', () => {
    const report = reportData(state, { range: '7d', today, recovery }).recovery
    expect(report.metrics.map(({ observedDays, selectedDays, average }) => [observedDays, selectedDays, average]))
      .toEqual([[2, 7, 25200], [1, 7, 49], [1, 7, 52], [1, 7, 16]])
    expect(report.daily[0].hrv).toBeNull()
    expect(report.daily[0].phases).toEqual([{ label: 'Unspecified sleep', seconds: 21600 }])
    const html = reportPrintHTML(state, { range: '7d', today, recovery })
    expect(html).toContain('HRV (SDNN)')
    expect(html).toContain('1 of 7 days')
    expect(html).toContain('Unspecified sleep')
    expect(html).toContain('16 breaths/min')
    expect(reportPrintHTML(state, { today })).not.toContain('Sleep and recovery')
  })

  it('identifies an incomplete export and a fetch failure', () => {
    expect(reportPrintHTML(state, { today, recovery: { truncated: true } })).toContain('Only complete days')
    expect(reportPrintHTML(state, { today, recovery: { error: true } })).toContain('could not be loaded')
  })
})
