// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { editAssignedPlan, getAssignedPlan } from '../../lib/trainer-api.js'
import { setLang } from '../../lib/i18n.js'
import AssignedPlanEditor from './AssignedPlanEditor.jsx'
import { useStore } from '../../store/useStore.js'

vi.mock('../../lib/trainer-api.js', async importOriginal => ({
  ...await importOriginal(),
  getAssignedPlan: vi.fn(),
  editAssignedPlan: vi.fn(),
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
beforeEach(async () => { await setLang('es') })
afterEach(async () => { await setLang('en') })

it('shows completed sessions as locked and opens the prescribed session without editing', async () => {
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { plan: { id: 'plan', src, weeks: [{ id: 'w1', days: { 1: ['lift'] } }] } },
    routines: [{ id: 'lift', name: 'Fuerza', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2 }] }],
    workouts: [{ d: '2026-12-07', routineIds: ['lift'] }], customEx: [],
  }
  getAssignedPlan.mockResolvedValue({ plan, token: 'initial', today: '2026-12-07', editable: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<AssignedPlanEditor athlete={{ member: { id: 'a1', name: 'Atleta' } }} />))
    const locked = host.querySelector('.tr-completed-prescription')
    expect(locked?.textContent).toContain('Fuerza')
    expect(locked?.textContent).toContain('Bloqueada')
    await act(async () => {
      locked.open = true
      locked.dispatchEvent(new Event('toggle'))
    })
    expect(locked.querySelector('h4')).not.toBeNull()
    expect(host.querySelector('.tr-dose-table')).toBeNull()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === 'Reiniciar sesión').click())
    expect(host.textContent).toContain('el entrenamiento completado se conserva en el historial')
    expect(host.querySelector('.tr-dose-table')).not.toBeNull()
    editAssignedPlan.mockResolvedValue({ plan })
    await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent === 'Revisar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({ changes: [{ id: 'lift', date: '2026-12-07', target: '2026-12-07', restart: true }] })
  } finally { await act(() => root.unmount()) }
})

