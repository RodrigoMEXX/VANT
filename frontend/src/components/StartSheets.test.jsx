// @vitest-environment happy-dom
// #930: Start can pick which workout, today's first; #976: a planned session can open on a preview
// with Start at its foot. Neither starts anything on its own.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from './ui.jsx'
import { todayISO, isoOf } from '../lib/format.js'
import { compileTrainerRowExercise } from '../../../api/trainers/program-compile.js'

const started = vi.hoisted(() => [])
const menus = vi.hoisted(() => [])
vi.mock('../sheets.jsx', () => ({ startFlow: (ids, opts) => started.push(opts?.lead ? { ids, lead: opts.lead.ex.map(x => x.id) } : ids), menuSheet: m => menus.push(m) }))
import { plannedDayPreviewSheet, startPickerSheet, startOrPreview, previewSheet, personalRoutinePreviewSheet } from './StartSheets.jsx'
import TabBar, { START_HOLD_MS } from './TabBar.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => () => {}, useLocation: () => ({ pathname: '/home' }) }))

bindUI(useUI)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
const wd = new Date(todayISO() + 'T12:00:00').getDay()
beforeEach(() => {
  started.length = 0
  menus.length = 0
  const S = structuredClone(DEF)
  S.routines = [
    { id: 'push', name: 'Push', emoji: null, ex: [{ id: '0025', sets: 3, reps: 8, w: 60 }] },
    { id: 'pull', name: 'Pull', emoji: null, ex: [{ id: '0027', sets: 3, reps: 10 }] },
    { id: 'mob', name: 'Morning mobility', emoji: null, ex: [{ id: '1162', sets: 2, reps: 12 }] },
  ]
  S.week = { [wd]: ['push'], [(wd + 1) % 7]: ['pull'] }
  S.weighIn = false
  useStore.setState({ S, user: { id: 1, name: 'x' } })
  useUI.setState({ sheets: [], toastMsg: '' })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const renderTop = () => { const sh = useUI.getState().sheets.at(-1); act(() => root.render(sh.render(() => useUI.getState().closeSheet(sh.id)))) }
const rowTitles = sel => [...host.querySelectorAll(sel + ' .lrow-t')].map(e => e.textContent)
const click = text => act(() => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text || b.querySelector('.lrow-t')?.textContent === text).click())

describe('the start picker (#930)', () => {
  it('has today first, then every other routine (unscheduled ones too), then freestyle', () => {
    startPickerSheet(); renderTop()
    expect(rowTitles('.start-today')).toEqual(['Push'])
    const all = rowTitles('.menu-list')
    expect(all).toEqual(['Push', 'Pull', 'Morning mobility', 'Freestyle workout (pick as you go)'])
    click('Morning mobility')
    expect(started).toEqual([['mob']])
    expect(useUI.getState().sheets).toHaveLength(0)
  })
  it('the Start tab: a tap starts today, a long press opens the picker, "Let me pick" asks every time', () => {
    vi.useFakeTimers()
    try {
      const onStart = vi.fn(), onPick = vi.fn()
      const btn = () => host.querySelector('[data-tour="start"]')
      act(() => root.render(<TabBar onStart={onStart} onPick={onPick} />))
      act(() => btn().click())
      expect(onStart).toHaveBeenCalledWith(['push'])
      act(() => btn().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
      act(() => vi.advanceTimersByTime(START_HOLD_MS + 10))
      expect(onPick).toHaveBeenCalledTimes(1)
      act(() => btn().dispatchEvent(new PointerEvent('pointerup', { bubbles: true })))
      act(() => btn().click())   // the release of the hold starts nothing
      expect(onStart).toHaveBeenCalledTimes(1)
      act(() => useStore.getState().update(s => { s.startPick = 'ask' }))
      act(() => btn().click())
      expect(onPick).toHaveBeenCalledTimes(2)
      expect(onStart).toHaveBeenCalledTimes(1)
    } finally { vi.useRealTimers() }
  })
})

describe('the preview (#976)', () => {
  it('offers the active session instead of hiding every action when another workout is in progress', () => {
    const date = todayISO()
    const origin = { kind: 'trainer-program', trainerId: 'coach', programId: 'p', weekId: 'w' }
    const S = structuredClone(DEF)
    S.routines = [{ id: 'push', name: 'Push', origin, ex: [{ id: '0025', sets: 2, reps: 8 }] }]
    S.programmes = { p: { id: 'p', src: origin, weeks: [{ id: 'w', days: { [wd]: ['push'] } }] } }
    S.programme = { id: 'p', startedOn: date, startsOn: date }
    S.active = { id: 'previous', d: date, name: 'Previous', entries: [{ id: '0025', sets: [] }] }
    useStore.setState({ S, user: { id: 'athlete' }, supervisedLive: true })
    plannedDayPreviewSheet(date); renderTop()
    click('Start Push')
    renderTop()
    expect(host.textContent).toContain('Finish the current workout first.')
    expect([...host.querySelectorAll('button')].some(button => button.textContent.includes('Continue session'))).toBe(true)
    expect(useStore.getState().S.active.id).toBe('previous')
    useStore.setState({ supervisedLive: false })
  })
  it('opens a completed assigned workout for continued recording without removing the record', () => {
    const date = todayISO()
    const origin = { kind: 'trainer-program', trainerId: 'coach', programId: 'p', weekId: 'w' }
    const saved = { id: 'finished', d: date, supervised: true, routineIds: ['push'], name: 'Push', entries: [{ id: '0025', sets: [{ done: true, w: 60, r: 8 }, { done: false, w: 60, r: 8 }] }] }
    const S = structuredClone(DEF)
    S.routines = [{ id: 'push', name: 'Push', origin, ex: [{ id: '0025', sets: 2, reps: 8 }] }]
    S.programmes = { p: { id: 'p', src: origin, weeks: [{ id: 'w', days: { [wd]: ['push'] } }] } }
    S.programme = { id: 'p', startedOn: date, startsOn: date }
    S.workouts = [saved]
    useStore.setState({ S, user: { id: 'athlete' }, supervisedLive: true })
    plannedDayPreviewSheet(date); renderTop()
    click('Continue workout')
    expect(useStore.getState().S.active).toMatchObject({ editingWorkoutId: 'finished', entries: saved.entries })
    expect(useStore.getState().S.workouts).toEqual([saved])
    useStore.setState({ supervisedLive: false })
  })
  it('starts at once with the setting off, and previews with it on', () => {
    startOrPreview(['push'])
    expect(started).toEqual([['push']])
    act(() => useStore.getState().update(s => { s.previewStart = true }))
    startOrPreview(['push'])
    expect(started).toHaveLength(1)
    renderTop()
    expect(host.querySelector('h3').textContent).toBe('Push')
    const items = [...host.querySelectorAll('.preview-list li')]
    expect(items).toHaveLength(1)
    expect(items[0].querySelector('.lrow-s').textContent).toMatch(/^3 sets · /)
    click('Start Push')
    expect(started).toEqual([['push'], ['push']])
  })
  it('allows starting separate workouts scheduled for another date', () => {
    const tomorrow = new Date(todayISO() + 'T12:00:00')
    tomorrow.setDate(tomorrow.getDate() + 1)
    act(() => useStore.getState().update(s => {
      s.week[tomorrow.getDay()] = ['pull', 'mob']
      s.weekApart = { [tomorrow.getDay()]: true }
    }))
    plannedDayPreviewSheet(isoOf(tomorrow)); renderTop()
    expect([...host.querySelectorAll('h4')].map(h => h.textContent)).toEqual(['Pull', 'Morning mobility'])
    expect(host.querySelectorAll('.preview-list li')).toHaveLength(2)
    click('Start Pull')
    expect(started).toEqual([['pull']])
  })

  it('previews the compiled trainer jog with only the 15-minute prescription and no speed', () => {
    const {ex}=compileTrainerRowExercise({id:'jog',exerciseId:'0685',name:'Trote',kind:'cardio',duration:900,rpe:5})
    act(()=>useStore.getState().update(s=>{s.routines.push({id:'cardio',name:'Trote',origin:{kind:'trainer-program'},ex:[ex]})}))
    previewSheet(['cardio']);renderTop()
    const line=host.querySelector('.preview-list li').textContent
    expect(line).toContain('15 min')
    expect(line).not.toContain('km/h')
  })

  it('keeps the cardio start duration out of the preview when the dose has only speed', () => {
    act(() => useStore.getState().update(s => {
      s.routines.push({ id: 'cardio', name: 'Cardio', ex: [{
        id: '2197', mode: 'cardio', prescribedSets: [{ speed: 10 }],
      }] })
    }))
    previewSheet(['cardio']); renderTop()
    expect(host.querySelector('.preview-list li').textContent).toContain('Duration unknown')
    expect(host.querySelector('.preview-list li').textContent).not.toContain('20 min')
    expect(host.querySelector('.workout-effort')).toBeNull()
  })

  it('shows the saved target in the personal preview and opens a technique-only sheet from its thumbnail', () => {
    useStore.setState({ user: { id: 'synthetic', accountBenefits: { complementary: true } } })
    act(() => useStore.getState().update(s => {
      s.routines.push({ id: 'cardio', name: 'Personal cardio', ex: [{
        id: '0685', mode: 'cardio', prescriptionKind: 'cardio', quickCardio: true,
        sets: 2, min: 25, speed: 0, targetHrZone: 3, targetRpe: 7,
      }] })
    }))
    personalRoutinePreviewSheet('cardio'); renderTop()
    const row = host.querySelector('.preview-list li')
    expect(row.textContent).toContain('Target zone 3')
    expect(row.textContent).toContain('RPE 7')
    expect(row.textContent).not.toContain('0 km/h')
    const thumb = row.querySelector('button.routine-technique-thumb')
    expect(thumb.getAttribute('aria-label')).toMatch(/^Show technique for /)
    expect(thumb.querySelector('img')).not.toBeNull()
    act(() => thumb.click())
    expect(useUI.getState().sheets).toHaveLength(2)
    renderTop()
    expect(host.querySelector('h3').textContent).toMatch(/run/i)
    expect(host.textContent).not.toContain('Add to my plan')
    click('Close')
    renderTop()
    expect(host.querySelector('h3').textContent).toBe('Personal cardio')
  })

  it('can swap to another workout from the preview', () => {
    previewSheet(['pull']); renderTop()
    click('Choose a different workout')
    renderTop()
    expect(host.querySelector('h3').textContent).toBe('What are we training?')
  })
})

describe('the exercises you didn’t get to (#985)', () => {
  const yesterday = () => { const d = new Date(todayISO() + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10) }
  const leftPull = () => useStore.setState(st => ({ S: { ...st.S,
    routines: st.S.routines.map(r => (r.id === 'pull' ? { ...r, ex: [{ id: '0027' }, { id: '0029' }, { id: '0031' }] } : r)),
    workouts: [{ id: 'w9', d: yesterday(), start: 1, routineIds: ['pull'], entries: [{ id: '0027', rid: 'pull', sets: [{ w: 40, r: 10, done: true }] }] }] } }))

  it('Start asks once: with them first, then today; the answer is remembered', () => {
    leftPull()
    startOrPreview(['push'])
    expect(started).toEqual([])
    const m = menus.at(-1)
    expect(m.title).toBe('You didn’t get to 2 exercises last time')
    expect(m.items[0].label).toBe('Start with the 2 exercises you didn’t get to')
    m.items[0].onClick()
    expect(started).toEqual([{ ids: ['push'], lead: ['0029', '0031'] }])
    expect(useStore.getState().S.leftoverSeen).toBe('w9')
    startOrPreview(['push'])
    expect(started.at(-1)).toEqual(['push'])                 // no second ask
    expect(menus).toHaveLength(1)
  })

  it('"Just today’s plan" lets them go, and today’s own routine is never offered twice', () => {
    leftPull()
    startOrPreview(['pull'])                                    // the same routine again: it has them anyway
    expect(menus).toHaveLength(0)
    expect(started).toEqual([['pull']])
    startOrPreview(['push'])
    menus.at(-1).items[1].onClick()
    expect(started.at(-1)).toEqual(['push'])
    expect(useStore.getState().S.leftoverSeen).toBe('w9')
  })

  it('the picker offers them on top, then today', () => {
    leftPull()
    startPickerSheet(); renderTop()
    expect(host.textContent).toContain('Start with the 2 exercises you didn’t get to')
    expect(host.textContent).toContain('then Push')
    click('Start with the 2 exercises you didn’t get to')
    expect(started).toEqual([{ ids: ['push'], lead: ['0029', '0031'] }])
  })
})
