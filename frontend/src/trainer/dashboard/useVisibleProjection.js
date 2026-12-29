import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const REQUEST_MS = 8_000
const LIST_MS = 120_000
const DETAIL_MS = 30_000
const rateLimits = new Map()

function retryDelay(error, now) {
  const header = error.retryAfter
  if (header != null && /^\d+$/.test(String(header))) return Number(header) * 1000
  const date = typeof header === 'string' ? Date.parse(header) : NaN
  if (Number.isFinite(date)) return Math.max(0, date - now)
  const seconds = Number(error.data?.retryAfter)
  return seconds > 0 ? seconds * 1000 : 60_000
}

export function useVisibleProjection(key, read, {
  onInvalidate, onReplace, ownerId, budget = 'list', poll = true,
  intervalMs = budget === 'detail' ? DETAIL_MS : LIST_MS,
} = {}) {
  const scope = useMemo(() => key == null ? null : { key, ownerId }, [key, ownerId])
  const [result, setResult] = useState(null)
  const reload = useRef(null)
  const latest = useRef(null)
  latest.current = { read, onInvalidate, onReplace }

  useLayoutEffect(() => {
    if (!scope) return
    const budgetKey = JSON.stringify([ownerId, budget])
    let flight = null
    let queued = false
    let current
    let tick = null
    let expiry = null
    let lastForeground = -Infinity
    let hidden = document.visibilityState === 'hidden'

    function invalidate() {
      clearTimeout(expiry)
      current = undefined
      latest.current.onInvalidate?.()
      setResult({ scope, status: 'loading' })
    }

    function cancelFlight() {
      if (!flight) return
      clearTimeout(flight.timer)
      flight.controller.abort()
      flight = null
    }

    function stopPolling() {
      clearTimeout(tick)
      tick = null
      queued = false
    }

    function schedule() {
      if (poll && tick === null) tick = setTimeout(() => {
        tick = null
        if (flight) queued = true
        else void refresh(false)
      }, intervalMs)
    }

    function fail(error) {
      const unauthorized = [401, 403, 404].includes(error?.status)
      queued = false
      if (unauthorized || error?.status === 429) stopPolling()
      else schedule()
      invalidate()
      setResult({ scope, status: unauthorized ? 'unauthorized' : 'error', error })
    }

    async function refresh(interactive) {
      if (hidden || document.visibilityState === 'hidden') return
      const now = Date.now()
      const limit = rateLimits.get(budgetKey)
      if (limit && (!interactive || now < limit.until)) {
        fail(limit.error)
        return
      }
      if (limit) rateLimits.delete(budgetKey)
      const controller = new AbortController()
      const request = { controller, timer: null }
      flight = request
      schedule()
      const timeout = Object.assign(new Error('Request timed out'), { code: 'timeout' })
      request.timer = setTimeout(() => {
        cancelFlight()
        fail(timeout)
      }, REQUEST_MS)
      try {
        const data = await latest.current.read(controller.signal)
        if (flight !== request) return
        if (document.visibilityState === 'hidden') {
          conceal()
          return
        }
        const newLimit = rateLimits.get(budgetKey)
        if (newLimit) throw newLimit.error
        if (Date.now() - now >= REQUEST_MS) throw timeout
        latest.current.onReplace?.(current, data)
        current = data
        setResult({ scope, status: 'ready', data })
        clearTimeout(expiry)
        // Measure from request start, since authorization can precede delivery.
        if (poll) expiry = setTimeout(invalidate, Math.max(0, now + intervalMs + 5_000 - Date.now()))
      } catch (error) {
        if (flight !== request) return
        if (error?.status === 429 && error !== rateLimits.get(budgetKey)?.error) {
          const received = Date.now()
          rateLimits.set(budgetKey, { error, until: received + Math.max(1_000, retryDelay(error, received)) })
        }
        fail(error)
      } finally {
        if (flight === request) {
          clearTimeout(request.timer)
          flight = null
          if (queued) {
            queued = false
            void refresh(false)
          }
        }
      }
    }

    function restart(keepCurrent = false) {
      if (document.visibilityState === 'hidden') return
      hidden = false
      // Only a confirmed mutation in the same visible scope may keep its prior
      // projection while the server reconciles it. Keep the original expiry
      // deadline; denial, errors, hiding and scope changes still fail closed.
      if (!keepCurrent || current === undefined) invalidate()
      cancelFlight()
      if (queued) stopPolling()
      void refresh(true)
    }

    function foreground(event) {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (!hidden && !event.persisted && now - lastForeground < 250) return
      lastForeground = now
      flushSync(restart)
    }

    function conceal() {
      hidden = true
      cancelFlight()
      stopPolling()
      invalidate()
    }

    function pagehide() {
      flushSync(conceal)
    }

    function visibility(event) {
      if (document.visibilityState === 'hidden') pagehide()
      else foreground(event)
    }

    function pageshow(event) {
      if (event.persisted) foreground(event)
    }

    reload.current = restart
    void refresh(true)
    window.addEventListener('focus', foreground)
    window.addEventListener('pageshow', pageshow)
    window.addEventListener('pagehide', pagehide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      reload.current = null
      stopPolling()
      clearTimeout(expiry)
      cancelFlight()
      window.removeEventListener('focus', foreground)
      window.removeEventListener('pageshow', pageshow)
      window.removeEventListener('pagehide', pagehide)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [scope, budget, ownerId, poll, intervalMs])

  const retry = useCallback(() => reload.current?.(), [])
  const refreshSilently = useCallback(() => reload.current?.(true), [])
  return { result: scope && result?.scope === scope ? result : null, retry, refreshSilently }
}
