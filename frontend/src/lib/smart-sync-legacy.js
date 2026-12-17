import { useEffect, useState } from 'react'
import { api } from './api.js'
import { MOBILE } from './mobile.js'
import { isHealthSyncIPhone } from './healthsync-freshness.js'
import { refreshHealthWorkouts } from './use-healthsync-workouts.js'
import { useStore } from '../store/useStore.js'

export const AUTOSYNC_ENGINE_INSTALL = 'https://www.icloud.com/shortcuts/dfb6690f867d47e3ad858b0fa3ec245a'
export const AUTOSYNC_INSTALL = 'https://www.icloud.com/shortcuts/463519d1db004a29a39aafa2fac70d9a'
export const AUTOSYNC_RUN = 'shortcuts://run-shortcut?name=VANT-AutoSync-wrapper-v21'
export const FINISH_GRACE_MS = 10_000

export function sleepTarget(data, day, hour, manual) {
  if (!day || data.truncated || !data.scopes.includes('recovery') || manual) return 'ignore'
  const observed = data.daily.filter(row => Number.isFinite(row.sleep) && row.sleep > 0)
  if (observed.some(row => row.d === day)) return 'confirmed'
  return hour >= 9 && observed.some(row => row.d < day) ? 'missing' : 'ignore'
}

const groups = new Map()
function coordinate(scope, listener) {
  let group = groups.get(scope)
  if (!group) {
    const subscribers = new Set()
    const requests = new Map()
    const timers = []
    let cycle = null, lastStart = -Infinity, lastReceipt, launchAt = -Infinity
    function clear() {
      timers.splice(0).forEach(clearTimeout)
      cycle?.abort()
      cycle = null
      requests.clear()
    }
    function probe() {
      if (document.hidden) return
      cycle ||= new AbortController()
      const { signal } = cycle
      const read = path => {
        if (!requests.has(path)) {
          const result = api(path, { signal }).finally(() => {
            if (requests.get(path) === result) requests.delete(path)
          })
          requests.set(path, result)
        }
        return requests.get(path)
      }
      subscribers.forEach(fn => fn({ read, signal, receipt }))
    }
    function receipt(value) {
      if (!Number.isFinite(value)) return
      const advanced = lastReceipt != null && value > lastReceipt
      lastReceipt = Math.max(lastReceipt ?? value, value)
      if (advanced) refreshHealthWorkouts()
    }
    function foreground(force = false) {
      if (document.hidden) { clear(); lastStart = -Infinity; return }
      if (force !== true && Date.now() - lastStart < 1000) return
      lastStart = Date.now()
      timers.splice(0).forEach(clearTimeout)
      probe()
      for (const delay of [4000, FINISH_GRACE_MS, 12_000, 25_000, 30_000]) timers.push(setTimeout(probe, delay))
    }
    const events = ['focus', 'pageshow', 'online', 'offline']
    events.forEach(event => window.addEventListener(event, foreground))
    document.addEventListener('visibilitychange', foreground)
    group = {
      subscribers, probe, foreground,
      launch() {
        if (Date.now() - launchAt < 10_000) return false
        launchAt = Date.now()
        foreground(true)
        return true
      },
      dispose() {
        clear()
        events.forEach(event => window.removeEventListener(event, foreground))
        document.removeEventListener('visibilitychange', foreground)
      },
    }
    groups.set(scope, group)
  }
  group.subscribers.add(listener)
  if (group.subscribers.size === 1) group.foreground()
  else group.probe()
  return () => {
    group.subscribers.delete(listener)
    if (group.subscribers.size === 0) {
      group.dispose()
      groups.delete(scope)
    }
  }
}

export function useSmartSync({ enabled, lookup, targetKey, statusQuery = '?status=1' }) {
  const owner = useStore(s => s.user && (!s.user.managedAccess || s.user.managedAccess.role === 'athlete') ? s.user.id : null)
  const server = useStore(s => s.sync?.server || '')
  const configured = useStore(s => s.config?.smartSync && s.config?.healthsync && !s.tourSandbox && !s.sync?.held)
  const scope = enabled && owner && configured && !MOBILE && isHealthSyncIPhone() ? JSON.stringify([server, owner]) : null
  const key = scope && JSON.stringify([scope, targetKey])
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(null)
  const [expired, setExpired] = useState(null)
  useEffect(() => {
    if (!scope) return
    let active = true, reading = false
    const stop = coordinate(scope, async ({ read, signal, receipt }) => {
      if (reading || signal.aborted) return
      reading = true
      try {
        if (navigator.onLine === false) throw new Error('offline')
        const status = await read('/api/healthsync' + statusQuery)
        if (!active || signal.aborted) return
        const state = status.connected && Number.isFinite(status.verifiedAt)
          ? await lookup(status, signal) : 'ignore'
        if (!active || signal.aborted) return
        setResult({ key, state, checkedAt: Date.now() })
        if (status.connected) receipt(status.lastSync)
      } catch {
        if (active && !signal.aborted) setResult({ key, state: 'error' })
      } finally {
        reading = false
        if (signal.aborted && active && !document.hidden) groups.get(scope)?.probe()
      }
    })
    return () => { active = false; stop() }
  }, [key, scope, lookup, statusQuery])
  const pending = attempt?.key === key && expired !== attempt && !['confirmed', 'review', 'ignore'].includes(result?.state)
  useEffect(() => {
    if (!pending) return
    let remaining = 30_000, start, timer
    const tick = () => {
      clearTimeout(timer)
      if (start != null) remaining -= Date.now() - start
      start = document.hidden ? undefined : Date.now()
      if (start != null) timer = setTimeout(() => setExpired(attempt), Math.max(0, remaining))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', tick) }
  }, [pending, attempt])
  return {
    scope, result: result?.key === key ? result : null, pending, tried: attempt?.key === key,
    check: () => groups.get(scope)?.foreground(true),
    launch(event) {
      if (pending || !groups.get(scope)?.launch()) { event.preventDefault(); return }
      setAttempt({ key })
    },
  }
}
