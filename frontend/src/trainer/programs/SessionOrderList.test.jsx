// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import SessionOrderList, { applyTemplateOrder, moveOrderedKey } from './SessionOrderList.jsx'
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('template permutation preserves metadata/doses and invalid moves are no-ops', () => {
  const rows=[{id:'a',weekday:1,slot:'AM',exercises:[{id:'e',reps:2}]},{id:'b',weekday:2,slot:'custom',slotLabel:'Noche'}]
  expect(applyTemplateOrder(rows,['b','a'])).toEqual([{id:'b',weekday:1,slot:'AM'},{...rows[0],weekday:2,slot:'custom',slotLabel:'Noche'}])
  expect(applyTemplateOrder(rows,['a','a'])).toBe(rows)
  expect(moveOrderedKey(['a','b'],'bad','a')).toEqual(['a','b'])
})

it('pointer drop moves to a valid destination; cancellation and outside drop preserve order', async () => {
  const slots=['a','b','c'].map(key=>({key,name:key,label:'slot '+key}))
  function List(){const [order,setOrder]=useState(['a','b','c']);return <SessionOrderList slots={slots} order={order} onChange={setOrder}/>}
  const host=document.createElement('div'), root=createRoot(host)
  document.body.append(host)
  const row=key=>host.querySelector('[data-session-order-key="'+key+'"]')
  const handle=key=>row(key).querySelector('[data-action="session-order-handle"]')
  const order=()=>[...host.querySelectorAll('[data-session-order-key]')].map(e=>e.dataset.sessionOrderKey)
  const hit=vi.spyOn(document,'elementFromPoint')
  const emit=(key,type,pointerId=1)=>handle(key).dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId,button:0,clientX:10,clientY:10}))
  try {
    await act(()=>root.render(<List/>))
    hit.mockImplementation(()=>row('a'))
    await act(()=>emit('c','pointerdown'))
    await act(()=>emit('c','pointermove'))
    await act(()=>emit('c','pointerup'))
    expect(order()).toEqual(['c','a','b'])
    await act(()=>emit('c','pointerdown'))
    await act(()=>emit('c','pointercancel'))
    await act(()=>emit('c','pointerup'))
    expect(order()).toEqual(['c','a','b'])
    hit.mockReturnValue(null)
    await act(()=>emit('c','pointerdown'))
    await act(()=>emit('c','pointerup'))
    expect(order()).toEqual(['c','a','b'])
  } finally { hit.mockRestore(); await act(()=>root.unmount()); host.remove() }
})
