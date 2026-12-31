import { expect, it } from 'vitest'
import { applyOps } from '../../../api/trainers/ops.js'
import { compileTrainerProgram } from '../../../api/trainers/program-compile.js'
import { circuitOf, doneStep, runStep, startRun, stationNow, stationsOf, tickRun } from './circuit.js'
import { modeOf, exLine, setLabel, buildSets, insertWarmupRow, defaultConfig } from './history.js'
import { distanceKmOf } from './distance.js'
import { planPrintHTML } from './plan-share.js'
import { _setLangState } from './i18n-core.js'
import { programmeStatus, reconcileProgrammeSchedule } from './programmes.js'
import { buildSessionEntries } from './session-start.js'

function install(exercises, unit = 'kg') {
  const program = {
    id: 'trainer-program', name: 'Fuerza', version: 1,
    weeks: [{ id: 'w1', sessions: [{ id: 's1', name: 'Lunes', slot: 'AM', weekday: 1, exercises }] }],
  }
  const bundle = compileTrainerProgram(program, { trainer: { id: 'coach' }, startDate: '2026-11-23' })
  const state = { routines: [], customEx: [], workouts: [], week: {}, unit, startFrom: 'last' }
  applyOps(state, [{ op: 'program.install', bundle }], { by: { kind: 'trainer', id: 'coach' }, t: 1 })
  return state
}

it('opens prescribed sets in the athlete workout with exact targets and separate logged effort', () => {
  const state = install([
    { id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', variableSets: [
      { reps: 10, load: 100, rir: 3 }, { reps: 9, load: 110, rir: 2 }, { reps: 10, load: 110, rir: 0 },
    ] },
    { id: 'plank', exerciseId: '0463', name: 'Plancha', kind: 'isometric', duration: 35, rpe: 8, restSec: 45 },
    { id: 'run', exerciseId: '0026', name: 'Running', kind: 'running', distance: 2.5, distanceUnit: 'km' },
  ], 'lb')
  const [press, plank, run] = buildSessionEntries(state, state.routines[0])
  expect(press.sets.map(set => [set.r, set.w, set.targetRir])).toEqual([[10, 220.4623, 3], [9, 242.5085, 2], [10, 242.5085, 0]])
  expect(press.sets.every(set => set.rir == null && !set.done)).toBe(true)
  expect(plank.sets[0]).toMatchObject({ sec: 35, targetRpe: 8, restSec: 45, done: false })
  expect(run.sets[0]).toMatchObject({ m: 2500, done: false })
})

