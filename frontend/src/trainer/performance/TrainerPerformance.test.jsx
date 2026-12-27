// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TrainerPerformance from './TrainerPerformance.jsx'

const api = vi.hoisted(() => ({ get: vi.fn(), getOccurrence: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async original => ({ ...(await original()), getMemberPerformance: api.get, getMemberOccurrence: api.getOccurrence }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root
const mount = (athleteId, onInspect = vi.fn()) => act(() =>
  root.render(<TrainerPerformance athleteId={athleteId} onInspect={onInspect} />))
const flush = () => act(async () => { await Promise.resolve() })
const button = name => [...host.querySelectorAll('button')].find(node => node.textContent.trim() === name)
const click = node => act(async () => node.click())
const sample = (value, observed = 1, eligible = 1) => ({ value, observed, eligible })
const result = (athleteId, { from, to }, sessions = 103) => ({
  athleteId, version: '1.0.0', range: { from, to }, coverage: { status: 'partial', sessions },
  summary: { sessions: sample(sessions), activeDays: sample(8), frequencyPerWeek: sample(5), durationSeconds: sample(3200),
    typicalDurationSeconds: sample(120), workSets: sample(20), reps: sample(90), strengthVolume: sample(0, 3, 5) },
  comparison: { status: 'available', range: { from, to }, metrics: { sessions: { previous: 1, delta: sessions - 1, percent: (sessions - 1) * 100 } } },
  timeline: [{ from, to, sessions, durationSeconds: sample(3000), strengthVolume: sample(0), complete: false, open: false }],
  exercises: [{ id: 'grouping', exerciseId: 'fake', name: 'Synthetic bench', side: 'L', equipment: 'dumbbell',
    loadConvention: 'per-limb', points: [{ date: from, loadKg: 35, estimate: { kg: 40, fromKg: 35, reps: 5, rir: 0, kind: 'estimated' } }] }],
})

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  api.get.mockReset()
  api.getOccurrence.mockReset()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('TrainerPerformance', () => {
  it('uses closed preset ranges, displays partial coverage and exposes exercise provenance', async () => {
    api.get.mockImplementation(async (id, range) => result(id, range))
    const inspect = vi.fn()
    mount('A', inspect)
    expect(host.textContent).toContain('Loading performance…')
    await flush()
    expect(host.textContent).toContain('103')
    expect(host.textContent).toContain('Partial coverage')
    expect(host.textContent).toContain('0 kg')
    expect(host.textContent).toContain('RIR 0')
    expect(host.textContent).toContain('Compared with')
    expect(host.querySelectorAll('[data-mosaic-metric]')).toHaveLength(8)
    expect(host.querySelector('[data-mosaic-metric=strengthVolume]')).toBeTruthy()
    expect(host.querySelectorAll('[data-period-group]')).toHaveLength(3)
    expect(host.querySelector('[data-period-group=activity] [data-mosaic-metric=sessions]')).toBeTruthy()
    expect(host.querySelector('[data-period-group=activity] [data-chart-variant=bars]')).toBeTruthy()
    expect(host.querySelector('[data-period-group=duration] [data-chart-variant=line]')).toBeTruthy()
    expect(host.querySelector('[data-period-group=strength] [data-mosaic-metric=strengthVolume]')).toBeTruthy()
    expect(host.querySelector('[data-coach-stack=performance-analysis] [data-performance-trends]')).toBeNull()
    expect(host.querySelector('[data-coach-stack=performance-detail] [data-performance-exercise]')).toBeTruthy()
    expect(host.querySelector('[data-performance-trends] [data-chart-tone=duration][data-chart-variant=line]')).toBeTruthy()
    expect(host.querySelector('[data-performance-trends] [data-chart-tone=strength][data-chart-variant=bars]')).toBeTruthy()
    expect(host.textContent).toContain('+10,200% vs. previous period')
    expect(host.textContent).toContain('Previous: 1 · Change: +102')
    const baseline = api.get.mock.calls[0][1]
    expect((Date.parse(baseline.to) - Date.parse(baseline.from)) / 86400000).toBe(27)
    expect(baseline.to < baseline.today).toBe(true)
    await click(button('7 days'))
    expect((Date.parse(api.get.mock.calls.at(-1)[1].to) - Date.parse(api.get.mock.calls.at(-1)[1].from)) / 86400000).toBe(6)
    await click(button('90 days'))
    expect((Date.parse(api.get.mock.calls.at(-1)[1].to) - Date.parse(api.get.mock.calls.at(-1)[1].from)) / 86400000).toBe(89)
    await click(host.querySelector('.tr-performance-values button'))
    expect(inspect).toHaveBeenCalledTimes(1)
  })

  it('shows planned and executed dose, opens the stored prescription and clears it when ranges change', async () => {
    const occurrence = { id: 'token-one', date: '2026-11-20', originalDate: '2026-11-19', deadline: '2026-11-27',
      zone: 'UTC', program: 'Synthetic', week: 1, version: 2, name: 'Morning fixture', state: 'partial', closed: true }
    api.get.mockImplementation(async (id, range) => ({
      ...result(id, range),
      adherence: { coverage: { status: 'partial', linkedWorkouts: 1, unlinkedWorkouts: 2 }, rows: [occurrence],
        summary: { adherence: { completed: 0, eligible: 2, percent: null }, planned: 2, additional: 1, partial: 1 },
        dose: { sets: { planned: 5, executed: 3, samples: 1, percent: 60 } } },
    }))
    api.getOccurrence.mockResolvedValue({ athleteId: 'A', occurrence,
      prescription: { unit: 'kg', routines: [{ id: 'r', name: 'Morning fixture', ex: [] }], customEx: [] },
      exerciseDoses: [], editable: true, decision: null })
    mount('A'); await flush()
    expect(host.textContent).toContain('Adherence and dose')
    expect(host.textContent).toContain('2 workouts without a verified link')
    expect(host.textContent).toContain('60 %')
    expect(host.querySelector('[data-adherence-ring]')).toBeNull()
    expect(host.querySelector('[data-dose-chart] [aria-valuenow="3"]')).toBeTruthy()
    await click(button('Morning fixture'))
    expect(api.getOccurrence).toHaveBeenCalledWith('A', 'token-one', expect.anything())
    expect(host.textContent).toContain('Preserved prescription')
    await click(button('7 days'))
    expect(host.textContent).not.toContain('Preserved prescription')
  })

  it('applies a custom range and retries after a network failure', async () => {
    api.get.mockImplementationOnce(async () => { throw new Error('offline') })
    api.get.mockImplementation(async (id, range) => result(id, range))
    mount('A'); await flush()
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    await click(button('Retry'))
    expect(host.textContent).toContain('103')
    await click(button('Custom range'))
    const from = host.querySelector('input[name=from]')
    const to = host.querySelector('input[name=to]')
    from.value = '2026-01-03'
    to.value = '2026-01-08'
    await act(async () => from.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(api.get.mock.calls.at(-1)[1]).toMatchObject({ from: '2026-01-03', to: '2026-01-08' })
  })

  it('drops a late response after athlete change and clears values when a refresh is denied', async () => {
    let finish
    api.get.mockImplementationOnce((id, range) => new Promise(resolve => { finish = () => resolve(result(id, range, 873)) }))
    api.get.mockImplementationOnce(async (id, range) => result(id, range, 234))
    api.get.mockImplementationOnce(async () => { throw Object.assign(new Error('revoked'), { status: 403 }) })
    mount('A')
    mount('B')
    await act(async () => finish())
    expect(api.get.mock.calls[0][2].aborted).toBe(true)
    expect(host.textContent).not.toContain('873')
    expect(host.textContent).toContain('234')
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(host.textContent).not.toContain('234')
    expect(host.querySelector('[role=alert]').textContent).toContain('no longer shared')
  })
})


it('shows a subtotal, drills into a double session, and clears its details on revocation', async () => {
  api.get.mockImplementationOnce(async (id, range) => {
    const day = { from: range.to, to: range.to, load: 180, observed: 1, recorded: 2 }
    const weekday = { ...day, from: range.from }
    return { ...result(id, range), range: { ...range, days: 28 },
      trainingLoad: { ...day, status: 'subtotal', averageRpe: 6, evaluated: 1, modalities: [],
        daily: [day], weekly: [weekday], comparison: { status: 'insufficient' },
        sessions: [{ historyKey: 'AM', name: 'Synthetic morning', date: range.to, durationSeconds: 1800,
          rpe: 6, sessionTrainingLoad: 180 }, { historyKey: 'PM', name: 'Synthetic evening', date: range.to,
          rpe: null, sessionTrainingLoad: null }] } }
  })
  api.get.mockRejectedValueOnce(Object.assign(new Error('revoked'), { status: 403 }))
  const inspect = vi.fn()
  mount('A', inspect)
  await flush()
  expect(host.textContent).toContain('Observed load subtotal')
  expect(host.textContent).toContain('1 of 2 sessions with measurable load')
  await click(button('Daily'))
  await click(host.querySelector('.tr-load-bucket button'))
  expect(host.textContent).toContain('30 min × RPE 6 = 180 AU')
  expect(host.textContent).toContain('Synthetic evening')
  expect(host.textContent).toContain('Effort not reported')
  await click(button('Open day in history'))
  expect(inspect).toHaveBeenCalledWith(api.get.mock.calls[0][1].to, api.get.mock.calls[0][1].to)
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(host.textContent).not.toContain('Synthetic morning')
  expect(host.textContent).toContain('no longer shared')
})


it('leaves an absent metric empty, shows zero as observed, and exposes the full exercise variant', async () => {
  const longName = 'Single-arm cable row with long tempo, inclined support and controlled eccentric'
  api.get.mockImplementation(async (id, range) => {
    const data = result(id, range)
    data.summary.durationSeconds = sample(null, 0, 3)
    data.exercises[0].name = longName
    data.timeline[0].durationSeconds = sample(null)
    return data
  })
  mount('A'); await flush()
  expect(host.textContent).toContain('No recorded value')
  expect(host.textContent).toContain('0 kg')
  const select = host.querySelector('.tr-performance select')
  const name = document.getElementById(select.getAttribute('aria-describedby'))
  expect(name.textContent).toContain(longName)
  expect(host.querySelectorAll('[data-period-group=strength] svg circle')).toHaveLength(1)
  expect(host.querySelectorAll('[data-period-group=duration] svg circle')).toHaveLength(0)
})
