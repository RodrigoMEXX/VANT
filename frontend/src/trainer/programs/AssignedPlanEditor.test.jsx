// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { editAssignedPlan, getAssignedPlan } from '../../lib/trainer-api.js'
import AssignedPlanEditor from './AssignedPlanEditor.jsx'

vi.mock('../../lib/trainer-api.js', async importOriginal => ({
  ...await importOriginal(),
  getAssignedPlan: vi.fn(),
  editAssignedPlan: vi.fn(),
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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

it('reorders pending sessions in calendar slots only after preview and save', async () => {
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
    await act(async()=>button('Revisar cambios').click())
    const keys=[['2026-12-08','one'],['2026-12-10','two'],['2026-12-12','three']].map(row=>JSON.stringify(row))
    expect(editAssignedPlan.mock.lastCall[0]).toEqual({memberId:'qa',token:'initial',preview:true,reorder:{weekStart:'2026-12-07',originalKeys:keys,orderedKeys:[keys[2],keys[0],keys[1]]}})
    await act(async()=>button('Guardar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toMatchObject({preview:false,reorder:{orderedKeys:[keys[2],keys[0],keys[1]]}})
    expect(host.textContent).toContain('Cambios publicados')
  } finally { await act(()=>root.unmount()) }
})

it.each([401, 403, 404, 409])('L2 invalidates the old preview on a %i save response', async status => {
  const src = { kind: 'trainer-program', trainerId: 'coach', programId: 'plan', version: 1 }
  const plan = {
    programme: { id: 'plan', startedOn: '2026-12-07', startsOn: '2026-12-07', startMode: 'calendar' },
    programmes: { plan: { name: 'Private program', id: 'plan', src, weeks: [{ id: 'w1', days: { 1: ['one'], 3: ['two'] } }] } },
    routines: ['one','two'].map(id => ({ id, name: 'Private ' + id, origin: { ...src, weekId: 'w1' }, ex: [{ id: '0027', sets: 2 }] })),
    workouts: [], customEx: [],
  }
  const initial = { plan, token: 'initial', today: '2026-12-07', editable: true }
  getAssignedPlan.mockResolvedValue(initial)
  editAssignedPlan.mockReset().mockResolvedValueOnce(initial)
    .mockRejectedValueOnce({ status, data: { code: status === 409 ? 'stale-plan' : 'not-shared' } })
  const host = document.createElement('div'), root = createRoot(host)
  const button = label => [...host.querySelectorAll('button')].find(node => node.textContent === label)
  try {
    await act(async () => root.render(<AssignedPlanEditor athlete={{ member: { id: 'qa', name: 'Private athlete' } }} />))
    expect(button('Reordenar sesiones')).toBeUndefined()
    await act(async () => host.querySelector('[data-action="session-order-handle"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
    await act(async () => button('Revisar cambios').click())
    expect(host.textContent).toContain('Vista previa')
    await act(async () => button('Guardar cambios').click())
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(host.textContent).not.toContain('Guardar cambios')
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
    await act(()=>button('Cancelar orden').click())
    expect(order()).toEqual(['one','two','three'])
    expect(card('one').querySelector('[inert]')).toBeNull()
    expect(editAssignedPlan).not.toHaveBeenCalled()
    // Editing a prescription disables the ordering affordances.
    const field=card('one').querySelector('input[type=date]')
    await act(()=>{field.value='2026-12-09';field.dispatchEvent(new Event('input',{bubbles:true}))})
    expect(host.querySelectorAll('[data-action="session-order-handle"]')).toHaveLength(0)
  } finally {hit.mockRestore();await act(()=>root.unmount());host.remove()}
})

it('drags a lone pending session to an empty future date, cancels or reviews and saves without mixing order', async () => {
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
  const zone=()=>host.querySelector('[data-session-empty-key="2026-12-12"]')
  const hit=vi.spyOn(document,'elementFromPoint')
  const drop=async()=>{
    hit.mockImplementation(()=>zone())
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
    expect(zone()).toBeTruthy()
    await drop()
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('12')
    expect(document.activeElement).toBe(host.querySelector('[data-session-id="one"] .tr-session-toggle'))
    expect(editAssignedPlan).not.toHaveBeenCalled()
    expect(host.querySelector('[data-session-id="one"] [inert]')).toBeTruthy()
    await act(()=>button('Cancelar movimiento').click())
    expect(host.querySelector('[data-session-id="one"]').closest('section').textContent).toContain('10')
    expect(document.activeElement).toBe(handle())
    await drop()
    await act(()=>button('Revisar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toEqual({memberId:'qa',token:'initial',preview:true,changes:[{id:'one',date:'2026-12-10',target:'2026-12-12'}]})
    await act(()=>button('Guardar cambios').click())
    expect(editAssignedPlan.mock.lastCall[0]).toEqual({memberId:'qa',token:'initial',preview:false,changes:[{id:'one',date:'2026-12-10',target:'2026-12-12'}]})
    expect(host.querySelector('.tr-completed-prescription')).toBeTruthy()
  } finally {hit.mockRestore();await act(()=>root.unmount());host.remove()}
})
