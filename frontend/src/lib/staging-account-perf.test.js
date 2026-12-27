// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isStagingAccountPerf, summarizeResources, createAccountPerfRecorder } from './staging-account-perf.js'

const stage = { protocol: 'https:', hostname: 'vant-stg-web-vant-002-staging.up.railway.app', hash: '#/account' }

describe('temporary local Account performance recorder', () => {
  it('is enabled only on the exact HTTPS Staging host', () => {
    expect(isStagingAccountPerf(stage)).toBe(true)
    expect(isStagingAccountPerf({ ...stage, hostname: 'app.trainvant.com' })).toBe(false)
    expect(isStagingAccountPerf({ ...stage, protocol: 'http:' })).toBe(false)
    expect(isStagingAccountPerf({ ...stage, hostname: stage.hostname + '.example' })).toBe(false)
  })

  it('reports only allowlisted timing categories, including requests that overlap the tap', () => {
    const resources = [
      { name: 'https://example.com/api/data?token=SECRET', initiatorType: 'fetch', startTime: 50, responseEnd: 130, duration: 80 },
      { name: 'https://example.com/api/watch/links?private=SECRET', initiatorType: 'xmlhttprequest', startTime: 105, responseEnd: 155, duration: 50 },
      { name: 'https://example.com/api/users/alice/private', initiatorType: 'fetch', startTime: 120, responseEnd: 180, duration: 60 },
      { name: 'https://example.com/api/data/rev', initiatorType: 'fetch', startTime: 1, responseEnd: 5, duration: 4 },
      { name: 'https://example.com/image/alice.png', initiatorType: 'img', startTime: 100, responseEnd: 170, duration: 70 },
    ]
    const result = summarizeResources(resources, 100, 160)
    expect(result).toEqual({ data: { count: 1, maxMs: 80 }, watch: { count: 1, maxMs: 50 }, other: { count: 1, maxMs: 60 } })
    expect(JSON.stringify(result)).not.toMatch(/SECRET|alice|https|token/)
  })

  it('does not install listeners outside Staging and records no personal values', () => {
    const on = vi.fn(), update = vi.fn()
    const recorder = createAccountPerfRecorder({ ...window, location: { ...stage, hostname: 'app.trainvant.com' }, addEventListener: on }, update)
    expect(recorder.start()).toBe(false)
    expect(on).not.toHaveBeenCalled()
    expect(recorder.getSnapshot().samples).toEqual([])
    expect(update).not.toHaveBeenCalled()
  })

  it('captures a sample from an allowlisted Account route and clears when stopped/reset', async () => {
    vi.useFakeTimers()
    let now = 100
    const loc = { ...stage, hash: '#/settings/integrations' }
    let observer
    const frames = []
    const listeners = new Map()
    const root = document.createElement('div')
    root.id = 'app'
    root.innerHTML = '<div class="page" data-path="/settings/integrations"><button data-back="/account">Account</button></div>'
    document.body.appendChild(root)
    const fake = {
      location: loc, document,
      navigator: { onLine: true },
      performance: { now: () => now, getEntriesByType: () => [] },
      scrollY: 0,
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type) },
      MutationObserver: class { constructor(fn) { observer = fn } observe() {} disconnect() {} },
      requestAnimationFrame: fn => { frames.push(fn); return frames.length },
      cancelAnimationFrame: vi.fn(),
      setTimeout, clearTimeout,
    }
    try {
      const recorder = createAccountPerfRecorder(fake)
      expect(recorder.start()).toBe(true)
      now = -200; listeners.get('opengym:back-preview')({ detail: { path: '/account' } })
      now = 100; listeners.get('opengym:back-preview')({ detail: { commit: '/account' } })
      listeners.get('click')({ target: root.querySelector('button') })
      now = 110; loc.hash = '#/account'; listeners.get('popstate')()
      now = 130; root.innerHTML = '<div class="page vfade" data-path="/account"><div class="vant-account-header"><h1>Account</h1></div></div>'; observer()
      now = 147; frames.shift()(now)
      now = 164; frames.shift()(now)
      now = 640; frames.shift()(now)
      expect(recorder.getSnapshot().samples).toHaveLength(1)
      const sample = recorder.getSnapshot().samples[0]
      expect(sample).toMatchObject({ menu: 'integrations', input: 'swipe', gestureToClickMs: 300, popMs: 10, domMs: 30, frame1Ms: 47, frame2Ms: 64, online: true })
      expect(sample).not.toHaveProperty('url')
      recorder.stop()
      expect(listeners.size).toBe(0)
      recorder.reset()
      expect(recorder.getSnapshot().samples).toEqual([])
    } finally { root.remove(); vi.useRealTimers() }
  })
})
