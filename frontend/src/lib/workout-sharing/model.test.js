import { describe, expect, it } from 'vitest'
import { activityShareData, buildShareModel, SHARE_FAMILIES, shareAvailability, stickerMetricIds } from './model.js'

const strength = (start, weight) => ({
  id: String(start), start, end: start + 3150000,
  entries: [{ id: 'squat', sets: [{ w: weight, r: 5, done: true }, { w: 200, r: 10, done: false }] }],
  prs: ['squat'],
})
const state = { unit: 'kg', workouts: [] }
const metric = (model, id) => model.metrics.find(m => m.id === id)?.value

describe('workout sharing data', () => {
  it('keeps only measured values and never treats unknown lap lengths as distance splits', () => {
    const data = activityShareData({ d: '2026-11-30', sport: 'run', min: 25, km: 5, laps: [290, 320], title: 'Private' }, state, 'sport')
    const run = buildShareModel(data, { distanceUnit: 'mi' })
    expect(metric(run, 'distance')).toBe('3.11 mi')
    expect(metric(run, 'energy')).toBeUndefined()
    expect(run.series[0].values).toEqual([290, 320])
    expect(run.rows.map(r => r.value)).toEqual(['4:50', '5:20'])
    expect(JSON.stringify(run)).not.toContain('Private')
  })

  it('makes only duration available for a minimal activity', () => {
    const data = activityShareData({ sport: 'other', min: 12 }, state, 'sport')
    const model = buildShareModel(data)
    expect(model.metrics.map(m => m.id)).toEqual(['duration'])
    expect(model.date).toBe('')
    expect(model.rows).toEqual([])
    expect(model.series).toEqual([])
  })

  it('counts completed strength sets and checks a saved weight PR against earlier sessions', () => {
    const workout = strength(2000, 100)
    const data = activityShareData(workout, { ...state, workouts: [strength(1000, 95), workout, strength(4000, 120)] })
    expect(data.records[0]).toMatchObject({ value: 100, previous: 95 })
    const model = buildShareModel(data, { weightUnit: 'lb', metricIds: ['sets', 'volume'] })
    expect(model.selected.map(m => m.id)).toEqual(['sets', 'volume'])
    expect(metric(model, 'sets')).toBe('1')
    expect(metric(model, 'reps')).toBe('5')
    expect(model.rows).toHaveLength(1)
    expect(model.record.value).toMatch(/lb$/)
    expect(activityShareData(workout, state).records).toEqual([])
  })

  it('keeps distances of different hybrid positions separate', () => {
    const workout = strength(2000, 100)
    workout.entries.push(
      { id: 'treadmill', target: { mode: 'cardio' }, sets: [{ km: 4, min: 20, done: true }] },
      { id: 'bike', target: { mode: 'cardio' }, sets: [{ km: 6, min: 15, done: true }] },
    )
    const model = buildShareModel(activityShareData(workout, state))
    expect(model.type).toBe('hybrid')
    expect(model.metrics.filter(m => m.id.startsWith('distance:')).map(m => m.value)).toEqual(['4 km', '6 km'])
    expect(metric(model, 'distance')).toBeUndefined()
  })

  it('requires a verified record and a local photo for their respective templates', () => {
    const model = buildShareModel(activityShareData({ sport: 'other', min: 12 }, state, 'sport'))
    expect(shareAvailability('09', model, {})).toBe('record')
    expect(shareAvailability('10', model, {})).toBe('photo')
    expect(shareAvailability('05', model, {})).toBeNull()
  })
})

it('uses recorded treadmill interval time for pace and keeps elapsed session time separate', () => {
  const session = {
    start: 1000, end: 3601000,
    entries: [{ id: 'treadmill', n: 'Treadmill run', target: { mode: 'cardio' }, sets: [{ km: 4, min: 20, done: true }] }],
  }
  const model = buildShareModel(activityShareData(session, state))
  expect(model.type).toBe('running')
  expect(metric(model, 'duration')).toBe('1:00:00')
  expect(metric(model, 'pace')).toBe('5:00 /km')
})

it('uses only recorded effort from completed work for the optional RPE metric', () => {
  const session = strength(1000, 100)
  session.entries[0].sets[0].rpe = 8
  session.entries[0].sets[1].rpe = 10
  session.entries[0].sets.push({ w: 40, r: 8, done: true, phase: 'warmup', rpe: 6 })
  const model = buildShareModel(activityShareData(session, state))
  expect(metric(model, 'rpe')).toBe('8')
  expect(model.rows[0].value).toContain('RPE 8')
})