it('reviews the moved session alongside an existing session before publishing', async () => {
  editAssignedPlan.mockClear()
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { plan: { id: 'plan', name: 'Semana de prueba', src, weeks: [{ id: 'w1', days: { 4: ['lift'], 0: ['run'] } }] } },
    routines: [
      { id: 'lift', name: 'Fuerza jueves', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2, reps: 8 }] },
      { id: 'run', name: 'Trabajo del domingo', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0293', sets: 3, reps: 12 }] },
    ],
    workouts: [], customEx: [], unit: 'kg',
  }
  const base = { plan, token: 'initial', today: '2026-12-09', editable: true }
  const updated = { ...base, token: 'saved', changed: true, plan: { ...plan,
    supervisedSchedule: { '2026-12-10': ['lift', 'run'], '2026-12-13': [] },
  } }
  getAssignedPlan.mockResolvedValue(base)
  editAssignedPlan.mockResolvedValue(updated)
  const host = document.createElement('div')
  const root = createRoot(host)
  const button = label => [...host.querySelectorAll('button')].find(node => node.textContent === label)
  try {
    await act(async () => { root.render(<AssignedPlanEditor athlete={{ member: { id: 'a1', name: 'Atleta sintético' } }}
      initialDate="2026-12-13" initialSession="run" />) })
    expect(host.querySelector('main.tr-program-editor')).not.toBeNull()
    expect(host.querySelector('[role="tablist"]')).not.toBeNull()
    expect(host.querySelectorAll('.tr-dose-table')).toHaveLength(1)
    expect(host.querySelector('[data-field="name"]').value).toBe('dumbbell bent over row')
    await act(async () => button('Eliminar sesión').click())
    expect(host.textContent).toContain('Pendiente de eliminar')
    await act(async () => button('Deshacer').click())
    await act(async () => button('Agregar sesión').click())
    const newSession = host.querySelector('.tr-assigned-new-session')
    expect(newSession.querySelector('[aria-label="Hoja de ejercicios"]')).not.toBeNull()
    await act(async () => newSession.querySelector('[data-action="delete-session"]').click())
    expect(host.querySelector('.tr-assigned-new-session')).toBeNull()
    await act(async () => host.querySelector('[data-session-id="run"] .tr-session-toggle').click())
    const load = [...host.querySelectorAll('.tr-dose-table')].at(-1).querySelector('input[data-field="load"]')
    await act(async () => {
      load.value = '52.5'
      load.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const fields = [...host.querySelectorAll('input[type=date]')]
    expect(fields).toHaveLength(1)
    expect(button('Guardar cambios')).toBeUndefined()
    await act(async () => {
      fields[0].value = '2026-12-10'
      fields[0].dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('Ese día ya tiene Fuerza jueves')
    await act(async () => { button('Revisar cambios').click() })
    expect(host.textContent).toContain('Vista previa del borrador')
    expect(host.querySelectorAll('.card')[0].textContent).toContain('Trabajo del domingo')
    expect(host.querySelectorAll('.card')[1].textContent).toContain('Sin sesiones programadas')
    expect(editAssignedPlan.mock.calls.map(([payload]) => payload.preview)).toEqual([true])
    await act(async () => { button('Guardar cambios').click() })
    expect(host.textContent).toContain('Cambios publicados')
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({
      memberId: 'a1', token: 'initial', preview: false,
      changes: [{ id: 'run', date: '2026-12-13', target: '2026-12-10', exercises: [{ load: 52.5 }] }],
    })
  } finally { await act(() => root.unmount()) }
}, 15000)

it('opens a draft on the clicked empty day, focuses exercise entry and publishes it on that date', async () => {
  editAssignedPlan.mockReset()
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-14', startsOn: '2026-12-14', startMode: 'calendar' },
    programmes: { plan: { id: 'plan', name: 'Programa sintético', src, weeks: [{ id: 'w1', days: { 1: ['lift'] } }] } },
    routines: [{ id: 'lift', name: 'Fuerza', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2, reps: 8 }] }],
    workouts: [{ d: '2026-12-14', routineIds: ['lift'] }], customEx: [], unit: 'kg',
  }
  const base = { plan, token: 'initial', today: '2026-12-15', editable: true }
  getAssignedPlan.mockResolvedValue(base)
  const scheduled = '2026-12-16'
  const updated = { ...base, token: 'saved', changed: true, plan: { ...plan,
    routines: [...plan.routines, { id: 'added', name: 'Nueva sesión', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0293', sets: 1, reps: 8 }] }],
    supervisedSchedule: { [scheduled]: ['added'] },
  } }
  editAssignedPlan.mockResolvedValue(updated)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const day = number => host.querySelectorAll('.tr-session-stack > .card')[number]
  const add = card => card.querySelector('.tr-assigned-empty-action')
  const button = label => [...host.querySelectorAll('button')].find(node => node.textContent === label)
  try {
    await act(async () => root.render(<AssignedPlanEditor athlete={{ member: { id: 'synthetic' } }} />))
    expect(add(day(0))).toBeNull()
    expect(day(0).textContent).toContain('Completada · Bloqueada')
    await act(async () => button('Vista del cliente').click())
    expect(add(day(2))).toBeNull()
    await act(async () => button('Vista del cliente').click())
    expect(add(day(1))).not.toBeNull()
    expect(add(day(2))).not.toBeNull()
    await act(async () => add(day(2)).click())
    expect(day(2).querySelector('input[type=date]').value).toBe(scheduled)
    const search = day(2).querySelector('[data-smart-row] input')
    expect(document.activeElement).toBe(search)
    expect(add(day(2))).toBeNull()
    expect(add(day(1))).not.toBeNull()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    await act(async () => button('Revisar cambios').click())
    expect(editAssignedPlan).not.toHaveBeenCalled()
    await act(async () => {
      search.value = 'dumbbell bent over row'
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))
    await act(async () => search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(day(2).querySelectorAll('[data-exercise-row]')).toHaveLength(1)
    await act(async () => button('Revisar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({ preview: true, changes: [
      { add: true, date: scheduled, exercises: [{ exerciseId: '0293' }] },
    ] })
    await act(async () => button('Guardar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({ preview: false, changes: [{ add: true, date: scheduled }] })
    expect(day(2).textContent).toContain('Nueva sesión')
    expect(day(0).textContent).toContain('Completada · Bloqueada')
  } finally {
    await act(() => root.unmount())
    host.remove()
  }
}, 15000)

it('reorders pending sessions in calendar slots with a single save', async () => {
  editAssignedPlan.mockReset()
  const src = { kind:'trainer-program', trainerId:'coach', programId:'plan', version:1 }
  const plan = {
    programme:{id:'plan',startedOn:'2026-12-07',startsOn:'2026-12-07',startMode:'calendar'},
    programmes:{plan:{id:'plan',src,weeks:[{id:'w1',days:{1:['old'],2:['one'],4:['two'],6:['three']}}]}},
    routines:['old','one','two','three'].map(id=>({id,name:id,origin:{...src,weekId:'w1'},ex:[{id:'0027',sets:2}]})),
    workouts:[{d:'2026-12-07',routineId:'old'}], customEx:[],
  }
  const updated={plan:{...plan,supervisedSchedule:{'2026-12-08':['three'],'2026-12-10':['one'],'2026-12-12':['two']}},token:'next',today:'2026-12-08',editable:true,changed:true}
  getAssignedPlan.mockResolvedValue({plan,token:'initial',today:'2026-12-08',editable:true})
  editAssignedPlan.mockResolvedValue(updated)
  const host=document.createElement('div'), root=createRoot(host)
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  try {
    await act(async()=>root.render(<AssignedPlanEditor athlete={{member:{id:'qa'}}}/>))
    expect(button('Reordenar sesiones')).toBeUndefined()
    const handles=()=>[...host.querySelectorAll('[data-action="session-order-handle"]')]
    expect(handles()).toHaveLength(3)
    const up=()=>handles()[2].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}))
    await act(async()=>up())
    await act(async()=>handles()[1].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true})))
    expect(editAssignedPlan).not.toHaveBeenCalled()
    expect(button('Revisar cambios')).toBeUndefined()
    const keys=[['2026-12-08','one'],['2026-12-10','two'],['2026-12-12','three']].map(row=>JSON.stringify(row))
    await act(async()=>button('Guardar cambios').click())
    expect(editAssignedPlan).toHaveBeenCalledTimes(1)
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({preview:false,reorder:{orderedKeys:[keys[2],keys[0],keys[1]],days:{'2026-12-08':['three'],'2026-12-10':['one'],'2026-12-12':['two']}}})
    expect(host.textContent).toContain('Cambios publicados')
  } finally { await act(()=>root.unmount()) }
})

