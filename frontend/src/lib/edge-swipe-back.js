// Swipe from the left edge to go back, the iPhone way (owner request).
//
// Only where the screen shows its own back button: every page-level back arrow carries
// `data-back`, and the gesture does exactly what that button does, by clicking it. No button,
// no gesture: a tab root, the workout screen, anything behind an open sheet. So it can never
// leave the app or go somewhere the screen does not offer.
//
// Only on iOS and only where nothing else does it: the iPhone/iPad app (Capacitor, whose web
// view has no back gesture of its own) and the home-screen web app (standalone, where Safari's
// edge swipe is gone). Android has its system back (lib/back.js), a Safari tab has its own.
//
// Only from the edge (EDGE_PX), so the swipe cards, the set rows, the chip strips and the sliders
// keep every touch that starts anywhere else. A touch that does start at the edge is claimed
// before any of them sees it (a capture listener on the window), and given back by no one: a
// set row under the thumb at the very edge does not open while the page goes back.
//
// The page follows the finger over a dimmed backdrop (the previous page is not rendered, so
// the backdrop stands in for it); past a third of the width, or flicked, it goes; otherwise it
// springs back. With reduced motion nothing moves: the same decision, then just the navigation.
// Right-to-left languages mirror all of it: the right edge, swiping left.
import { MOBILE, nativePlatform } from './mobile.js'

export const EDGE_PX = 20          // how close to the edge a back swipe must start
export const SLOP_PX = 10          // movement before the gesture decides sideways or not
export const COMMIT_FRACTION = 1 / 3
export const FLICK_PX_PER_MS = 0.5 // a flick this fast goes back from any distance past the slop
const SETTLE_MS = 260
const PARALLAX = 0.3          // the page underneath starts this far to the left, and slides in
const SHADE = 0.35            // its dimming at the start of the swipe

export const BACK_PREVIEW_EVENT = 'opengym:back-preview'

/* ---------- pure decisions ---------- */

/** Whether this build and device get the gesture at all. */
export function edgeSwipeEnabled({ mobile, platform, ios, standalone }) {
  if (mobile) return platform === 'ios'
  return !!ios && !!standalone
}

/** Whether a touch at clientX starts in the back edge (the right one in RTL). */
export function startsAtEdge(x, width, rtl = false, edge = EDGE_PX) {
  return rtl ? x >= width - edge : x <= edge
}

/** The distance travelled towards "back": positive to the right, or to the left in RTL. */
export const progressOf = (x0, x, rtl = false) => (rtl ? x0 - x : x - x0)

/**
 * Sideways or not, once the finger has moved past the slop: 'go' for a back swipe, 'abort' for
 * a scroll (more vertical than sideways) or a swipe the wrong way, null to keep waiting.
 */
export function lockOf(dx, dy, slop = SLOP_PX) {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null
  if (Math.abs(dy) >= Math.abs(dx) || dx <= 0) return 'abort'
  return 'go'
}

/** On release: 'back' past COMMIT_FRACTION of the width or with a flick, 'cancel' otherwise. */
export function releaseOf({ dx, width, vx }) {
  if (dx <= 0) return 'cancel'
  if (dx >= width * COMMIT_FRACTION) return 'back'
  if (vx >= FLICK_PX_PER_MS && dx > SLOP_PX) return 'back'
  return 'cancel'
}

/* ---------- where the gesture acts ---------- */

/** The page's own back button, or null: visible, enabled, and not behind an open sheet. */
export function backTarget(doc = document) {
  if (doc.querySelector('#modal-root.open, dialog[open][aria-modal="true"]')) return null
  // the page on top: the one underneath (App.jsx `under`) has back buttons of its own
  const el = doc.querySelector('#app > .page:not(.under) [data-back]') || doc.querySelector('#app [data-back]')
  if (!el || el.disabled) return null
  return el
}

