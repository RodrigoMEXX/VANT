// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CoverageBar, MetricSeries, MetricLine, ComparisonBars } from './CoachMetricVisuals.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = el => act(() => root.render(el))

describe('coach data visuals', () => {
  it('never draws a ratio for an absent or zero denominator, but preserves observed zero', () => {
    mount(<CoverageBar numerator={null} denominator={3} label="Coverage" />)
    expect(host.querySelector('[role="meter"]')).toBeNull()
    mount(<CoverageBar numerator={0} denominator={0} label="Coverage" />)
    expect(host.querySelector('[role="meter"]')).toBeNull()
    mount(<CoverageBar numerator={0} denominator={3} label="Coverage" />)
    expect(host.querySelector('[role="meter"]').getAttribute('aria-valuenow')).toBe('0')
    expect(host.querySelector('[role="meter"]').getAttribute('aria-valuemax')).toBe('3')
  })
  it('does not imply a trend where a previous value is missing; allows observed zero', () => {
    mount(<ComparisonBars current={15} previous={null} label="Comparison" />)
    expect(host.querySelector('[role="img"]')).toBeNull()
    mount(<ComparisonBars current={0} previous={10} label="Comparison" />)
    expect(host.querySelector('[role="img"]').getAttribute('aria-label')).toBe('Comparison')
    expect(host.textContent).toContain('Current')
    expect(host.textContent).toContain('Previous')
  })
  it('uses dated measurements and interactive actual values for a line', () => {
    mount(<MetricLine label="Body weight" format={v => v + ' kg'} points={[
      { key: '2026-12-01', label: 'Dec 1', value: 72 },
      { key: '2026-12-04', label: 'Dec 4', value: 73 },
      { key: '2026-12-08', label: 'Dec 8', value: 71 },
    ]} />)
    expect(host.querySelector('svg polyline')).toBeTruthy()
    const slider = host.querySelector('input[type=range]')
    expect(slider).toBeTruthy()
    act(() => { slider.value = '0'; slider.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(host.querySelector('[aria-live]').textContent).toContain('Dec 1 · 72 kg')
  })
  it('provides metric-specific tones and a lollipop variant without replacing accessible date controls', () => {
    mount(<MetricSeries label="Readiness" tone="readiness" variant="lollipop" points={[
      { key:'1', label:'Mon', value:0 }, { key:'2', label:'Tue', value:null }, { key:'3', label:'Wed', value:65 }
    ]} format={String} />)
    expect(host.querySelector('.coach-series').dataset.chartTone).toBe('readiness')
    expect(host.querySelector('.coach-series').dataset.chartVariant).toBe('lollipop')
    expect(host.querySelectorAll('.coach-series-fill')).toHaveLength(2)
    expect(host.querySelectorAll('[data-missing]')).toHaveLength(1)
    expect(host.querySelector('button').getAttribute('aria-label')).toBe('Mon · 0')
  })
  it('keeps omitted readings distinct from zero, exposes exact values and responds to keyboard/focus', () => {
    const points = [{ key: '1', label: 'Mon', value: 0 }, { key: '2', label: 'Tue', value: null }, { key: '3', label: 'Wed', value: 12 }]
    mount(<MetricSeries label="Sessions" points={points} format={v => String(v)} />)
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons).toHaveLength(3)
    expect(buttons[0].getAttribute('aria-label')).toBe('Mon · 0')
    expect(buttons[1].querySelector('[data-missing]')).toBeTruthy()
    act(() => buttons[0].click())
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[aria-live]').textContent).toContain('Mon · 0')
    mount(<MetricSeries label="Sessions" points={[]} format={v => String(v)} />)
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })
})