it.each([401, 403, 404, 409])('L2 preserves a draft unless authorization fails on a %i save response', async status => {
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { plan: { name: 'Private program', id: 'plan', src, weeks: [{ id: 'w1', days: { 1: ['one'], 3: ['two'] } }] } },
    routines: ['one','two'].map(id => ({ id, name: 'Private ' + id, origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2 }] })),
    workouts: [], customEx: [],
  }
  const initial = { plan, token: 'initial', today: '2026-12-07', editable: true }
  getAssignedPlan.mockResolvedValue(initial)
  editAssignedPlan.mockReset().mockRejectedValueOnce({ status, data: { code: status === 409 ? 'stale-plan' : 'not-shared' } })
  const host = document.createElement('div'), root = createRoot(host)
  const button = label => [...host.querySelectorAll('button')].find(node => node.textContent === label)
  try {
    await act(async () => root.render(<AssignedPlanEditor athlete={{ member: { id: 'qa', name: 'Private athlete' } }} />))
    expect(button('Reordenar sesiones')).toBeUndefined()
    await act(async () => host.querySelector('[data-action="session-order-handle"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
        await act(async () => button('Guardar cambios').click())
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(button('Guardar cambios')!==undefined).toBe(status===409)
    expect(host.textContent).not.toContain('Vista previa')
    if (status !== 409) expect(host.textContent).not.toContain('Private')
  } finally { await act(() => root.unmount()) }
})

