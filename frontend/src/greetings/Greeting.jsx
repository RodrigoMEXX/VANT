import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { useStore } from '../store/useStore.js'
import catalog from './greetings.es-MX.json'
import { chooseGreeting, localDay, renderParts } from './greetings.mjs'
import './greeting.css'

let animatedUser = null
// A restored page or app returning from the background is a new visible opening.
window.addEventListener('pagehide', () => { animatedUser = null })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') animatedUser = null })
useStore.subscribe(state => { if (!state.user || (animatedUser && state.user.id !== animatedUser)) animatedUser = null })
const byId = id => catalog.greetings.find(g => g.id === id)
const cacheKey = id => `vant-greetings:${id}`
function readCache(id) { try { return JSON.parse(localStorage.getItem(cacheKey(id))) || [] } catch { return [] } }
function saveCache(id, history) { try { localStorage.setItem(cacheKey(id), JSON.stringify(history)) } catch {} }

export default function Greeting({ user, training = false }) {
  const title = useRef(null)
  const [selection, setSelection] = useState(null)
  const [day, setDay] = useState(() => localDay())
  const [play, setPlay] = useState(false)
  const [replay, setReplay] = useState(0)
  const userId = user?.id, name = user?.preferredName || user?.name
  useEffect(() => {
    const check = () => setDay(localDay())
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [])
  useEffect(() => {
    if (!userId || typeof name !== 'string' || !name.trim()) { setSelection(null); return }
    let cancelled = false
    const select = async () => {
      if (document.fonts?.ready) await document.fonts.ready
      if (cancelled) return
      const el = title.current, style = el && getComputedStyle(el)
      let ctx = null
      try { ctx = document.createElement('canvas').getContext('2d') } catch {}
      if (ctx && style) ctx.font = `${style.fontWeight} 16px ${style.fontFamily}`
      const fits = parts => !ctx || !el || !el.clientWidth || ctx.measureText(parts.join(' ')).width <= el.clientWidth
      const options = { catalog, athleteId: userId, name, day, context: training ? 'training' : 'unknown', fits }
      let cached = readCache(userId)
      const known = cached.find(x => x.day === day && byId(x.id))
      if (known) setSelection({ id: known.id, owner: userId, day })
      try {
        const { history } = await api('/api/greetings', { timeout: 4000 })
        if (cancelled) return
        const chosen = chooseGreeting({ ...options, history })
        const entry = chosen.reused ? chosen.entry : (await api('/api/greetings', { method: 'POST', body: JSON.stringify(chosen.entry), timeout: 4000 })).entry
        if (cancelled || !byId(entry?.id)) return
        cached = [...history.filter(x => x.day !== day), entry]
        saveCache(userId, cached)
        setSelection(current => current?.owner === userId && current.day === day && current.provisional ? current : { id: entry.id, owner: userId, day })
      } catch {
        if (cancelled || known) return
        const provisional = chooseGreeting({ ...options, context: 'unknown', history: [] })
        if (provisional) setSelection(current => current?.owner === userId && current.day === day ? current : { id: provisional.greeting.id, owner: userId, day, provisional: true })
      }
    }
    select()
    window.addEventListener('online', select)
    return () => { cancelled = true; window.removeEventListener('online', select) }
  }, [userId, day, name])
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
