// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import ProfilePerformanceCards from './ProfilePerformanceCards.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = model => act(() => root.render(<ProfilePerformanceCards result={{ coverage: { status: 'available' }, range: { from: '2026-12-01', to: '2026-12-07' }, trainingLoad: model }} />))

describe('profile training load', () => {
  it('distinguishes an empty range from missing input for recorded sessions', () => {
    mount({ status: 'empty', recorded: 0, observed: 0, load: null })
    expect(host.textContent).toContain('No sessions in this range to assess.')
    expect(host.textContent).not.toContain('Load requires both')
    mount({ status: 'insufficient', recorded: 2, observed: 0, load: null })
    expect(host.textContent).toContain('Load requires both an effort rating and a valid duration.')
    expect(host.textContent).not.toContain('No sessions in this range to assess.')
  })
  it('discloses excluded and undated records, preserves genuine measured zero and separates daily empty from insufficient', () => {
    mount({ status: 'subtotal', recorded: 2, observed: 1, load: 0, unmeasuredActivities: true, undated: 1, daily: [
      { from: '2026-12-01', load: null, status: 'empty' },
      { from: '2026-12-02', load: null, status: 'insufficient' },
      { from: '2026-12-03', load: 0, status: 'complete' },
    ] })
    expect(host.textContent).toContain('Some activities have no comparable training load and are excluded.')
    expect(host.textContent).toContain('Undated workouts limit coverage.')
    expect(host.textContent).toContain('0 AU')
    const labels = [...host.querySelectorAll('.coach-series-bars button')].map(x => x.getAttribute('aria-label'))
    expect(labels[0]).toContain('No sessions in this range to assess.')
    expect(labels[1]).toContain('No recorded value')
    expect(labels[2]).toContain('0 AU')
  })
})
