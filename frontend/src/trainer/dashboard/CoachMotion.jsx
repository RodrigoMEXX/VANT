import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fmtNum } from '../../lib/format.js'

const REVEAL_MS = 2050
const COUNT_MS = 1800
const MotionVisit = createContext(null)

// Keep only presentation scope keys across the existing permission-conceal/reload cycle.
// A new navigation remounts this provider, never a change to permissions or API data.
export function CoachMotionScope({ children }) {
  const [seen] = useState(() => new Set())
  return <MotionVisit.Provider value={seen}>{children}</MotionVisit.Provider>
}
const allowed = () => !document.documentElement.classList.contains('reduce-motion')
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  && document.visibilityState !== 'hidden'

// Only animate the first ready render for a user-selected scope, not its refreshes.
// The attribute never gates rendering, requests, input or layout.
export function useCoachReveal(ready, scope) {
  const visit = useContext(MotionVisit)
  const started = useRef(null)
  const [finished, setFinished] = useState(null)
  const pending = ready && finished !== scope && (!visit?.has(scope) || started.current === scope)
  const reveal = pending && allowed()
  useLayoutEffect(() => {
    if (!pending) return
    started.current = scope
    visit?.add(scope)
  }, [pending, scope, visit])
  useEffect(() => {
    if (!pending) return
    if (!reveal) { setFinished(scope); return }
    const timer = window.setTimeout(() => setFinished(scope), REVEAL_MS)
    return () => window.clearTimeout(timer)
  }, [pending, reveal, scope])
  return reveal ? 'true' : undefined
}

// The true formatted value occupies its final space and remains exposed to AT.
// Only a decorative, aria-hidden overlay counts up; no component rerenders per frame.
export function CoachNumber({ value, format = fmtNum }) {
  const ref = useRef(null)
  const played = useRef(false)
  const final = value == null || !Number.isFinite(value) ? '—' : format(value)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || played.current || !Number.isFinite(value) || value <= 0 ||
        !allowed() || !node.closest('[data-coach-reveal="true"]')) return
    const overlay = node.querySelector('[data-coach-count-overlay]')
    if (!overlay) return
    let frame = 0, start = null, stopped = false
    played.current = true
    const stop = () => {
      if (stopped) return
      stopped = true
      window.cancelAnimationFrame(frame)
      node.removeAttribute('data-coach-counting')
      overlay.dataset.coachCountOverlay = ''
    }
    const draw = time => {
      if (stopped) return
      if (!allowed() || !node.closest('[data-coach-reveal="true"]')) { stop(); return }
      start ??= time
      const progress = Math.max(0, Math.min(1, (time - start) / COUNT_MS))
      if (progress >= 1) { stop(); return }
      const eased = progress * progress * (3 - 2 * progress)
      const intermediate = value * eased
      overlay.dataset.coachCountOverlay = format(Number.isInteger(value) ? Math.round(intermediate) : intermediate)
      frame = window.requestAnimationFrame(draw)
    }
    overlay.dataset.coachCountOverlay = format(0)
    node.dataset.coachCounting = 'true'
    frame = window.requestAnimationFrame(draw)
    return stop
  // Depend on exact final data, not callback identity; a refresh cancels stale animation.
  }, [value, final])
  return <span className="coach-number" ref={ref}>
    <span className="coach-number-value">{final}</span>
    <span className="coach-number-overlay" data-coach-count-overlay="" aria-hidden="true" />
  </span>
}
