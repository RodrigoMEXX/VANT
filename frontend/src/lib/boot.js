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
    document.getElementById('root')?.removeAttribute('inert')
  }
  if (reduced) { remove(); return }
  // Begin the exit when access is resolved, even if the logo is still appearing.
  // Keep the fallback matched to the inline transition in index.html.
  boot.className = 'out'
  setTimeout(remove, 220)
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
