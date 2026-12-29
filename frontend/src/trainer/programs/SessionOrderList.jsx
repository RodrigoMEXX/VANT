import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export function moveOrderedKey(order, source, target) {
  const from = order.indexOf(source), to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return order
  const next = [...order]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export function templateSlots(sessions) {
  return [...sessions].sort((a,b) => (a.weekday + 6) % 7 - (b.weekday + 6) % 7)
}
export const templateSlotLabel = session => weekdays[session.weekday] + ' · ' + (session.slot === 'custom' ? session.slotLabel || 'Personalizado' : session.slot)
export function applyTemplateOrder(sessions, order) {
  const slots = templateSlots(sessions), byId = new Map(slots.map(s => [s.id,s]))
  if (order.length !== slots.length || new Set(order).size !== slots.length || !order.every(id => byId.has(id))) return sessions
  return order.map((id, i) => {
    const source = byId.get(id), { weekday, slot, slotLabel } = slots[i]
    const next = { ...source, weekday, slot }
    if (slotLabel === undefined) delete next.slotLabel
    else next.slotLabel = slotLabel
    return next
  })
}

// The destination labels are fixed occupied slots, while the names move.
// Pointer capture applies only to the handle; the surrounding list scrolls normally.
export default function SessionOrderList({ slots, order, onChange, disabled = false }) {
  const root = useRef(null), drag = useRef(null)
  const [hover, setHover] = useState(null)
  const names = new Map(slots.map(slot => [slot.key,slot.name]))
  const move = (from, to) => { if (!disabled) onChange(moveOrderedKey(order, from, to)) }
  const step = (key, offset) => {
    const target = order[order.indexOf(key) + offset]
    if (target !== undefined) move(key, target)
  }
  const hit = event => {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-session-order-key]')
    return row && root.current?.contains(row) ? row.dataset.sessionOrderKey : null
  }
  const clear = () => { drag.current = null; setHover(null) }
  return <div ref={root} className="tr-session-stack" aria-label="Orden de las sesiones">
    <p className="muted small">Arrastra desde el asa, o usa las flechas. Se mantienen los días programados.</p>
    {order.map((key,i) => <article key={key} data-session-order-key={key} className="tr-session-card"
      style={{padding:12, borderColor:hover === key ? 'var(--acc)' : undefined, display:'grid',gap:8}}>
      <span className="small muted">{slots[i].label}</span>
      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <button type="button" data-action="session-order-handle" disabled={disabled} aria-label={'Arrastrar ' + names.get(key)}
          style={{touchAction:'none',cursor:'grab',minWidth:44,minHeight:44}}
          onKeyDown={event => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault(); step(key,event.key === 'ArrowUp' ? -1 : 1)
          }}
          onPointerDown={event => {
            if (disabled || drag.current || event.button !== 0) return
            event.preventDefault()
            event.currentTarget.focus()
            event.currentTarget.setPointerCapture?.(event.pointerId)
            drag.current = { key, pointerId:event.pointerId }; setHover(key)
          }} onPointerMove={event => {
            if (drag.current?.pointerId === event.pointerId) setHover(hit(event))
          }} onPointerUp={event => {
            if (drag.current?.pointerId !== event.pointerId) return
            const target = hit(event), source = drag.current.key
            clear()
            if (target !== null) move(source,target)
          }} onPointerCancel={clear} onLostPointerCapture={clear}>↕</button>
        <strong style={{flex:'1 1 100px'}}>{names.get(key)}</strong>
        <div className="tr-session-tools">
          <button type="button" aria-label={'Subir '+names.get(key)} disabled={disabled || i===0} onClick={()=>step(key,-1)}>↑</button>
          <button type="button" aria-label={'Bajar '+names.get(key)} disabled={disabled || i===order.length-1} onClick={()=>step(key,1)}>↓</button>
        </div>
      </div>
    </article>)}
  </div>
}

