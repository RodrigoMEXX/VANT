import { registerPlugin } from '@capacitor/core'

// The HTML overlay starts before React and is removed only after bootstrap resolves.
export function bootWait(elapsed, reduced) {
  return reduced || !Number.isFinite(elapsed) ? 0 : Math.max(0, 1200 - elapsed)
}

// The JS bundle has started, but the protected view is waiting for the access decision.
export function holdBootForAccess() {
  const boot = document.getElementById('boot')
  if (!boot) return
  boot.dataset.accessPending = '1'
  return () => { delete boot.dataset.accessPending }
}

export function hideBoot() {
  const boot = document.getElementById('boot')
  if (!boot || boot.dataset.leaving) return
  boot.dataset.leaving = '1'
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  const elapsed = performance.now()
  const wait = bootWait(elapsed, reduced)
  setTimeout(() => {
    boot.className = 'out'
    setTimeout(() => {
      boot.remove()
      document.getElementById('root')?.removeAttribute('inert')
    }, reduced ? 0 : 220)
  }, wait)
}

// The phone's own launch screen stays up until the page has painted the boot screen, so the
// WebView starting up never shows as seconds of plain black (capacitor.config.json SplashScreen
// also drops it by itself after 8 s, should this never run).
export function handOverFromLaunchScreen() {
  try {
    if (!window.Capacitor?.isNativePlatform?.()) return
    registerPlugin('SplashScreen').hide({ fadeOutDuration: 180 }).catch(() => {})
  } catch { /* no plugin in this build: the launch screen goes on its own */ }
}
