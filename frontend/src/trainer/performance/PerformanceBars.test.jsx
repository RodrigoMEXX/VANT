// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PerformanceBars from './PerformanceBars.jsx'
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const render = (values, variant, tone) => act(() => root.render(<PerformanceBars title="Metric" values={values}
  dates={['2026-12-01','2026-12-07']} format={String} variant={variant} tone={tone} />))
describe('coach interval chart variants', () => {
  it('renders a colored area only for contiguous observed intervals and preserves zero as an actual point', () => {
    render([3, 5, null, 0, 4], 'area', 'load')
    expect(host.querySelector('figure').dataset.chartTone).toBe('load')
    expect(host.querySelectorAll('svg polygon')).toHaveLength(2)
    expect(host.querySelectorAll('svg polyline')).toHaveLength(2)
    expect(host.querySelectorAll('svg circle')).toHaveLength(4)
    expect([...host.querySelectorAll('svg polyline')].every(el=>el.getAttribute('points').trim().split(' ').length===2)).toBe(true)
  })
  it('renders a line and isolated points without fabricating missing intervals', () => {
    render([9, null, 6, 8], 'line', 'duration')
    expect(host.querySelector('figure').dataset.chartVariant).toBe('line')
    expect(host.querySelectorAll('svg polygon')).toHaveLength(0)
    expect(host.querySelectorAll('svg polyline')).toHaveLength(1)
    expect(host.querySelectorAll('svg circle')).toHaveLength(3)
  })
  it('preserves a missing vs zero distinction in bars and an entirely missing series', () => {
    render([3,null,0], 'bars', 'strength')
    expect(host.querySelectorAll('svg rect')).toHaveLength(1)
    expect(host.querySelectorAll('svg circle')).toHaveLength(1)
    expect(host.querySelector('figure').dataset.chartTone).toBe('strength')
    render([null,null], 'area', 'load')
    expect(host.querySelector('svg polygon')).toBeNull()
    expect(host.querySelector('svg circle')).toBeNull()
    expect(host.textContent).toContain('No recorded value')
  })
})