it('selects the five new layouts from recorded data and gates missing laps or distance', () => {
  const data = activityShareData({ sport: 'run', min: 33, km: 4.01, kcal: 206, laps: [495, 507, 497, 497] }, state, 'sport')
  const model = buildShareModel(data)
  const defaults = id => stickerMetricIds(SHARE_FAMILIES.find(f => f.id === id), model)
  expect(defaults('11')).toEqual(['duration', 'energy'])
  expect(defaults('12')).toEqual(['energy'])
  expect(defaults('14')).toEqual(['distance', 'pace'])
  expect(defaults('15')).toEqual(['distance', 'pace', 'duration', 'energy'])
  expect(model.rows[0]).toMatchObject({ type: 'lap', seconds: 495, compact: '8′15″' })
  expect(shareAvailability('13', model, {})).toBeNull()
  const missing = buildShareModel(activityShareData({ sport: 'other', min: 30 }, state, 'sport'))
  expect(shareAvailability('12', missing, {})).toBe('noCalories')
  expect(shareAvailability('13', missing, {})).toBe('noLaps')
  expect(shareAvailability('14', missing, {})).toBe('noPace')
  expect(shareAvailability('15', missing, {})).toBe('noDistance')
})

it('shares precise Apple Health duration and recorded energy without exposing provider metadata', () => {
  const row = { d: '2026-12-01', sport: 'run', seconds: 1968, meters: 4010, kcal: 206, avgHr: 150,
    id: 'private-reference', sourceName: 'Private watch name' }
  const model = buildShareModel(activityShareData(row, state, 'health'))
  expect(metric(model, 'duration')).toBe('32:48')
  expect(metric(model, 'distance')).toBe('4.01 km')
  expect(metric(model, 'energy')).toBe('206 kcal')
  expect(model.rows).toEqual([])
  expect(JSON.stringify(model)).not.toMatch(/private-reference|Private watch name/)
})

it('uses the matched watch energy and pulse on a logged strength workout', () => {
  const model = buildShareModel(activityShareData(strength(2000, 100), state, 'workout',
    { kcal: 272, avgHr: 141, maxHr: 160 }))
  expect(metric(model, 'energy')).toBe('272 kcal')
  expect(metric(model, 'hr')).toBe('141 bpm')
  expect(metric(model, 'sets')).toBe('1')
  expect(shareAvailability('12', model, {})).toBeNull()
})

it('only offers date, distance tallies, charts and clock when their recorded data exists', () => {
  const model = buildShareModel(activityShareData({ d: '2026-12-28', at: Date.parse('2026-12-28T10:00:00Z'), sport: 'run', min: 40.26, km: 7.1, laps: [340,342,339] }, state, 'sport'))
  for (const id of ['18','19','20','21','22']) expect(shareAvailability(id, model, {})).toBeNull()
  expect(model.distanceMagnitude).toBeCloseTo(7.1)
  expect(model.weekday).toBe('Monday')
  const missing = buildShareModel(activityShareData({ sport: 'other', min: 10 }, state, 'sport'))
  expect(shareAvailability('18', missing, {})).toBe('noDate')
  expect(shareAvailability('20', missing, {})).toBe('noDistance')
  expect(shareAvailability('21', missing, {})).toBe('noSeries')
  expect(shareAvailability('22', missing, {})).toBe('noTime')
})

it('gates stopwatch and hero families by recorded metrics, including all alternate designs', () => {
  const missing = buildShareModel(activityShareData({sport:'other'}, state, 'sport'))
  for (const design of ['original','frame','mono']) expect(shareAvailability('23', missing, {design})).toBe('noDuration')
  for (const design of ['original','frame','seal']) expect(shareAvailability('24', missing, {design})).toBe('noMetrics')
  const recorded = buildShareModel(activityShareData({sport:'run',min:25}, state, 'sport'))
  expect(shareAvailability('23', recorded, {design:'mono'})).toBeNull()
  expect(shareAvailability('24', recorded, {design:'seal'})).toBeNull()
})

it('uses verified running distance only when not manually measured, and preserves reported duration and pace', () => {
  const run = {start:1000,end:3601000,reportedDurationMin:52,entries:[{ id:'treadmill', n:'Treadmill run', target:{mode:'cardio'}, sets:[{done:true,min:40}] }]}
  const receipt = {meters:7000,seconds:2400,kcal:500,avgHr:150}
  const stats = activityShareData(run,state,'workout',receipt).stats
  expect(stats.find(s=>s.id==='distance')?.value).toBe(7)
  expect(stats.find(s=>s.id==='duration')?.value).toBe(52*60)
  expect(stats.find(s=>s.id==='pace')?.value).toBe(2400)
  run.entries[0].sets[0].km=8
  const manual = activityShareData(run,state,'workout',receipt).stats
  expect(manual.find(s=>s.id==='distance')?.value).toBe(8)
  expect(manual.find(s=>s.id==='pace')?.value).toBe(2400)
})

