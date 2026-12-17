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
const LAUNCH_COOLDOWN_MS = 30_000

function claimLaunch(scope) {
  if (document.hidden || navigator.onLine === false) return false
  const key = 'vant.autosync.launch:' + scope
  const now = Date.now()
  try {
    const saved = sessionStorage.getItem(key)
    if (saved !== null) {
      const elapsed = now - Number(saved)
      if (!Number.isFinite(elapsed) || elapsed < 0) {
        sessionStorage.setItem(key, String(now))
        return false
      }
      if (elapsed < LAUNCH_COOLDOWN_MS) return false
    }
    sessionStorage.setItem(key, String(now))
    return true
  } catch { return false }
}

export function morningTarget(data, day, manualSleep = false) {
  if (data.truncated || !data.scopes?.includes('recovery') || !Array.isArray(data.daily)) return 'ignore'
  const current = data.daily.find(row => row.d === day)
  const previous = data.daily.filter(row => row.d < day)
  const available = (row, key) => Number.isFinite(row?.[key]) && row[key] > 0
  const sleep = available(current, 'sleep')
  const expected = ['hrv', 'restingHr'].filter(key => previous.some(row => available(row, key)))
  const recovery = expected.length > 0 && expected.every(key => available(current, key))
  const state = !manualSleep && !sleep && previous.some(row => available(row, 'sleep')) ? 'sleep'
    : expected.length && !recovery ? 'recovery' : 'confirmed'
  return { state, sleep, recovery }
}

const groups = new Map()
function coordinate(scope, listener) {
  let group = groups.get(scope)
  if (!group) {
    const subscribers = new Set()
    const requests = new Map()
    const timers = []
    let cycle = null, lastStart = -Infinity, lastReceipt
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
        if (!claimLaunch(scope)) return false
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

export function useSmartSyncScope(enabled = true) {
  const owner = useStore(s => s.user && (!s.user.managedAccess || s.user.managedAccess.role === 'athlete') ? s.user.id : null)
  const server = useStore(s => s.sync?.server || '')
  const configured = useStore(s => s.config?.smartSync && s.config?.healthsync && !s.tourSandbox && !s.sync?.held)
  return enabled && owner && configured && !MOBILE && isHealthSyncIPhone() ? JSON.stringify([server, owner]) : null
}

export function useSmartSync({ enabled, lookup, targetKey, statusQuery = '?status=1' }) {
  const scope = useSmartSyncScope(enabled)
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
        const outcome = status.connected && Number.isFinite(status.verifiedAt)
          ? await lookup(status, signal, read) : 'ignore'
        if (!active || signal.aborted) return
        const result = typeof outcome === 'string' ? { state: outcome } : outcome
        setResult({ ...result, key, checkedAt: Date.now() })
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
  const currentResult = result?.key === key ? result : null
  const tried = !!key && attempt?.key === key
  const pending = tried && expired !== attempt && !['confirmed', 'review', 'ignore'].includes(currentResult?.state)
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
    scope, result: currentResult, pending, tried,
    check: () => groups.get(scope)?.foreground(true),
    poll: () => groups.get(scope)?.probe(),
    launch(event) {
      if (pending || !groups.get(scope)?.launch()) {
        event.preventDefault()
        return false
      }
      setAttempt({ key })
      return true
    },
  }
}
