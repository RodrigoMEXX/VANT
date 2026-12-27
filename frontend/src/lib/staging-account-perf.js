// Temporary QA-only recorder. No storage, network calls, URL/identity strings, or payloads in
// the report. Only an explicit Start on the exact HTTPS Staging host installs observers.
const HOST = 'vant-stg-web-vant-002-staging.up.railway.app'
export const isStagingAccountPerf = location => location?.protocol === 'https:' && location.hostname === HOST
const menus = new Set(['units', 'integrations', 'equipment', 'modules', 'data', 'account', 'workout', 'look'])
const pathOf = location => (location?.hash || '').split('?')[0].replace(/^#/, '')
const round = n => Number.isFinite(n) ? Math.max(0, Math.round(n)) : null
const routeMenu = path => {
  if (!path.startsWith('/settings/')) return null
  const id = path.slice('/settings/'.length)
  return menus.has(id) ? id : null
}
const resourceCategory = name => {
  try {
    const path = new URL(name).pathname
    if (path === '/api/data') return 'data'
    if (path === '/api/data/rev') return 'revision'
    if (path === '/api/watch/links') return 'watch'
    if (path === '/api/config') return 'config'
    if (path === '/api/me') return 'session'
    return 'other'
  } catch { return 'other' }
}
export function summarizeResources(entries, start, end) {
  const out = {}
  for (const entry of entries || []) {
    if (!['fetch', 'xmlhttprequest'].includes(entry.initiatorType) ||
      !Number.isFinite(entry.startTime) || !Number.isFinite(entry.responseEnd) ||
      entry.startTime > end || entry.responseEnd < start) continue
    const category = resourceCategory(entry.name)
    const value = out[category] ||= { count: 0, maxMs: 0 }
    value.count++
    value.maxMs = Math.max(value.maxMs, round(entry.duration) || 0)
  }
  return out
}

export function createAccountPerfRecorder(win = window, onChange = () => {}) {
  let snapshot = { running: false, samples: [] }
  const subscribers = new Set()
  let pending = null, observer = null, frameId = null, deadline = null, expiry = null
  let pointer = null, entry = null, longObserver = null, longTasks = []
  const now = () => win.performance.now()
  const emit = next => {
    snapshot = next
    onChange()
    subscribers.forEach(fn => fn())
  }
  const getRoot = () => win.document.querySelector('#app > .page:not(.under)[data-path="/account"] .vant-account-header')
  const blocked = () => !isStagingAccountPerf(win.location)
  const clearPending = () => {
    observer?.disconnect(); observer = null
    if (frameId != null) win.cancelAnimationFrame(frameId)
    frameId = null
    if (deadline != null) win.clearTimeout(deadline)
    deadline = null
    pending = null
  }
  const complete = outcome => {
    if (!pending) return
    const p = pending, end = now()
    let resources = {}
    try { resources = summarizeResources(win.performance.getEntriesByType('resource'), p.start, end) } catch { /* not supported */ }
    const long = longObserver ? longTasks.filter(x => x.startTime + x.duration >= p.start && x.startTime <= end) : null
    const sample = {
      menu: p.menu, online: p.online, input: p.input, gestureToClickMs: p.gestureToClickMs, pointerToClickMs: p.pointerToClickMs,
      popMs: p.popMs, domMs: p.domMs, frame1Ms: p.frame1Ms, frame2Ms: p.frame2Ms,
      domScroll: p.domScroll, frame1Scroll: p.frame1Scroll, motion: p.motion,
      motionEndMs: p.motionEndMs, maxFrameGapMs: round(p.maxFrameGap),
      longTasks: long ? { count: long.length, maxMs: Math.max(0, ...long.map(x => round(x.duration) || 0)) } : null,
      resourceTiming: resources, outcome,
    }
    clearPending()
    emit({ running: snapshot.running, samples: [...snapshot.samples, sample].slice(-30) })
  }
  const frame = () => {
    if (!pending) return
    const p = pending, t = now(), elapsed = round(t - p.start)
    if (p.lastFrame != null) p.maxFrameGap = Math.max(p.maxFrameGap, t - p.lastFrame)
    p.lastFrame = t
    if (p.frame1Ms == null) { p.frame1Ms = elapsed; p.frame1Scroll = round(win.scrollY) }
    else if (p.frame2Ms == null) p.frame2Ms = elapsed
    if (p.frame2Ms != null && t - p.start >= 500) complete('ok')
    else frameId = win.requestAnimationFrame(frame)
  }
  const checkDom = () => {
    if (!pending || pending.domMs != null || pathOf(win.location) !== '/account') return
    const root = getRoot()
    if (!root) return
    pending.domMs = round(now() - pending.start)
    pending.domScroll = round(win.scrollY)
    const page = root.closest('.page')
    pending.page = page
    pending.motion = ['vfade', 'vpop', 'vpush'].find(name => page?.classList.contains(name)) || 'none'
    observer?.disconnect(); observer = null
    frameId = win.requestAnimationFrame(frame)
  }
  const backButton = event => event.target?.closest?.('#app > .page:not(.under) [data-back]')
  const pointerDown = event => {
    const menu = routeMenu(pathOf(win.location))
    if (menu && backButton(event)) pointer = { menu, at: now(), input: 'tap' }
  }
  // Edge swipes invoke a synthetic back click only after settling. Record the start of
  // the app-owned preview too, without storing coordinates, URLs or device identity.
  const gesture = event => {
    const d = event.detail || {}, menu = routeMenu(pathOf(win.location))
    if (menu && d.path === '/account') pointer = { menu, at: now(), input: 'swipe' }
    if ('path' in d && d.path == null && pointer?.input === 'swipe') pointer = null
  }
  const click = event => {
    const path = pathOf(win.location)
    if (path === '/account') {
      const id = event.target?.closest?.('[data-tour]')?.getAttribute('data-tour')
      if (id === 'settings-export') entry = { route: 'data', menu: 'export' }
      else if (id?.startsWith('settings-') && menus.has(id.slice(9))) {
        const menu = id.slice(9)
        entry = { route: menu, menu }
      } else entry = null
      return
    }
    const menu = routeMenu(path)
    if (!menu || !backButton(event)) return
    if (pending) complete(pending.domMs == null ? 'interrupted' : 'ok')
    const t = now()
    const source = pointer?.menu === menu && t - pointer.at < 10000 ? pointer : null
    pending = {
      start: t, menu: entry?.route === menu ? entry.menu : menu,
      online: win.navigator.onLine !== false, input: source?.input || 'unknown',
      gestureToClickMs: source?.input === 'swipe' ? round(t - source.at) : null,
      pointerToClickMs: source?.input === 'tap' ? round(t - source.at) : null,
      popMs: null, domMs: null, frame1Ms: null, frame2Ms: null,
      motion: null, motionEndMs: null, domScroll: null, frame1Scroll: null,
      maxFrameGap: 0, lastFrame: null,
    }
    pointer = null; entry = null
    // No DOM text, request payloads, or user identifiers are inspected.
    observer = new win.MutationObserver(checkDom)
    const app = win.document.getElementById('app')
    if (app) observer.observe(app, { childList: true, attributes: true, subtree: true })
    deadline = win.setTimeout(() => complete(pending?.domMs == null ? 'timeout' : 'frame-timeout'), 3000)
  }
  const history = () => {
    if (pending && pathOf(win.location) === '/account' && pending.popMs == null) {
      pending.popMs = round(now() - pending.start)
      checkDom()
    }
  }
  const ended = event => {
    if (pending?.page && event.target === pending.page && pending.motionEndMs == null) {
      pending.motionEndMs = round(now() - pending.start)
    }
  }
  const onHide = () => stop()
  const bindings = [
    ['pointerdown', pointerDown], ['opengym:back-preview', gesture], ['click', click], ['popstate', history], ['hashchange', history],
    ['animationend', ended], ['pagehide', onHide],
  ]
  const stop = () => {
    if (!snapshot.running) return
    if (pending) complete(pending.domMs == null ? 'interrupted' : 'ok')
    bindings.forEach(([type, fn]) => win.removeEventListener(type, fn, true))
    longObserver?.disconnect(); longObserver = null; longTasks = []
    if (expiry != null) win.clearTimeout(expiry)
    expiry = null; pointer = null; entry = null
    emit({ ...snapshot, running: false })
  }
  const start = () => {
    if (blocked() || snapshot.running) return false
    bindings.forEach(([type, fn]) => win.addEventListener(type, fn, true))
    try {
      if (win.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
        longObserver = new win.PerformanceObserver(list => {
          for (const e of list.getEntries()) longTasks.push({ startTime: e.startTime, duration: e.duration })
          longTasks = longTasks.slice(-200)
        })
        longObserver.observe({ type: 'longtask' })
      }
    } catch { longObserver = null }
    expiry = win.setTimeout(stop, 10 * 60 * 1000)
    emit({ ...snapshot, running: true })
    return true
  }
  return {
    start, stop,
    reset: () => { stop(); emit({ running: false, samples: [] }) },
    subscribe: fn => { subscribers.add(fn); return () => subscribers.delete(fn) },
    getSnapshot: () => snapshot,
  }
}