it('direct touch handle reorders original cards, preserves locked dates, restores focus and cancels without writing', async () => {
  const src={kind:'trainer-program',trainerId:'coach',programId:'plan',version:1}
  const plan={programme:{id:'plan',startedOn:'2026-12-07',startsOn:'2026-12-07',startMode:'calendar'},
    programmes:{plan:{id:'plan',src,weeks:[{id:'w1',days:{1:['old'],2:['one'],4:['two'],6:['three']}}]}},
    routines:['old','one','two','three'].map(id=>({id,name:id,origin:{...src,weekId:'w1'},ex:[{id:'0027',sets:2}]})),
    workouts:[{d:'2026-12-07',routineId:'old'}],customEx:[]}
  getAssignedPlan.mockResolvedValue({plan,token:'initial',today:'2026-12-08',editable:true})
  editAssignedPlan.mockReset()
  const host=document.createElement('div'),root=createRoot(host)
  document.body.append(host)
  const card=id=>host.querySelector('[data-session-id="'+id+'"]')
  const handle=id=>card(id).querySelector('[data-action="session-order-handle"]')
  const day=id=>card(id).closest('section.card')
  const order=()=>[...host.querySelectorAll('[data-session-order-key]')].map(row=>row.dataset.sessionId)
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  const hit=vi.spyOn(document,'elementFromPoint')
  const emit=(id,type)=>handle(id).dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'touch',button:0,clientX:20,clientY:20}))
  try {
    await act(async()=>root.render(<AssignedPlanEditor athlete={{member:{id:'qa'}}}/>))
    expect(order()).toEqual(['one','two','three'])
    expect(host.querySelector('.tr-completed-prescription').textContent).toContain('old')
    expect(handle('three').style.touchAction).toBe('none')
    expect(card('three').style.touchAction).toBe('')
    const firstDay=day('one')
    hit.mockImplementation(()=>card('one'))
    await act(()=>emit('three','pointerdown'))
    await act(()=>emit('three','pointermove'))
    await act(()=>emit('three','pointercancel'))
    expect(order()).toEqual(['one','two','three'])
    await act(()=>emit('three','pointerdown'))
    await act(()=>emit('three','pointerup'))
    expect(order()).toEqual(['three','one','two'])
    expect(day('three')).toBe(firstDay)
    expect(document.activeElement).toBe(handle('three'))
    expect(card('one').querySelector('[inert]')).not.toBeNull()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    await act(()=>button('Deshacer').click())
    expect(order()).toEqual(['one','two','three'])
    expect(card('one').querySelector('[inert]')).toBeNull()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    // Editing a prescription disables the ordering affordances.
    const field=card('one').querySelector('input[type=date]')
    await act(()=>{field.value='2026-12-09';field.dispatchEvent(new Event('input',{bubbles:true}))})
    expect(host.querySelectorAll('[data-action="session-order-handle"]')).toHaveLength(0)
  } finally {hit.mockRestore();await act(()=>root.unmount());host.remove()}
})

it('drags a lone pending session to an empty future date, multiple times before a single save', async () => {
  const src={kind:'trainer-program',trainerId:'coach',programId:'plan',version:1}
  const plan={programme:{id:'plan',startedOn:'2026-12-07',startsOn:'2026-12-07',startMode:'calendar'},
    programmes:{plan:{id:'plan',src,weeks:[{id:'w1',days:{1:['old'],4:['one']}}]}},
    routines:['old','one'].map(id=>({id,name:id,origin:{...src,weekId:'w1'},ex:[{id:'0027',sets:2}]})),
    workouts:[{d:'2026-12-07',routineId:'old'}],customEx:[]}
  const updated={plan:{...plan,supervisedSchedule:{'2026-12-10':[],'2026-12-12':['one']}},token:'next',today:'2026-12-09',editable:true,changed:true}
  getAssignedPlan.mockResolvedValue({plan,token:'initial',today:'2026-12-09',editable:true})
  editAssignedPlan.mockReset().mockResolvedValue(updated)
  const host=document.createElement('div'),root=createRoot(host)
  document.body.append(host)
  const button=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  const handle=()=>host.querySelector('[data-action="session-order-handle"]')
  const zone=date=>host.querySelector('[data-session-empty-key="'+date+'"]')
  const hit=vi.spyOn(document,'elementFromPoint')
  const drop=async(date='2026-12-12')=>{
    hit.mockImplementation(()=>zone(date))
    const source=handle()
    const emit=type=>source.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'touch',button:0,clientX:20,clientY:20}))
    await act(()=>emit('pointerdown'))
    await act(()=>emit('pointerup'))
  }
  try {
    await act(()=>root.render(<AssignedPlanEditor athlete={{member:{id:'qa'}}}/>))
    expect(handle()).toBeTruthy()
    expect(host.querySelector('[aria-label="Subir one"]')).toBeNull()
    expect(host.querySelector('[aria-label="Bajar one"]')).toBeNull()
    expect(host.querySelector('[data-session-empty-key="2026-12-08"]')).toBeNull()
    expect(zone('2026-12-12')).toBeTruthy()
    await drop()
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('12')
    expect(document.activeElement).toBe(handle())
    expect(editAssignedPlan).not.toHaveBeenCalled()
    expect(host.querySelector('[data-session-id="one"] [inert]')).toBeTruthy()
    await drop('2026-12-11')
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('11')
    await act(()=>button('Deshacer').click())
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('12')
    await act(()=>button('Deshacer').click())
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('10')
    expect(document.activeElement).toBe(handle())
    await drop()
    expect(button('Revisar cambios')).toBeUndefined()
    await act(()=>button('Guardar cambios').click())
    expect(editAssignedPlan).toHaveBeenCalledTimes(1)
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({memberId:'qa',token:'initial',preview:false,reorder:{originalKeys:[JSON.stringify(['2026-12-10','one'])],days:{'2026-12-10':[],'2026-12-12':['one']}}})
    expect(host.querySelector('.tr-completed-prescription')).toBeTruthy()
  } finally {hit.mockRestore();await act(()=>root.unmount());host.remove()}
})