// Direct-card ordering shares the same permutation rule as the compact list.
// Only the handle captures touch; the session fields and surrounding page can scroll.
export function useDirectSessionOrder(order, onChange, disabled = false, { emptyKeys = [], onEmptyDrop } = {}) {
  const root = useRef(null), drag = useRef(null), focus = useRef(null), frame = useRef(null)
  const [hover, setHover] = useState(null)
  const stopFrame = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
  }
  const clear = event => {
    if (event && drag.current?.pointerId !== event.pointerId) return
    stopFrame(); drag.current = null; setHover(null)
  }
  useLayoutEffect(() => () => { stopFrame(); drag.current = null }, [])
  useLayoutEffect(() => { if (disabled) clear() }, [disabled])
  const hit = event => {
    const row = document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-session-order-key], [data-session-empty-key]')
    if (!row || !root.current?.contains(row)) return null
    return row.dataset.sessionOrderKey ?? (row.dataset.sessionEmptyKey !== undefined && emptyKeys.includes(row.dataset.sessionEmptyKey) ? 'empty:' + row.dataset.sessionEmptyKey : null)
  }
  // A captured pointer cannot natively pan a touch surface. Scroll only the
  // nearest vertical viewport containing these cards, while the pointer is
  // held inside its edge band. Re-hit-test after each frame as rows move.
  const scrollViewport = () => {
    const page = document.scrollingElement
    for (let node = root.current; node && node !== page && node !== document.body; node = node.parentElement) {
      if (/(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node
    }
    return page
  }
  const scrollDelta = state => {
    const el = state.scrollEl
    if (!el) return 0
    const rect = el === document.scrollingElement
      ? {top:0,bottom:window.innerHeight,left:0,right:window.innerWidth}
      : el.getBoundingClientRect()
    const top = Math.max(0,rect.top), bottom = Math.min(window.innerHeight,rect.bottom)
    const band = Math.min(72,(bottom-top)/3)
    if (band <= 0 || state.clientX < Math.max(0,rect.left) || state.clientX > Math.min(window.innerWidth,rect.right) ||
        state.clientY < top || state.clientY > bottom) return 0
    const velocity = state.clientY < top+band ? -(top+band-state.clientY)/band
      : state.clientY > bottom-band ? (state.clientY-(bottom-band))/band : 0
    if ((velocity < 0 && el.scrollTop <= 0) || (velocity > 0 && el.scrollTop >= el.scrollHeight-el.clientHeight-1)) return 0
    return velocity * 750
  }
  const scrollFrame = now => {
    frame.current = null
    const state = drag.current
    if (!state || !root.current?.isConnected) return
    const speed = scrollDelta(state)
    if (!speed) { state.lastFrame = null; return }
    const elapsed = state.lastFrame === null ? 16 : Math.min(32,Math.max(0,now-state.lastFrame))
    state.lastFrame = now
    state.scrollEl.scrollBy({top:speed*elapsed/1000,behavior:'instant'})
    setHover(hit(state))
    frame.current = requestAnimationFrame(scrollFrame)
  }
  const track = event => {
    const state = drag.current
    if (state?.pointerId !== event.pointerId) return
    state.clientX = event.clientX; state.clientY = event.clientY
    setHover(hit(state))
    if (scrollDelta(state)) {
      if (frame.current === null) frame.current = requestAnimationFrame(scrollFrame)
    } else { stopFrame(); state.lastFrame = null }
  }
  const move = (from,to) => {
    if (disabled) return
    const next = moveOrderedKey(order,from,to)
    if (next === order) return
    if (root.current?.contains(document.activeElement)) focus.current = from
    onChange(next,from)
  }
  useLayoutEffect(() => {
    if (!focus.current) return
    const key=focus.current; focus.current=null
    const row=[...(root.current?.querySelectorAll('[data-session-order-key]') || [])].find(el=>el.dataset.sessionOrderKey===key)
    row?.querySelector('[data-action="session-order-handle"]')?.focus({preventScroll:true})
  },[order])
  const controls = (key,name) => {
    const i=order.indexOf(key)
    if (disabled || i<0 || (order.length<2 && !emptyKeys.length)) return {}
    const step = offset => move(key,order[i+offset])
    return {
      orderKey:key, orderHover:hover===key,
      orderControls:<div className="tr-session-grip-wrap">
        <button type="button" data-action="session-order-handle" className="tr-session-grip" aria-label={'Arrastrar '+name}
          aria-description="Usa las flechas arriba y abajo para reordenar. Para cambiar a un día vacío, arrastra o edita la fecha de la sesión."
          title="Arrastrar sesión" style={{touchAction:'none',cursor:'grab',minWidth:44,minHeight:44}}
          onKeyDown={event=>{
            if(event.key==='Escape' && drag.current) {event.preventDefault();clear();return}
            if(event.key!=='ArrowUp'&&event.key!=='ArrowDown') return
            event.preventDefault(); step(event.key==='ArrowUp'?-1:1)
          }}
          onPointerDown={event=>{
            if(drag.current || event.button!==0) return
            event.preventDefault(); event.currentTarget.focus({preventScroll:true})
            event.currentTarget.setPointerCapture?.(event.pointerId)
            drag.current={key,pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY,scrollEl:scrollViewport(),lastFrame:null}; setHover(key)
          }}
          onPointerMove={track}
          onPointerUp={event=>{
            if(drag.current?.pointerId!==event.pointerId) return
            const target=hit(event),source=drag.current.key; clear()
            if(target?.startsWith('empty:')) {
              const empty=target.slice(6)
              if (!disabled && emptyKeys.includes(empty)) { focus.current=source; onEmptyDrop?.(source,empty) }
            } else if(target!==null) move(source,target)
          }}
          onPointerCancel={clear} onLostPointerCapture={clear}>
          <svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20" fill="currentColor">
            {[5,10,15].flatMap(y=>[5,11].map(x=><circle key={x+':'+y} cx={x} cy={y} r="1.5"/>))}
          </svg>
        </button>
      </div>,
    }
  }
  const emptyProps = key => !disabled && emptyKeys.includes(key) ? {
    'data-session-empty-key':key,
    'data-session-empty-hover':hover === 'empty:'+key ? 'true' : undefined,
  } : {}
  return {root,controls,emptyProps,restoreFocus:key=>{focus.current=key}}
}


// Protect pending arrangements when leaving by link or reload/close.
export function useUnsavedScheduleWarning(dirty, onDiscard) {
  const discard=useRef(onDiscard)
  discard.current=onDiscard
  useEffect(()=>{
    if (!dirty) return
    const unload=event=>{event.preventDefault();event.returnValue=''}
    const link=event=>{
      const anchor=event.target?.closest?.('a[href]')
      if (!anchor || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || anchor.hasAttribute('download') || (anchor.target && anchor.target!=='_self') || anchor.href===window.location.href) return
      if (!window.confirm('¿Descartar los cambios de sesiones sin guardar?')) {
        event.preventDefault();event.stopPropagation()
      } else discard.current?.()
    }
    window.addEventListener('beforeunload',unload)
    document.addEventListener('click',link,true)
    return ()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',link,true)}
  },[dirty])
}

export function ScheduleDraftActions({busy=false,onUndo,onSave}) {
  return <div className="tr-schedule-draft-bar">
    <span role="status">Cambios sin guardar</span>
    <button type="button" className="tr-draft-undo" disabled={busy} onClick={onUndo}>Deshacer</button>
    <button type="button" className="primary" disabled={busy} onClick={onSave}>{busy?'Guardando…':'Guardar cambios'}</button>
  </div>
}
