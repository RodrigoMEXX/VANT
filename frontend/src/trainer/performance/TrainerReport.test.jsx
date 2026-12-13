// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TrainerReport from './TrainerReport.jsx'
import { coachReportHTML, defaultSections, reportFilename } from './report-document.js'

const mocks = vi.hoisted(() => ({ get: vi.fn(), print: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async original => ({ ...(await original()), getMemberPerformance: mocks.get }))
vi.mock('../../lib/print-doc.js', async original => ({ ...(await original()), printDocument: mocks.print }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const athlete = { id: 'a', name: 'Synthetic <Athlete>' }
const other = { id: 'b', name: 'Synthetic B' }
const range = { from: '2026-01-02', to: '2026-01-08' }
const value = (value, observed = 1, eligible = 1) => ({ value, observed, eligible })
const fixture = (athleteId, range) => ({
  athleteId, range, today: '2026-01-09', version: '1.1.0', timeZone: 'Europe/Madrid',
  coverage: { status: 'partial', sessions: 2 },
  summary: { sessions: value(2), strengthVolume: value(0), durationSeconds: value(null, 0, 2) },
  comparison: { status: 'insufficient' },
  trainingLoad: { version: '1.0.0', status: 'subtotal', load: 180, averageRpe: 0, observed: 1,
    evaluated: 1, recorded: 2, weekly: [{ ...range, load: 180, observed: 1, recorded: 2 }] },
  adherence: { coverage: { status: 'not-shared' } },
  timeline: [{ ...range, sessions: 2, strengthVolume: value(0), durationSeconds: value(null) }],
  exercises: [{ exerciseId: 'synthetic', name: 'Long synthetic exercise', side: 'L', equipment: 'dumbbell',
    loadConvention: 'per-limb', points: [{ date: range.from, loadKg: 30, estimate: { kind: 'estimated', kg: 35, fromKg: 30, reps: 5, rir: 0 } }] }],
})

let host, root
const press = name => act(async () => [...host.querySelectorAll('button')].find(button => button.textContent.trim() === name).click())
const change = (selector, value) => act(async () => {
  const element = host.querySelector(selector)
  element.value = value
  element.dispatchEvent(new Event('change', { bubbles: true }))
})
const preview = () => new DOMParser().parseFromString(host.querySelector('iframe').getAttribute('srcdoc'), 'text/html')
const sections = doc => [...doc.querySelectorAll('h2')].map(node => node.textContent)
const open = () => act(() => root.render(<TrainerReport athlete={athlete} athletes={[other]} period="custom" range={range} onClose={() => {}} />))

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  mocks.get.mockReset()
  mocks.get.mockImplementation(async (id, range) => fixture(id, range))
  mocks.print.mockReset()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

it('preserves the selected custom range and renders an executive document with coverage and withheld data', async () => {
  open()
  await press('Preview report')
  expect(mocks.get.mock.calls[0]).toMatchObject(['a', range, {}])
  const doc = preview()
  expect(doc.querySelector('h1').textContent).toBe('Executive Report')
  expect(doc.body.textContent).toContain(athlete.name)
  expect(sections(doc)).toEqual(['Period summary', 'Adherence and dose', 'Training load'])
  for (const message of ['Partial coverage', '0 kg·rep', '—', 'a shared plan', 'cannot be compared', '180 AU', '0 / 10']) {
    expect(doc.body.textContent).toContain(message)
  }
  expect(doc.querySelectorAll('figure')).toHaveLength(0)
  expect(host.querySelector('iframe').getAttribute('sandbox')).toBe('')
})

it('renders a detailed preview and reauthorizes at print time, discarding a revoked preview', async () => {
  open()
  await change('.tr-report-options > label:nth-of-type(3) select', 'performance')
  await press('Preview report')
  expect(preview().querySelector('h1').textContent).toBe('Performance Report')
  expect(preview().querySelectorAll('figure').length).toBeGreaterThan(1)
  expect(preview().body.textContent).toContain('RIR 0')
  mocks.get.mockRejectedValueOnce(Object.assign(new Error('revoked'), { status: 403 }))
  await press('Print / Save as PDF')
  expect(mocks.get).toHaveBeenCalledTimes(2)
  expect(mocks.print).not.toHaveBeenCalled()
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.querySelector('[role=alert]').textContent).toContain('no longer shared')
})

it('discards late results when the athlete changes and exports only the newly authorized document', async () => {
  let resolve
  mocks.get.mockImplementationOnce((id, range) => new Promise(done => { resolve = () => done(fixture(id, range)) }))
  open()
  await press('Preview report')
  await change('.tr-report-options select', 'b')
  await act(async () => resolve())
  expect(mocks.get.mock.calls[0][2].aborted).toBe(true)
  expect(host.querySelector('iframe')).toBeNull()
  await press('Print / Save as PDF')
  const [html, filename, options] = mocks.print.mock.calls[0]
  expect(html).not.toContain('Synthetic &lt;Athlete&gt;')
  expect(html).toContain(other.name)
  expect(filename).toContain('Synthetic B - 2026-01-02 - 2026-01-08')
  expect(options).toMatchObject({ paper: 'a4', footer: { left: 'VANT' } })
})

it('omits deselected sections, escapes notes and gives empty history distinct from no data', () => {
  const model = fixture('a', range)
  model.coverage = { status: 'empty', sessions: 0 }
  model.summary.sessions = value(0)
  const options = { athlete: athlete.name, type: 'performance', sections: defaultSections.performance.filter(key => key !== 'load'),
    notes: '<script>alert(1)</script>', compare: false }
  const html = coachReportHTML(model, options)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  expect(sections(doc)).not.toContain('Training load')
  expect(doc.body.textContent).toContain('No recorded workouts in this range.')
  expect(html).toContain('&lt;script&gt;')
  expect(doc.querySelector('script')).toBeNull()
  expect(doc.body.textContent).not.toContain('previous period')
  expect(reportFilename({ type: 'performance', athlete: 'A/B', range })).not.toContain('/')
})