it('composes occupied and empty drops, including moving the same session twice, then saves the exact final week once', async()=>{
  const src={kind:'trainer-program',trainerId:'coach',programId:'plan',version:1}
  const plan={programme:{id:'plan',startedOn:'2026-12-07',startsOn:'2026-12-07',startMode:'calendar'},
    programmes:{plan:{id:'plan',src,weeks:[{id:'w1',days:{1:['old'],2:['one'],4:['two'],6:['three']}}]}},
    routines:['old','one','two','three'].map(id=>({id,name:id,origin:{...src,weekId:'w1'},ex:[{id:'0027',sets:2}]})),
    workouts:[{d:'2026-12-07',routineId:'old'}],customEx:[]}
  const initial={plan,token:'initial',today:'2026-12-08',editable:true}
  const days={'2026-12-07':['old'],'2026-12-08':[],'2026-12-09':['one'],'2026-12-10':[],'2026-12-11':['three'],'2026-12-12':['two'],'2026-12-13':[]}
  getAssignedPlan.mockResolvedValue(initial)
  editAssignedPlan.mockReset().mockResolvedValue({...initial,token:'saved',changed:true,plan:{...plan,supervisedSchedule:days}})
  const host=document.createElement('div'),root=createRoot(host);document.body.append(host)
  const card=id=>host.querySelector('[data-session-id="'+id+'"]')
  const empty=date=>host.querySelector('[data-session-empty-key="'+date+'"]')
  const hit=vi.spyOn(document,'elementFromPoint')
  const drop=async(id,target)=>{
    hit.mockImplementation(()=>target)
    const handle=card(id).querySelector('[data-action="session-order-handle"]')
    const emit=type=>handle.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'touch',button:0,clientX:20,clientY:20}))
    await act(()=>emit('pointerdown'));await act(()=>emit('pointerup'))
  }
  const button=text=>[...host.querySelectorAll('button')].find(e=>e.textContent===text)
  try {
    await act(()=>root.render(<AssignedPlanEditor athlete={{member:{id:'qa'}}}/>))
    await drop('three',card('one')) // Tues three, Thurs one, Sat two
    await drop('three',empty('2026-12-09'))
    await drop('three',empty('2026-12-11'))
    await drop('one',empty('2026-12-09'))
    expect(button('Revisar cambios')).toBeUndefined()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    const originalKeys=[['2026-12-08','one'],['2026-12-10','two'],['2026-12-12','three']].map(row=>JSON.stringify(row))
    await act(()=>button('Guardar cambios').click())
    expect(editAssignedPlan).toHaveBeenCalledTimes(1)
    expect(editAssignedPlan.mock.lastCall[0]).toEqual({memberId:'qa',token:'initial',preview:false,reorder:{weekStart:'2026-12-07',originalKeys,orderedKeys:[originalKeys[0],originalKeys[2],originalKeys[1]],days}})
  } finally {hit.mockRestore();await act(()=>root.unmount());host.remove()}
})