it('runs a circuit with distinct doses, rests and station counts', () => {
  const state = install([
    { id: 'sprint', name: 'Aceleración con trineo', kind: 'sprint', group: 'c1', groupKind: 'circuit', variableSets: [
      { reps: 1, distance: 20, load: 20, intensityPct: 90, restSec: 5 },
      { reps: 1, distance: 30, load: 10, intensityPct: 95, restSec: 7 },
    ] },
    { id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', group: 'c1', groupKind: 'circuit', sets: 1, reps: 8, restSec: 6 },
  ])
  const entries = buildSessionEntries(state, state.routines[0])
  const unit = [0, 1]
  const cfg = circuitOf(entries, unit, { onTarget: true })
  const stations = stationsOf(entries, unit, modeOf)
  let run = startRun({ unit, cfg, stations }, 1)
  run = doneStep(run, 1001).run
  expect(stationNow(run, 0)).toMatchObject({ m: 20, w: 20, intensityPct: 90 })
  run = doneStep(run, 2001).run
  expect(runStep(run)).toMatchObject({ k: 'rest', sec: 5 })
  run = tickRun(run, 7001).run
  expect(stationNow(run, 1)).toMatchObject({ reps: 8 })
  run = doneStep(run, 8001).run
  expect(runStep(run)).toMatchObject({ k: 'rest', sec: 6 })
  run = tickRun(run, 14001).run
  expect(stationNow(run, 0)).toMatchObject({ m: 30, w: 10, intensityPct: 95 })
  run = doneStep(run, 15001).run
  expect(run.ended).toBe('done')
  expect(run.log.map(item => item.m)).toEqual([0, 1, 0])
})

it('keeps the existing plan before a trainer programme starts and activates it on the scheduled date', () => {
  const state = install([{ id: 'press', exerciseId: '0025', name: 'Press', kind: 'strength', reps: 8 }])
  expect(state.week).toEqual({})
  expect(programmeStatus(state, '2026-11-22')).toMatchObject({ pending: true, current: null })
  expect(reconcileProgrammeSchedule(state, '2026-11-22')).toBe(false)
  expect(reconcileProgrammeSchedule(state, '2026-11-23')).toBe(true)
  expect(state.week[1]).toEqual([state.routines[0].id])
})


it('installs a coach 15-minute jog and opens a duration-only athlete session without inventing speed or distance', () => {
  const state = install([{id:'jog', exerciseId:'0685', name:'Trote', kind:'cardio', duration:900, rpe:5}])
  const cfg=state.routines[0].ex[0]
  expect(cfg.prescribedSets).toEqual([{min:15,targetRpe:5}])
  expect(cfg).not.toHaveProperty('speed')
  // History and athlete preferences must not introduce a speed the coach never prescribed.
  state.workouts=[{d:'2026-11-20',entries:[{id:cfg.id,target:cfg,sets:[{min:20,speed:8,done:true}]}]}]
  const [entry]=buildSessionEntries(state,state.routines[0],{supervised:true})
  expect(entry.sets).toEqual([{min:15,targetRpe:5,done:false}])
  expect(distanceKmOf(entry.sets[0])).toBe(0)
  const actual={...entry.sets[0],done:true,speed:8}
  expect(setLabel(cfg.id,actual,cfg,'kmh')).toBe('15 min @ 8 km/h')
  expect(distanceKmOf(actual)).toBe(2)
})

it.each(['en','es'])('renders duration-only plan, history and PDF without speed (%s)', lang => {
  _setLangState(lang,{},null,null)
  try {
    const state=install([{id:'jog',exerciseId:'0685',name:'Trote',kind:'cardio',duration:900}])
    const cfg=state.routines[0].ex[0]
    expect(exLine(cfg,'kg','kmh')).toBe('1 × 15 min')
    expect(setLabel(cfg.id,{min:15,done:true},cfg,'kmh')).toBe('15 min')
    expect(planPrintHTML(state,'QA',{routineId:state.routines[0].id})).not.toContain('15 min @')
    expect(setLabel(cfg.id,{min:15,km:2,done:true},cfg,'kmh')).toContain('2 km')
  } finally { _setLangState('en',{},null,null) }
})

it('preserves an explicit legacy cardio speed and variable per-set speed through assignment', () => {
  const state=install([{id:'jog',exerciseId:'0685',name:'Trote',mode:'cardio',variableSets:[{duration:900,speed:8},{duration:600,speed:9.5}]}])
  const [entry]=buildSessionEntries(state,state.routines[0],{supervised:true})
  expect(entry.sets).toEqual([{min:15,speed:8,done:false},{min:10,speed:9.5,done:false}])
})

it('does not seed unprescribed duration-only speed in legacy target rows or warmups but leaves new machine defaults', () => {
  const st={exWeights:{},workouts:[],unit:'kg'}
  const cfg={id:'0685',mode:'cardio',min:15,sets:1}
  expect(buildSets(st,cfg,{useTarget:true})).toEqual([{min:15,done:false}])
  expect(insertWarmupRow([], 'cardio',cfg)[0]).not.toHaveProperty('speed')
  expect(defaultConfig('0685').speed).toBe(8)
})

it('keeps unspecified metrics absent for every trainer exercise kind, even with athlete history', () => {
  const state = install([
    { id:'strength', exerciseId:'0025', kind:'strength', sets:2, reps:8, rir:2 },
    { id:'hold', name:'Hold', kind:'isometric', sets:1, rpe:5 },
    { id:'carry', name:'Carry', kind:'distance', sets:1, rpe:6 },
    { id:'sprint', name:'Sprint', kind:'sprint', sets:1, intensityPct:90 },
    { id:'run', name:'Run', kind:'running', sets:1, distance:400 },
    { id:'cardio', name:'Bike', kind:'cardio', sets:1, rpe:4 },
    { id:'jump', name:'Jump', kind:'plyometric', sets:1 },
    { id:'throw', name:'Throw', kind:'ballistic', sets:1 },
  ])
  state.workouts = [{d:'2026-11-20',entries:[{id:'0025',sets:[{r:12,w:75,done:true}]}]}]
  const entries=buildSessionEntries(state,state.routines[0],{supervised:true})
  expect(entries[0].sets.map(s=>[s.r,s.w])).toEqual([[8,undefined],[8,undefined]])
  for (const [i,fields] of [[1,['sec','w']],[2,['m','w']],[3,['m','w','targetReps']],[4,['targetReps','w']],[5,['min','speed']],[6,['r','w']],[7,['r','w']]]) {
    for (const f of fields) expect(entries[i].sets[0][f],i+':'+f).toBeUndefined()
  }
  expect(entries[1].target.sec).toBeUndefined()
  expect(entries[2].target.m).toBeUndefined()
})

it('does not replace explicitly cleared variable metrics or zero load and RIR with defaults', () => {
  const state=install([
    {id:'hold',name:'Hold',kind:'isometric',duration:30,load:10,variableSets:[{duration:30,load:0},{duration:null,load:null}]},
    {id:'strength',exerciseId:'0025',kind:'strength',reps:8,load:100,rir:3,variableSets:[{reps:8,load:0,rir:0},{reps:null,load:null,rir:null}]},
    {id:'carry',name:'Carry',kind:'distance',distance:25,variableSets:[{distance:25},{distance:null}]}
  ])
  const [hold,lift,carry]=buildSessionEntries(state,state.routines[0],{supervised:true})
  expect(hold.sets).toEqual([{sec:30,w:0,done:false},{done:false}])
  expect(lift.sets).toEqual([{r:8,w:0,targetRir:0,done:false},{done:false}])
  expect(carry.sets).toEqual([{m:25,done:false},{done:false}])
})

it('suppresses invented measurements in captions and PDFs', () => {
  const state=install([{id:'lift',exerciseId:'0025',kind:'strength',sets:1},{id:'hold',name:'Hold',kind:'isometric'}, {id:'carry',name:'Carry',kind:'distance'}, {id:'bike',name:'Bike',kind:'cardio'}])
  const entries=buildSessionEntries(state,state.routines[0],{supervised:true})
  for (const e of entries) {
    expect(setLabel(e.id,e.sets[0],e.target,'kmh')).toBe('')
    expect(exLine(e.target,'kg','kmh')).not.toMatch(/(?:45|20 min|20 m|undefined|10 reps)/)
  }
  const html=planPrintHTML(state,'QA',{routineId:state.routines[0].id})
  expect(html).not.toMatch(/1 × (?:10|0:45|20 m)|20 min/)
})

it('leaves unprescribed circuit loads and reps absent after completing the station', async () => {
  const { logStation }=await import('./circuit.js')
  const state=install([{id:'press',exerciseId:'0025',kind:'strength',group:'a',groupKind:'circuit',sets:1}])
  const entries=buildSessionEntries(state,state.routines[0],{supervised:true})
  const [station]=stationsOf(entries,[0],modeOf)
  expect(station.doses[0].reps).toBeNull()
  expect(station.doses[0].w).toBeNull()
  logStation(entries,station,0,{reps:null,w:null,sec:5,at:1000})
  expect(entries[0].sets[0]).not.toHaveProperty('r')
  expect(entries[0].sets[0]).not.toHaveProperty('w')
})

it('translates old explicit duration and distance fields without fabricating absent values', () => {
  const state=install([{id:'hold',name:'Hold',mode:'time',duration:35},{id:'bike',name:'Bike',mode:'cardio',duration:900},{id:'carry',name:'Carry',mode:'distance',distance:25}])
  const [hold,bike,carry]=buildSessionEntries(state,state.routines[0],{supervised:true})
  expect(hold.sets[0]).toMatchObject({sec:35})
  expect(bike.sets[0]).toMatchObject({min:15})
  expect(carry.sets[0]).toMatchObject({m:25})
  expect(hold.sets[0]).not.toHaveProperty('w')
  expect(bike.sets[0]).not.toHaveProperty('speed')
})

it('keeps absent per-side weight unknown after editing or ticking one limb', async () => {
  const { setSideField,toggleSide }=await import('./workout-model.js')
  const st={workouts:[],exWeights:{},unit:'kg'}
  const [entry]=buildSessionEntries(st,{id:'r',origin:{kind:'trainer'},ex:[{id:'0025',mode:'reps',side:true,sets:1,reps:8}]},{supervised:true})
  let row=entry.sets[0]
  expect(row.sides.L.w).toBeUndefined()
  expect(row.sides.R.r).toBe(4)
  row=setSideField(row,'L','w',12)
  row=toggleSide(row,'L')
  expect(row.sides.L.w).toBe(12)
  expect(row.sides.R.w).toBeUndefined()
  expect(row.w).toBeUndefined()
})
