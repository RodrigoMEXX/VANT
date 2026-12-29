import { registerPlugin } from '@capacitor/core'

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
  const remove = () => {
    boot.remove()
    document.documentElement.removeAttribute('data-booting')
    document.getElementById('root')?.removeAttribute('inert')
  }
  const logo = boot.querySelector('svg')
  if (reduced || !logo) { remove(); return }
  // Finish the entrance before fading only the mark. Keep the opaque canvas in
  // front until the mark disappears so the ready screen never bleeds through.
  const entrance = logo.getAnimations?.().find(a => a.animationName === 'vant-boot-in')
  const elapsed = Number(entrance?.currentTime ?? 0)
  const wait = Math.min(600, Math.max(0, 600 - (Number.isFinite(elapsed) ? elapsed : 0)))
  const leave = () => {
    boot.className = 'out'
    setTimeout(remove, 360)
  }
  if (wait > 0) setTimeout(leave, wait)
  else leave()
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