it.each(['same','stale','completed','revoked','other-account','signed-out'])('recovers a moved week after route remount only for the same authorized baseline (%s)', async scenario => {
  const src={kind:'trainer-program',trainerId:'qa-coach-back',programId:'plan',version:1}
  const plan={programme:{id:'plan',startedOn:'2026-12-07',startsOn:'2026-12-07',startMode:'calendar'},
    programmes:{plan:{id:'plan',name:'QA programme',src,weeks:[{id:'w1',days:{1:['one'],3:['two'],5:['three']}}]}},
    routines:['one','two','three'].map(id=>({id,name:id,origin:{...src,weekId:'w1'},ex:[{id:'0027',sets:2}]})),
    workouts:[],customEx:[]}
  const initial={plan,token:'baseline-hash',today:'2026-12-07',editable:true}
  const oldUser=useStore.getState().user
  useStore.setState({user:{id:'qa-coach-back'}})
  getAssignedPlan.mockReset().mockResolvedValue(initial)
  editAssignedPlan.mockReset().mockResolvedValue({...initial,token:'saved',changed:true})
  const host=document.createElement('div');document.body.append(host)
  let root=createRoot(host)
  const mount=()=>act(async()=>root.render(<AssignedPlanEditor athlete={{member:{id:'qa-athlete-back'}}}/>))
  const unmount=()=>act(()=>root.unmount())
  const visible=()=>[...host.querySelectorAll('[data-session-id]')].map(row=>row.dataset.sessionId)
  const btn=label=>[...host.querySelectorAll('button')].find(node=>node.textContent===label)
  try {
    await mount()
    const handle=()=>host.querySelector('[data-session-id="three"] [data-action="session-order-handle"]')
    const up=()=>act(async()=>handle().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true})))
    await up();await up()
    expect(visible()).toEqual(['three','one','two'])
    expect(editAssignedPlan).not.toHaveBeenCalled()
    await unmount()
    if(scenario==='stale') getAssignedPlan.mockResolvedValue({...initial,token:'new-hash'})
    if(scenario==='completed') getAssignedPlan.mockResolvedValue({...initial,plan:{...plan,workouts:[{d:'2026-12-11',routineId:'three'}]}})
    if(scenario==='revoked') getAssignedPlan.mockRejectedValue({status:403})
    if(scenario==='other-account') useStore.setState({user:{id:'different-coach'}})
    if(scenario==='signed-out'){useStore.setState({user:null});useStore.setState({user:{id:'qa-coach-back'}})}
    root=createRoot(host);await mount()
    expect(getAssignedPlan).toHaveBeenCalledTimes(2)
    expect(editAssignedPlan).not.toHaveBeenCalled()
    if(scenario==='same'){
      expect(visible()).toEqual(['three','one','two'])
      expect(btn('Guardar cambios')).toBeTruthy()
      await act(async()=>btn('Deshacer').click())
      expect(visible()).toEqual(['one','three','two'])
      await act(async()=>btn('Guardar cambios').click())
      expect(editAssignedPlan).toHaveBeenCalledTimes(1)
      await unmount();root=createRoot(host);getAssignedPlan.mockResolvedValue(initial);await mount()
      expect(btn('Guardar cambios')).toBeUndefined()
    }else{
      expect(btn('Guardar cambios')).toBeUndefined()
      if(scenario==='revoked') expect(host.textContent).not.toContain('QA programme')
      else expect(visible()).toEqual(scenario==='completed'?['one','two']:['one','two','three'])
    }
  }finally{await unmount();host.remove();useStore.setState({user:null});useStore.setState({user:oldUser})}
})

it('localizes the assigned programme navigation and week labels in English', async () => {
  await setLang('en')
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { plan: { id: 'plan', name: 'Fuerza', src, weeks: [{ id: 'w1', days: { 1: ['lift'] } }] } },
    routines: [{ id: 'lift', name: 'Fuerza', origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2 }] }],
    workouts: [], customEx: [], unit: 'kg',
  }
  getAssignedPlan.mockResolvedValue({ plan, token: 'initial', today: '2026-12-07', editable: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<AssignedPlanEditor athlete={{ member: { id: 'a1', name: 'Atleta sintético' } }} />))
    const buttons = [...host.querySelectorAll('button')].map(b => b.textContent.trim())
    expect(buttons).toContain('Client view')
    expect(host.querySelector('[role="tab"]').textContent.trim()).toBe('Week 1')
    expect(host.textContent).toContain('Programme assigned to Atleta sintético')
    expect(host.textContent).toContain('No sessions scheduled.')
    expect(host.textContent).toContain('Fuerza')
  } finally { await act(() => root.unmount()) }
})