const reducedMotion = win => { try { return !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }
const isRtl = doc => (doc.documentElement.dir || '').toLowerCase() === 'rtl'

/* ---------- the gesture ---------- */

/**
 * Installs the listeners. `opts.enabled` forces the platform answer (tests); otherwise it is
 * worked out once. Returns a function that removes everything again.
 */
export function installEdgeSwipeBack(win = window, opts = {}) {
  const doc = win.document
  let enabled = opts.enabled
  let touchOwner = opts.touchOwner === true
  if (enabled === undefined) {
    enabled = false
    const ios = /iPhone|iPad|iPod/.test(win.navigator.userAgent) ||
      (/Macintosh/.test(win.navigator.userAgent) && (win.navigator.maxTouchPoints || 0) > 1)   // iPadOS
    let standalone = false
    try { standalone = !!(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator.standalone === true) } catch { /* not standalone */ }
    if (MOBILE) nativePlatform().then(p => { enabled = edgeSwipeEnabled({ mobile: true, platform: p }) })
    else {
      enabled = edgeSwipeEnabled({ mobile: false, ios, standalone })
      // A standalone WebKit view may also begin a native interactive history swipe. Claim
      // the physical TouchEvent before its default action, rather than waiting for touchmove.
      touchOwner = opts.touchOwner ?? (ios && standalone)
    }
  }

  let settleTimer = null, settling = null
  let g = null   // { id, x0, y0, lastX, lastT, vx, rtl, width, target, path, lock, page, under, shade }

  // The page it goes back to (App.jsx renders it underneath while asked to; `path` null ends
  // that), and, as the swipe lands, where it is returning, so App restores its scroll position.
  const preview = path => win.dispatchEvent(new win.CustomEvent(BACK_PREVIEW_EVENT, { detail: { path } }))
  const committing = path => win.dispatchEvent(new win.CustomEvent(BACK_PREVIEW_EVENT, { detail: { commit: path } }))
  const underlay = () => {
    if (!g) return null
    if (!g.under?.isConnected) g.under = doc.querySelector('#app > .page.under')
    return g.under || null
  }
  const readyUnder = () => {
    const under = underlay()
    return under?.dataset.path === g?.path &&
      !!under.querySelector('.page-in')?.firstElementChild &&
      !under.querySelector('.route-loading[aria-busy="true"]') ? under : null
  }

  // transform and opacity only, so the frames stay on the compositor
  const paint = (dx, ms = 0) => {
    if (!g || !g.page) return
    const under = touchOwner ? readyUnder() : underlay()
    // If React has not mounted the real destination (or it disappeared), keep the outgoing
    // page painted. Never animate a full-width slide toward an empty compositor surface.
    if (touchOwner && !under) { resetVisual(g); return }
    const p = Math.min(1, Math.max(0, dx) / g.width)
    const dir = g.rtl ? -1 : 1
    const tr = prop => (ms ? `${prop} ${ms}ms cubic-bezier(.32,.72,0,1)` : 'none')
    if (under) {
      under.style.visibility = 'visible'
      under.style.transition = tr('transform')
      under.style.transform = `translateX(${-PARALLAX * (1 - p) * g.width * dir}px)`
    }
    g.page.style.transition = tr('transform')
    g.page.style.transform = p ? `translateX(${p * g.width * dir}px)` : ''
    if (g.shade) {
      g.shade.style.transition = ms ? `opacity ${ms}ms linear` : 'none'
      g.shade.style.opacity = String((1 - p) * SHADE)
    }
  }
  const startVisual = () => {
    if (reducedMotion(win) || (touchOwner && !readyUnder())) return
    const page = doc.querySelector('#app > .page:not(.under)') || doc.getElementById('app')
    if (!page) return
    g.page = page
    // The page's own ground reaches the screen's edges (index.css .edge-back-page::before): its
    // box stops at #app's padding, and the page underneath must not show through around it.
    const r = page.getBoundingClientRect()
    page.style.setProperty('--eb-l', Math.max(0, r.left) + 'px')
    page.style.setProperty('--eb-r', Math.max(0, g.width - r.right) + 'px')
    page.style.setProperty('--eb-t', Math.max(0, r.top) + 'px')
    page.style.setProperty('--eb-b', Math.max(0, (win.innerHeight || 0) - r.bottom) + 'px')
    page.classList.add('edge-back-page')
    const shade = doc.createElement('div')
    shade.className = 'edge-back-shade'
    page.parentNode.insertBefore(shade, page)
    g.shade = shade
  }
  // Cancelled: everything back as it was, and the page underneath goes away.
  const resetVisual = gesture => {
    if (gesture.page) {
      gesture.page.style.transition = ''; gesture.page.style.transform = ''
      for (const v of ['--eb-l', '--eb-r', '--eb-t', '--eb-b']) gesture.page.style.removeProperty(v)
      gesture.page.classList.remove('edge-back-page')
    }
    gesture.shade?.remove()
    if (touchOwner && gesture.under?.classList.contains('under')) {
      gesture.under.style.visibility = ''; gesture.under.style.transition = ''; gesture.under.style.transform = ''
    }
    gesture.page = null; gesture.shade = null
  }
  const endVisual = gesture => {
    resetVisual(gesture)
    if (gesture.path) preview(null)
  }
  // Landed: the page underneath is the page now (App keeps it, same element). The page that
  // slid out stays where it went until React has taken it away, so nothing flashes back.
  const landed = gesture => {
    if (backTarget(doc) !== gesture.target) { endVisual(gesture); return }
    if (gesture.path) committing(gesture.path)
    gesture.target.click()
    const raf = win.requestAnimationFrame || (f => win.setTimeout(f, 16))
    raf(() => raf(() => {
      gesture.shade?.remove()
      if (gesture.page?.isConnected) endVisual({ ...gesture, path: null })
    }))
  }

  const onDown = e => {
    if (!enabled || g || settling || (e.pointerType && e.pointerType !== 'touch' && e.pointerType !== 'pen')) return
    const rtl = isRtl(doc)
    const width = win.innerWidth || doc.documentElement.clientWidth
    if (!startsAtEdge(e.clientX, width, rtl)) return
    const target = backTarget(doc)
    if (!target) return
    // Claimed: nothing under the edge (a set row, a card) starts its own swipe from this touch.
    e.stopPropagation()
    // The page underneath starts mounting now, hidden, so it is there by the time the finger has
    // moved far enough to show it. Not with reduced motion: nothing slides, nothing to show.
    const path = reducedMotion(win) ? null : (target.getAttribute('data-back') || null)
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastT: e.timeStamp || Date.now(), vx: 0, rtl, width, target, path, lock: null }
    if (path) preview(path)
  }
  const onMove = e => {
    if (!g || e.pointerId !== g.id) return
    e.stopPropagation()
    const dx = progressOf(g.x0, e.clientX, g.rtl)
    const now = e.timeStamp || Date.now()
    const dt = now - g.lastT
    if (dt > 0) g.vx = progressOf(g.lastX, e.clientX, g.rtl) / dt
    g.lastX = e.clientX; g.lastT = now
    if (!g.lock) {
      g.lock = lockOf(dx, e.clientY - g.y0)
      if (g.lock === 'abort') { const done = g; g = null; endVisual(done); return }
      if (g.lock !== 'go') return
    }
    if (!g.page) startVisual()
    paint(dx)
  }
  const onUp = e => {
    if (!g || e.pointerId !== g.id) return
    e.stopPropagation()
    const done = g
    g = null
    if (done.lock !== 'go') { endVisual(done); return }
    const dx = progressOf(done.x0, e.clientX, done.rtl)
    const go = releaseOf({ dx, width: done.width, vx: done.vx }) === 'back' && e.type !== 'pointercancel'
    if (!done.page) { if (go) landed(done); else endVisual(done); return }
    g = done   // for paint
    paint(go ? done.width : 0, SETTLE_MS)
    g = null
    if (!done.page) { if (go) landed(done); else endVisual(done); return }
    settling = done
    settleTimer = win.setTimeout(() => {
      settling = null; settleTimer = null
      if (go) landed(done); else endVisual(done)
    }, SETTLE_MS)
  }
  // A claimed touch must not scroll the page under it: pointer events alone do not stop a WebKit
  // scroll, and a scroll that starts in the slop cancels the pointer. Only touches that began in
  // the back edge of a page with a back button are held like this.
  const edgeTarget = (x, target) => {
    if (!enabled || !startsAtEdge(x, win.innerWidth || doc.documentElement.clientWidth, isRtl(doc))) return false
    const back = backTarget(doc)
    // Keep the arrow's ordinary click accessible even if the tap lands at the very edge.
    return !!back && !back.contains(target)
  }
  const touchAsPointer = (e, touch, type) => ({
    pointerId: touch.identifier, pointerType: 'touch', clientX: touch.clientX, clientY: touch.clientY,
    timeStamp: e.timeStamp, type, stopPropagation: () => e.stopPropagation(),
  })
  const claimedTouch = e => Array.from(e.changedTouches || []).find(t => t.identifier === g?.id)
  const touchStart = e => {
    if (!touchOwner) return
    if (e.touches?.length !== 1) {
      if (g) { const done = g; g = null; endVisual(done) }
      return
    }
    const t = e.changedTouches?.[0]
    if (!t || !edgeTarget(t.clientX, e.target)) return
    // Reserve the edge on touchstart. Preventing only touchmove is too late for a second
    // native WebKit history animation. Never intercept the actual arrow or off-edge taps.
    if (!e.cancelable) return
    e.preventDefault()
    if (!e.defaultPrevented) return
    e.stopPropagation()
    if (!settling) onDown(touchAsPointer(e, t, 'pointerdown'))
  }
  const onTouchMove = e => {
    if (!g) return
    if (touchOwner) {
      const t = claimedTouch(e)
      if (!t) return
      if (e.cancelable) e.preventDefault()
      onMove(touchAsPointer(e, t, 'pointermove'))
    } else if (e.cancelable) e.preventDefault()
  }
  const touchEnd = e => {
    if (!touchOwner || !g) return
    const t = claimedTouch(e)
    if (!t) return
    if (e.cancelable) e.preventDefault()
    onUp(touchAsPointer(e, t, e.type === 'touchcancel' ? 'pointercancel' : 'pointerup'))
  }
  const pointerDown = e => {
    if (touchOwner && e.pointerType === 'touch') {
      // The matching TouchEvent is the sole driver. Keep other edge row gestures from
      // starting first on the parallel PointerEvent stream.
      if (edgeTarget(e.clientX, e.target)) e.stopPropagation()
      return
    }
    onDown(e)
  }
  const pointerMove = e => {
    if (touchOwner && e.pointerType === 'touch') { if (g) e.stopPropagation(); return }
    onMove(e)
  }
  const pointerEnd = e => {
    if (touchOwner && e.pointerType === 'touch') { if (g) e.stopPropagation(); return }
    onUp(e)
  }

  win.addEventListener('pointerdown', pointerDown, true)
  win.addEventListener('pointermove', pointerMove, true)
  win.addEventListener('pointerup', pointerEnd, true)
  win.addEventListener('pointercancel', pointerEnd, true)
  if (touchOwner) {
    win.addEventListener('touchstart', touchStart, { capture: true, passive: false })
    win.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    win.addEventListener('touchend', touchEnd, { capture: true, passive: false })
    win.addEventListener('touchcancel', touchEnd, { capture: true, passive: false })
  } else doc.addEventListener('touchmove', onTouchMove, { passive: false })
  return () => {
    win.removeEventListener('pointerdown', pointerDown, true)
    win.removeEventListener('pointermove', pointerMove, true)
    win.removeEventListener('pointerup', pointerEnd, true)
    win.removeEventListener('pointercancel', pointerEnd, true)
    if (touchOwner) {
      win.removeEventListener('touchstart', touchStart, true)
      win.removeEventListener('touchmove', onTouchMove, true)
      win.removeEventListener('touchend', touchEnd, true)
      win.removeEventListener('touchcancel', touchEnd, true)
    } else doc.removeEventListener('touchmove', onTouchMove)
    if (settleTimer != null) win.clearTimeout(settleTimer)
    if (settling) { endVisual(settling); settling = null }
    if (g) { endVisual(g); g = null }
  }
}
