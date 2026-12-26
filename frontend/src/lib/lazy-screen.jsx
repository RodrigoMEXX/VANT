import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { t } from './i18n.js'

// Deferred route UI: a stable, accessible page scaffold, never an empty panel.
export function RouteLoading({ label }) {
  const ref=useRef(null)
  useLayoutEffect(()=>{
    // Mark this page once. After the real content replaces the scaffold, the existing
    // Page element must not restart its entrance animation at zero opacity.
    ref.current?.closest('.page')?.setAttribute('data-route-placeholder','')
  },[])
  return <section ref={ref} className="route-loading narrow" aria-busy="true" role="status" aria-live="polite">
    {label && <div className="hdr"><h1>{t(label)}</h1></div>}
    <span className="route-loading-message">{t('Loading…')}</span>
    <div className="route-loading-surface" aria-hidden="true">
      <div className="route-loading-line" />
      <div className="route-loading-line short" />
      <div className="route-loading-line" />
    </div>
  </section>
}

// A speculative import and a real navigation share one promise: neither requests nor renders a
// view twice. Rejected speculative loads can be retried by the real lazy route. The existing
// ErrorBoundary still owns render failures.
export function createLazyScreen(loader, label) {
  let View = null
  let pending = null
  let Lazy
  const resetAfterFailure = error => {
    pending=null
    // React.lazy remembers a rejected import in its own instance. A later route mount
    // must get a new lazy instance, including when an actual navigation joined warmup.
    Lazy=lazy(preload)
    throw error
  }
  const preload = () => {
    if (!pending) {
      try {
        pending = Promise.resolve(loader()).then(module => {
          View = module.default
          return module
        }, resetAfterFailure)
      } catch (error) {
        pending=null
        Lazy=lazy(preload)
        return Promise.reject(error)
      }
    }
    return pending
  }
  Lazy = lazy(preload)
  function DeferredScreen(props) {
    // A cold screen must keep its original tree after resolving. Switching from
    // Suspense to the bare view on a parent render remounts the entire screen.
    const [{ Ready, Deferred }] = useState(() => ({ Ready: View, Deferred: Lazy }))
    return Ready ? <Ready {...props} /> : <Suspense fallback={<RouteLoading label={label} />}><Deferred {...props} /></Suspense>
  }
  DeferredScreen.preload = preload
  return DeferredScreen
}

// Load static code only, one secondary route at a time after the first usable page. A canceled
// warmup never starts its next view. No account data, API reads, service-worker changes, or
// changes to navigation/access decisions.
export function scheduleScreenWarmup(screens,{initialDelay=650,betweenDelay=120,idle=true}={}) {
  let cancelled=false,timer=null,idleId=null,index=0
  const next = delay => {
    if(cancelled||index>=screens.length)return
    timer=setTimeout(()=>{
      if(cancelled)return
      const load=()=>{
        idleId=null
        const connection=typeof navigator!=='undefined'?navigator.connection:null
        if(cancelled || (typeof document!=='undefined' && document.visibilityState==='hidden') ||
           (typeof navigator!=='undefined' && navigator.onLine===false) ||
           connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ''))return
        const screen=screens[index++]
        Promise.resolve().then(()=>screen.preload()).catch(()=>{}).finally(()=>next(betweenDelay))
      }
      if(idle&&typeof globalThis.requestIdleCallback==='function')idleId=globalThis.requestIdleCallback(load,{timeout:1400})
      else load()
    },delay)
  }
  next(initialDelay)
  return ()=>{cancelled=true;clearTimeout(timer);if(idleId!==null)globalThis.cancelIdleCallback?.(idleId)}
}
