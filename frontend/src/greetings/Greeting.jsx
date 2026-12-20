import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { useStore } from '../store/useStore.js'
import catalog from './greetings.es-MX.json'
import { chooseGreeting, confirmedGreetingReturn, contextFromSignals, greetingName, localDay, renderParts } from './greetings.mjs'
import './greeting.css'

let animatedUser = null
// A restored page or app returning from the background is a new visible opening.
window.addEventListener('pagehide', () => { animatedUser = null })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') animatedUser = null })
useStore.subscribe(state => { if (!state.user || (animatedUser && state.user.id !== animatedUser)) animatedUser = null })
const byId = id => catalog.greetings.find(g => g.id === id)
const cacheKey = id => `vant-greetings:v${catalog.schema_version}:${id}`
function clearLegacyCache(id) { try { localStorage.removeItem(`vant-greetings:${id}`) } catch {} }
function readCache(id) { try { const rows = JSON.parse(localStorage.getItem(cacheKey(id))); return Array.isArray(rows) ? rows.filter(x => x && typeof x.day === 'string' && byId(x.id)) : [] } catch { return [] } }
function saveCache(id, history) { try { localStorage.setItem(cacheKey(id), JSON.stringify(history)) } catch {} }

export default function Greeting({ user, training = false, plannedRest = false }) {
  const title = useRef(null)
  const [selection, setSelection] = useState(null)
  const [day, setDay] = useState(() => localDay())
  const [play, setPlay] = useState(false)
  const [replay, setReplay] = useState(0)
  const userId = user?.id, name = greetingName(user)
  useEffect(() => {
    const check = () => setDay(localDay())
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    const clock = window.setInterval(check, 30_000)
    return () => { clearInterval(clock); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [])
  useEffect(() => {
    if (!userId) { setSelection(null); return }
    clearLegacyCache(userId)
    let cancelled = false, running = false
    const url = `/api/greetings?v=${catalog.schema_version}`
    const select = async () => {
      if (running || cancelled) return
      running = true
      const cached = readCache(userId)
      const known = cached.find(x => x.day === day)
      if (known) setSelection({ id: known.id, owner: userId, day })
      try {
        if (navigator.onLine === false) throw new Error('offline')
        const data = await api(url, { timeout: 4000 })
        if (cancelled) return
        const history = (Array.isArray(data?.history) ? data.history : []).filter(x => x && byId(x.id))
        const context = contextFromSignals({ plannedRest, hasPlannedSessions:training, confirmedReturn:confirmedGreetingReturn(history, day) })
        const chosen = chooseGreeting({ catalog, athleteId:userId, name, day, context, history })
        const proposed = known || chosen.entry
        const entry = chosen.reused ? chosen.entry : (await api(url, { method:'POST', body:JSON.stringify({ day, id:proposed.id, version:catalog.schema_version }), timeout:4000 })).entry
        if (cancelled || !byId(entry?.id)) return
        // Keep a phrase already shown offline today stable. The server winner is shared by
        // connected devices; on the next day every client reads that common history.
        const visible = known && known.id !== entry.id ? { day, id:known.id, provisional:true } : entry
        saveCache(userId, [...history.filter(x => x.day !== day).sort((a,b)=>a.day.localeCompare(b.day)).slice(-179), visible])
        setSelection({ id: visible.id, owner: userId, day })
      } catch {
        if (cancelled || known) return
        const provisional = chooseGreeting({ catalog, athleteId:userId, name, day, context:'unknown', history:cached })
        if (provisional) {
          const row = { ...provisional.entry, provisional:true }
          saveCache(userId, [...cached.slice(-179), row])
          setSelection({ id:row.id, owner:userId, day })
        }
      } finally { running = false }
    }
    select()
    window.addEventListener('online', select)
    return () => { cancelled = true; window.removeEventListener('online', select) }
  }, [userId, day])
  const greeting = selection?.owner === userId && selection.day === day && byId(selection.id)
  const parts = greeting && renderParts(greeting, name)
  useEffect(() => {
    const resume = () => {
      if (!parts || animatedUser === userId) return
      animatedUser = userId
      setPlay(true)
      setReplay(value => value + 1)
    }
    const visible = () => { if (document.visibilityState === 'visible') resume() }
    const restored = event => { if (event.persisted) resume() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pageshow', restored)
    return () => { document.removeEventListener('visibilitychange', visible); window.removeEventListener('pageshow', restored) }
  }, [userId, selection?.id, name])
  useLayoutEffect(() => {
    if (!parts || !title.current) return
    if (animatedUser !== userId) { animatedUser = userId; setPlay(true) }
    const el = title.current
    const fit = () => {
      el.style.fontSize = ''
      if (!el.clientWidth || el.scrollWidth <= el.clientWidth) return
      const max = parseFloat(getComputedStyle(el).fontSize)
      const min = Math.min(max, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * .875)
      // Fit against the rendered text (including the actual font and tracking), not text length.
      // Keep a readable minimum; only unusually long legacy names need the ellipsis at that size.
      let low = min, high = max
      while (high - low > .25) {
        const middle = (low + high) / 2
        el.style.fontSize = `${middle}px`
        if (el.scrollWidth <= el.clientWidth) low = middle
        else high = middle
      }
      el.style.fontSize = `${low}px`
    }
    fit()
    let disposed = false
    document.fonts?.ready?.then(() => { if (!disposed) fit() })
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    if (observer && el.parentElement) observer.observe(el.parentElement)
    window.addEventListener('resize', fit)
    return () => { disposed = true; observer?.disconnect(); window.removeEventListener('resize', fit) }
  }, [selection?.id, name, userId])
  return <h1 ref={title} className={'vant-greeting' + (play ? ' vant-greeting--play' : '')} aria-label={parts ? parts.join(' ') : undefined}>{parts && <><span key={`first-${replay}`} className="vant-greeting__part" aria-hidden="true">{parts[0]}</span>{' '}<span key={`second-${replay}`} className="vant-greeting__part" aria-hidden="true">{parts[1]}</span></>}</h1>
}
