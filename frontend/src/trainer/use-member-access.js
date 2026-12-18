import { useEffect, useRef } from 'react'
import { checkMemberAccess } from '../lib/trainer-api.js'

export function useMemberAccess(id, onRevoked, { enabled = true, category } = {}) {
  const revoked = useRef(onRevoked)
  revoked.current = onRevoked
  useEffect(() => {
    if (!id || !enabled) return
    const controller = new AbortController()
    let checking = false
    const verify = async () => {
      if (checking || controller.signal.aborted || document.visibilityState === 'hidden') return
      checking = true
      try { await checkMemberAccess(id, category, controller.signal) }
      catch (error) {
        if (!controller.signal.aborted && [401, 403, 404].includes(error.status)) {
          controller.abort()
          revoked.current(error)
        }
      } finally { checking = false }
    }
    window.addEventListener('focus', verify)
    document.addEventListener('visibilitychange', verify)
    const interval = setInterval(verify, 30000)
    return () => {
      controller.abort()
      window.removeEventListener('focus', verify)
      document.removeEventListener('visibilitychange', verify)
      clearInterval(interval)
    }
  }, [id, category, enabled])
}