it('includes the approved Codex sticker IDs only when their real required metrics exist', () => {
  const complete = buildShareModel(activityShareData({d:'2026-12-29',at:Date.parse('2026-12-29T16:40:00Z'),sport:'run',min:38.5,km:7.2},state,'sport'))
  const ids = ['V10','V14','V17','V21','V25','V26','V27']
  expect(SHARE_FAMILIES.filter(f=>ids.includes(f.id)).map(f=>f.id)).toEqual(ids)
  expect(ids.every(id=>shareAvailability(id,complete,{})===null)).toBe(true)
  const minimal = buildShareModel(activityShareData({sport:'other',min:12},state,'sport'))
  expect(['V10','V14','V17','V21','V27'].every(id=>shareAvailability(id,minimal,{})!==null)).toBe(true)
  expect(shareAvailability('V25',minimal,{})).toBeNull()
  expect(shareAvailability('V26',minimal,{})).toBeNull()
  expect(SHARE_FAMILIES.some(f=>['V28','V31'].includes(f.id))).toBe(false)
})
it('preserves actual start timestamp separately from finish time in approved templates',()=>{
  const start=Date.parse('2026-12-29T16:40:00Z'),workout={...strength(start,100),reportedDurationMin:40}
  const model=buildShareModel(activityShareData(workout,state))
  expect(model.startAt).toBe(start)
  expect(model.startTime).not.toEqual(model.time)
})

it('gates high-detail approved duration artwork on actual elapsed time, not sample text',()=>{
  const model=buildShareModel(activityShareData({sport:'other',min:38},state,'sport'))
  const noDuration=buildShareModel(activityShareData({sport:'other'},state,'sport'))
  for(const id of ['V04-R','V03B-R','V15']){
    expect(SHARE_FAMILIES.find(f=>f.id===id)?.required).toEqual(['duration'])
    expect(shareAvailability(id,model,{})).toBeNull()
    expect(shareAvailability(id,noDuration,{})).toBe('noDuration')
  }
  expect(SHARE_FAMILIES.find(f=>f.id==='V23')).toBeUndefined() // no actual sampled HR/zone contract
})

it('never synthesizes laps from route coordinates, interval sets or summary totals',()=>{
  const cardio={...strength(2000,100),entries:[{id:'treadmill',target:{mode:'cardio'},sets:[{done:true,min:5,km:1},{done:true,min:6,km:1}]}]}
  const model=buildShareModel(activityShareData(cardio,state,'workout',{meters:2000,seconds:660,route:[{lat:1,lon:1}]}))
  expect(model.rows.filter(row=>row.type==='lap')).toEqual([])
  expect(model.series.filter(series=>series.id==='laps')).toEqual([])
  expect(shareAvailability('13',model,{})).toBe('noLaps')
  expect(shareAvailability('21',model,{})).toBe('noSeries')
  const imported=buildShareModel(activityShareData({sport:'run',seconds:600,meters:2000,route:[{lat:1,lon:1}]},state,'health'))
  expect(imported.rows).toEqual([])
  expect(imported.series).toEqual([])
  expect(shareAvailability('08',imported,{})).toBeNull()
})

it('uses only explicit, complete numeric recorded lap times on sport and saved session sources',()=>{
  const laps=[295.8,331.2,311]
  const workout={...strength(2000,100),laps}
  for(const [session,source] of [[workout,'workout'],[{sport:'run',min:16,km:3,laps},'sport'],[{sport:'run',seconds:960,meters:3000,laps},'health']]){
    const data=activityShareData(session,state,source)
    const model=buildShareModel(data)
    expect(model.rows.filter(row=>row.type==='lap').map(row=>[row.label,row.seconds])).toEqual([['1',295.8],['2',331.2],['3',311]])
    expect(model.series.find(series=>series.id==='laps').values).toEqual(laps)
    expect(shareAvailability('13',model,{})).toBeNull()
    expect(shareAvailability('21',model,{})).toBeNull()
  }
  for(const bad of [[60,true,80],[60,-5,80],[60,'80'],[60,[80]],[60,Infinity],[60,86401],[0.1],Array(2)]){
    const model=buildShareModel(activityShareData({sport:'run',min:20,laps:bad},state,'sport'))
    expect(model.rows).toEqual([])
    expect(model.series).toEqual([])
  }
  expect(workout.laps).toEqual(laps)
  const single=buildShareModel(activityShareData({sport:'run',min:5,laps:[300]},state,'sport'))
  expect(shareAvailability('13',single,{})).toBeNull()
  expect(shareAvailability('21',single,{})).toBe('noSeries')
})

it('keeps real strength set charts and recorded laps distinct in hybrid performance',async()=>{
  const {performanceRows}=await import('./model.js')
  const workout={...strength(2000,100),laps:[300,305]}
  workout.entries[0].sets.push({done:true,w:110,r:5})
  const model=buildShareModel(activityShareData(workout,state))
  expect(model.series.map(s=>s.id)).toEqual(['loads','laps'])
  expect(performanceRows(model).every(row=>row.type==='reps')).toBe(true)
  expect(shareAvailability('13',model,{})).toBeNull()
  const noLaps=buildShareModel(activityShareData({...workout,laps:undefined},state))
  expect(noLaps.series.map(s=>s.id)).toEqual(['loads'])
  expect(shareAvailability('21',noLaps,{})).toBeNull()
})
