import { SPORT_ICON, SPORT_LABEL } from '../activities.js'
import { recordedLaps } from '../lap-times.js'
import { distanceKmOf, distLabel, fmtPace, toDist } from '../distance.js'
import { entryDbLoad } from '../dumbbells.js'
import { cardioSport, SPORT } from '../fit-export.js'
import { beatsWeight, EXIDX, isAssisted } from '../exercises.js'
import {
  bestWeightFor, bestWeightForEntry, completedRepsOf, countsWarmups, doneUnits, EFFORT, fmtSec,
  sessionVolume, workoutAt, workoutDay, workoutDuration,
} from '../history.js'
import { dateLocale, exerciseNameFor, t } from '../i18n-core.js'
import { workoutHr } from '../share-card.js'
import { KMH_PER_MPH, speedUnitOf } from '../speed.js'
import { convertExact } from '../units.js'
import { isSideSet, isWarmupRow, modeForSet } from '../workout-model.js'
import { sharingText } from './strings.js'

export const SHARE_FAMILIES = [
  { id: '01', name: 'message', slots: 3, ink: true },
  { id: '17', name: 'instagramDm', slots: 3, ink: true },
  { id: '02', name: 'notification', slots: 3, ink: true },
  { id: '03', name: 'like', slots: 3, ink: true },
  { id: '04', name: 'live', slots: 4, ink: true },
  { id: '05', name: 'sport', slots: 4, ink: true },
  { id: '06', name: 'editorial', slots: 4, ink: true, photo: 'optional' },
  { id: '07', name: 'receipt', slots: 6, details: true },
  { id: '08', name: 'performance', slots: 6, details: true, ink: true },
  { id: '09', name: 'personalBest', slots: 0, record: true },
  { id: '10', name: 'polaroid', slots: 3, photo: 'required' },
  { id: '11', name: 'highlight', slots: 2, ink: true, metricOrder: ['duration', 'energy'] },
  { id: '12', name: 'badge', slots: 1, ink: true, metricOrder: ['energy'], fixedMetrics: true, required: ['energy'], missing: 'noCalories' },
  { id: '13', name: 'lapList', slots: 0, ink: true, laps: true },
  { id: '14', name: 'distancePace', slots: 2, ink: true, metricOrder: ['distance', 'pace'], required: ['distance', 'pace'], missing: 'noPace' },
  { id: '15', name: 'compactSport', slots: 4, ink: true, metricOrder: ['distance', 'pace', 'duration', 'elevation', 'energy', 'hr'], required: ['distance'], missing: 'noDistance' },
  { id: '16', name: 'signature', slots: 1, ink: true },
  { id: '18', name: 'trainingDay', slots: 2, ink: true, date: true },
  { id: '19', name: 'stack', slots: 4, ink: true, metricOrder: [] },
  { id: '20', name: 'tally', slots: 1, ink: true, metricOrder: ['distance'], fixedMetrics: true, required: ['distance'], missing: 'noDistance' },
  { id: '21', name: 'profileChart', slots: 1, ink: true, series: true },
  { id: '22', name: 'startClock', slots: 1, ink: true, time: true },
  { id: '23', name: 'elapsedClock', slots: 1, ink: true, metricOrder: ['duration'], fixedMetrics: true, required: ['duration'], missing: 'noDuration' },
  { id: '24', name: 'metricPortrait', slots: 1, ink: true, metricOrder: [] },
  { id:'V10', name:'codexInProgress', slots:1, fixedMetrics:true, metricOrder:['distance'], required:['distance'], missing:'noDistance', start:true, fixedTypeface:true },
  { id:'V14', name:'codexPeriod', slots:0, date:true, ink:true, fixedTypeface:true },
  { id:'V17', name:'codexRouteSign', slots:3, fixedMetrics:true, metricOrder:['duration','distance','pace'], required:['distance','pace','duration'], missing:'noPace', fixedTypeface:true },
  { id:'V21', name:'codexLcd', slots:2, fixedMetrics:true, metricOrder:['duration','distance'], date:true, required:['duration','distance'], missing:'noDistance', fixedTypeface:true },
  { id:'V25', name:'codexTide', slots:1, fixedMetrics:true, metricOrder:['duration'], required:['duration'], missing:'noDuration', ink:true, fixedTypeface:true },
  { id:'V26', name:'codexSessionTape', slots:1, fixedMetrics:true, metricOrder:['duration'], required:['duration'], missing:'noDuration', fixedTypeface:true },
  { id:'V27', name:'codexCaption', slots:3, fixedMetrics:true, metricOrder:['distance','pace','duration'], date:true, start:true, required:['distance','pace','duration'], missing:'noPace', ink:true, fixedTypeface:true },
  { id:'V04-R', name:'codexPhosphor', slots:1, fixedMetrics:true, metricOrder:['duration'], required:['duration'], missing:'noDuration', ink:true, fixedTypeface:true },
  { id:'V03B-R', name:'codexMercury', slots:1, fixedMetrics:true, metricOrder:['duration'], required:['duration'], missing:'noDuration', fixedTypeface:true },
  { id:'V15', name:'codexOrbit', slots:1, fixedMetrics:true, metricOrder:['duration'], required:['duration'], missing:'noDuration', ink:true, fixedTypeface:true },
]

// Preserve the original social artwork; replace only the redundant compact summary in the gallery.
export const STUDIO_FAMILIES = SHARE_FAMILIES.filter(family => family.id !== '15')

const positive = v => Number.isFinite(Number(v)) && Number(v) > 0
const nonnegative = v => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0
const heartRate = v => positive(v) && Number(v) >= 20 && Number(v) <= 250
const sides = row => (isSideSet(row) ? [row.sides.L, row.sides.R] : [row]).filter(side => side?.done === true)
const nameOf = entry => (EXIDX[entry.id] ? exerciseNameFor(EXIDX[entry.id]) : entry.n || t('Exercise'))

function verifiedRecords(w, state, entries) {
  const candidates = new Set(Array.isArray(w.prs) ? w.prs : [])
  if (!candidates.size) return []
  const cutoff = workoutAt(w)
  const workouts = (state.workouts || []).filter(prior => prior !== w && (w.id == null || w.id !== prior.id) && workoutAt(prior) < cutoff)
  const records = new Map()
  for (const entry of entries) {
    if (!candidates.has(entry.id)) continue
    const sets = entry.sets.filter(row => modeForSet(row, entry.target) === 'reps')
    if (!sets.length) continue
    const value = bestWeightForEntry({ ...entry, topW: null, sets })
    const previous = bestWeightFor({ ...state, workouts }, entry.id, entryDbLoad(entry))
    if (previous > 0 && beatsWeight(entry.id, value, previous)
      && (!records.has(entry.id) || beatsWeight(entry.id, value, records.get(entry.id).value))) {
      records.set(entry.id, { name: nameOf(entry), value, previous, assisted: isAssisted(entry.id) })
    }
  }
  return [...records.values()]
}

// Only the explicitly stored session's laps count as lap times. Summary, GPS,
// intervals and a watch's unverified embedded data never imply laps.
function addRecordedLaps(base, session) {
  const laps = recordedLaps(session.laps)
  if (!laps.length) return
  base.rows.push(...laps.map((value,index)=>({type:'lap',index:index+1,value})))
  base.charts.push({id:'laps',values:laps})
}

/** Reads a saved workout or a standalone History activity. Never writes to the profile. */
export function activityShareData(session, state = {}, source = 'workout', watch) {
  const base = {
    weightUnit: state.unit === 'lb' ? 'lb' : 'kg',
    distanceUnit: speedUnitOf(state) === 'mph' ? 'mi' : 'km',
    day: workoutDay(session),
    at: null,
    startAt: null,
    stats: [],
    rows: [],
    charts: [],
    records: [],
  }
  const add = (id, value, label) => {
    if (Number.isFinite(value)) base.stats.push({ id, value, label })
  }
  if (source !== 'workout') {
    const fromWatch = source === 'health'
    const duration = fromWatch ? session.seconds : Number(session.min) * 60
    const km = fromWatch ? Number(session.meters) / 1000 : Number(session.km)
    const at = fromWatch ? session.start : session.at
    const sport = session.sport
    base.type = sport === 'run' ? 'running' : ['strength', 'hybrid'].includes(sport) ? sport : 'other'
    base.title = sport === 'hybrid' ? sharingText('hybrid') : t(SPORT_LABEL[sport] || ({ strength: 'Strength', walk: 'Walk' })[sport] || SPORT_LABEL.other)
    base.icon = SPORT_ICON[sport] || (sport === 'strength' ? 'dumbbell' : 'flag')
    base.at = positive(at) ? Number(at) : null
    base.startAt = base.at
    if (positive(km)) add('distance', km)
    if (positive(duration)) add('duration', Number(duration))
    if (['run', 'walk', 'hike'].includes(sport) && positive(km) && positive(duration)) add('pace', Number(duration), sharingText('elapsedPace'))
    if (sport === 'ride' && positive(km) && positive(duration)) add('speed', km * 3600 / Number(duration))
    if (nonnegative(session.kcal)) add('energy', Number(session.kcal))
    if (heartRate(session.avgHr)) add('hr', Number(session.avgHr))
    if (heartRate(session.maxHr)) add('maxHr', Number(session.maxHr))
    if (heartRate(session.minHr)) add('minHr', Number(session.minHr))
    addRecordedLaps(base, session)
    return base
  }

  const completed = (session.entries || []).flatMap(entry => {
    const sets = (entry.sets || []).filter(row => doneUnits(row) > 0)
    return sets.length ? [{ ...entry, sets }] : []
  })
  const entries = completed.flatMap(entry => {
    const sets = entry.sets.filter(row => countsWarmups(state) || !isWarmupRow(row))
    return sets.length ? [{ ...entry, sets }] : []
  })
  let hasReps = false
  let hasCardio = false
  let hasOtherWork = false
  let completeCardio = true
  const sports = new Set()
  let reps = 0
  let effortTotal = 0
  let effortCount = 0
  let sets = 0
  const distances = new Map()
  const loads = new Map()
  for (const entry of entries) {
    const name = nameOf(entry)
    for (const row of entry.sets) {
      const mode = modeForSet(row, entry.target)
      hasReps ||= mode === 'reps'
      if (mode === 'cardio') {
        hasCardio = true
        sports.add(cardioSport(EXIDX[entry.id] || entry)[0])
      } else if (mode !== 'reps') {
        hasOtherWork = true
      }
      sets += doneUnits(row)
      if (mode === 'reps') reps += completedRepsOf(row)
      for (const side of sides(row)) {
        if (mode === 'cardio') {
          const km = distanceKmOf(side)
          const seconds = Number(side.min) * 60
          const totals = distances.get(entry.id) || { km: 0, seconds: 0, name }
          if (positive(km)) totals.km += km
          if (positive(seconds)) totals.seconds += seconds
          if (!positive(km) || !positive(seconds)) completeCardio = false
          distances.set(entry.id, totals)
        }
        const rpe = Number(side.rpe)
        const effort = !isWarmupRow(row) && rpe >= EFFORT.rpe.min && rpe <= EFFORT.rpe.max ? rpe : null
        if (effort != null) {
          effortTotal += effort
          effortCount++
        }
        const weight = positive(side.w) ? Number(side.w) : null
        const value = mode === 'reps'
          ? { reps: positive(side.r) ? Number(side.r) : null, weight, effort }
          : { seconds: positive(side.sec) ? Number(side.sec) : positive(side.min) ? Number(side.min) * 60 : null,
              km: mode === 'cardio' ? distanceKmOf(side) : positive(side.m) ? Number(side.m) / 1000 : null,
              weight, effort }
        if (!Object.values(value).some(positive)) continue
        const last = base.rows.at(-1)
        if (last?.name === name && last.type === mode && JSON.stringify(last.value) === JSON.stringify(value)) {
          last.count++
        } else {
          base.rows.push({ name, type: mode, value, count: 1 })
        }
        if (mode === 'reps' && value.weight != null) {
          if (!loads.has(entry.id)) loads.set(entry.id, { id: 'loads', name, values: [] })
          loads.get(entry.id).values.push(value.weight)
        }
      }
    }
  }
  const sport = sports.size === 1 && !hasReps && !hasOtherWork ? [...sports][0] : null
  const sportKey = { [SPORT.running]: 'run', [SPORT.cycling]: 'ride', [SPORT.rowing]: 'row' }[sport]
  base.type = sport === SPORT.running ? 'running'
    : hasReps && hasCardio ? 'hybrid' : !hasCardio && (hasReps || positive(session.vol)) ? 'strength' : 'other'
  const titles = { strength: t('Strength'), hybrid: sharingText('hybrid') }
  base.title = sportKey ? t(SPORT_LABEL[sportKey]) : titles[base.type] || t('Workout')
  base.icon = sportKey ? SPORT_ICON[sportKey] : titles[base.type] ? 'dumbbell' : 'flag'
  base.at = positive(session.end) ? Number(session.end) : positive(session.start) ? Number(session.start) : null
  base.startAt = positive(session.start) ? Number(session.start) : null
  const elapsed = workoutDuration(session)
  if (elapsed > 0) add('duration', elapsed / 1000)
  const volume = sessionVolume(session, state)
  if (volume > 0) add('volume', volume)
  if (sets > 0) add('sets', sets)
  if (entries.length) add('exercises', new Set(entries.map(entry => entry.id)).size)
  if (reps > 0) add('reps', reps)
  if (effortCount) add('rpe', effortTotal / effortCount)
  if (sportKey) {
    const totals = [...distances.values()].reduce((sum, row) => ({ km: sum.km + row.km, seconds: sum.seconds + row.seconds }), { km: 0, seconds: 0 })
    if (totals.km > 0) add('distance', totals.km)
    else if (positive(watch?.meters)) {
      const km = Number(watch.meters) / 1000
      add('distance', km)
      if (positive(watch.seconds)) {
        if (sportKey === 'run') add('pace', Number(watch.seconds), sharingText('elapsedPace'))
        if (sportKey === 'ride') add('speed', km * 3600 / Number(watch.seconds))
      }
    }
    if (completeCardio && totals.seconds > 0 && totals.km > 0) {
      if (sportKey === 'run') add('pace', totals.seconds)
      if (sportKey === 'ride') add('speed', totals.km * 3600 / totals.seconds)
    }
  } else {
    for (const [id, { km, name }] of distances) if (km > 0) add('distance:' + id, km, name)
  }
  const hr = workoutHr({ hr: session.hr, entries: completed })
  if (nonnegative(watch?.kcal)) add('energy', Number(watch.kcal))
  const avgHr = heartRate(watch?.avgHr) ? Number(watch.avgHr) : hr?.avg
  const maxHr = heartRate(watch?.maxHr) ? Number(watch.maxHr) : hr?.max
  if (heartRate(avgHr)) add('hr', avgHr)
  if (heartRate(maxHr)) add('maxHr', maxHr)
  base.charts = [...loads.values()].filter(chart => chart.values.length >= 2)
  addRecordedLaps(base, session)
  base.records = verifiedRecords(session, state, completed)
  return base
}

// Keep set/exercise tables separate from the lap table when both data types exist.
export function performanceRows(model) {
  const exerciseRows = model.rows.filter(row=>row.type!=='lap')
  return exerciseRows.length ? exerciseRows : model.rows
}

export function shareAvailability(id, model, options) {
  const family = SHARE_FAMILIES.find(f => f.id === id)
  if (family?.date && !model.weekday) return 'noDate'
  if (family?.start && !model.startTime) return 'noTime'
  if (family?.time && !model.time) return 'noTime'
  if (family?.series && !model.series.some(series => series.values.length > 1 && series.values.every(Number.isFinite))) return 'noSeries'
  if (family?.record && !model.record) return 'record'
  if (family?.photo === 'required' && !options.photo) return 'photo'
  if (family?.laps && !model.rows.some(row => row.type === 'lap')) return 'noLaps'
  if (family?.required?.some(id => !model.metrics.some(metric => metric.id === id))) {
    return family.missing
  }
  if (family?.metricOrder && !model.metrics.length) return 'noMetrics'
  return null
}

export function buildShareModel(data, options = {}) {
  const locale = dateLocale()
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const clockNumber = new Intl.NumberFormat(locale, { useGrouping: false })
  const padded = new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: 2 })
  const distanceUnit = options.distanceUnit || data.distanceUnit
  const weightUnit = options.weightUnit || data.weightUnit
  const weight = v => convertExact(v, data.weightUnit, weightUnit)
  const elapsed = seconds => {
    const s = Math.round(seconds)
    const minutes = Math.floor(s / 60)
    return minutes >= 60
      ? [clockNumber.format(Math.floor(minutes / 60)), padded.format(minutes % 60), padded.format(s % 60)].join(':')
      : [clockNumber.format(minutes), padded.format(s % 60)].join(':')
  }
  const compactTime = seconds => {
    const total = Math.round(seconds)
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor(total / 60) % 60
    const rest = total % 60
    return [hours && clockNumber.format(hours) + 'h', (hours || minutes) && clockNumber.format(minutes) + 'm',
      (rest || !total) && clockNumber.format(rest) + 's'].filter(Boolean).join(' ')
  }
  const date = data.day ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(data.day + 'T12:00:00')) : ''
  const weekday = data.day ? new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(new Date(data.day + 'T12:00:00')) : ''
  const time = data.at != null && Math.abs(data.at) <= 8.64e15
    ? new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(data.at)
    : ''
  const startTime = data.startAt != null && Math.abs(data.startAt) <= 8.64e15
    ? new Intl.DateTimeFormat(locale,{hour:'numeric',minute:'2-digit'}).format(data.startAt) : ''
  const labels = {
    distance: t('Distance'), duration: t('Duration'), pace: t('Pace'), speed: t('Speed'),
    energy: t('Calories'), hr: t('Heart rate'), maxHr: sharingText('maxHr'), minHr: sharingText('minHr'),
    volume: t('Volume'), sets: t('Sets'), exercises: t('Exercises'), reps: t('Reps'), rpe: sharingText('rpe'),
  }
  const formatDistance = v => number.format(toDist(v, distanceUnit)) + ' ' + distLabel(distanceUnit)
  const runDistance = data.stats.find(m => m.id === 'distance')?.value
  const values = {
    distance: formatDistance,
    duration: elapsed,
    pace: v => fmtPace({ km: runDistance, min: v / 60 }, distanceUnit),
    speed: v => `${number.format(distanceUnit === 'mi' ? v / KMH_PER_MPH : v)} ${distanceUnit === 'mi' ? 'mph' : 'km/h'}`,
    energy: v => number.format(v) + ' kcal',
    hr: v => t('{0} bpm', number.format(v)),
    minHr: v => t('{0} bpm', number.format(v)),
    maxHr: v => t('{0} bpm', number.format(v)),
    volume: v => `${number.format(weight(v))} ${weightUnit}`,
  }
  const metrics = data.stats.map(({ id, label, value }) => {
    const type = id.split(':')[0]
    const formatted = (values[type] || (v => number.format(v)))(value)
    const count = {
      sets: () => value === 1 ? t('{0} set', formatted) : t('{0} sets', formatted),
      exercises: () => value === 1 ? t('{0} exercise', formatted) : t('{0} exercises', formatted),
      reps: () => t('{0} reps', formatted),
    }
    const compact = type === 'duration' ? compactTime(value)
      : type === 'pace' && formatted ? formatted.split(' /')[0].replace(':', '′') + '″'
      : formatted
    const display = type === 'energy' ? number.format(value) + ' ' + sharingText(value === 1 ? 'calorie' : 'calories') : formatted
    return { id, label: label || labels[type], value: formatted, compact, display, inline: label && type === 'distance' ? label + ' ' + formatted : count[type]?.() || formatted }
  }).filter(m => m.value)
  const selected = options.metricIds
    ? options.metricIds.map(id => metrics.find(m => m.id === id)).filter(Boolean)
    : metrics
  const joined = (...parts) => parts.filter(Boolean).join(' · ')
  const rows = data.rows.map(row => {
    if (row.type === 'lap') {
      const total = Math.round(row.value)
      return { label: number.format(row.index), value: elapsed(row.value), type: row.type, seconds: row.value,
        compact: clockNumber.format(Math.floor(total / 60)) + '′' + padded.format(total % 60) + '″' }
    }
    const v = row.value
    const load = v.weight == null ? '' : values.volume(v.weight)
    const effort = v.effort != null ? 'RPE ' + number.format(v.effort) : ''
    const value = v.reps != null
      ? joined(row.count > 1 ? `${number.format(row.count)} × ${number.format(v.reps)}` : t('{0} reps', number.format(v.reps)), load, effort)
      : joined(v.seconds ? fmtSec(v.seconds) : '', v.km ? formatDistance(v.km) : '', load, effort)
    return { type: row.type, label: row.name, value: row.count > 1 && v.reps == null ? `${number.format(row.count)} × (${value})` : value }
  })
  const series = data.charts.map(chart => ({
    ...chart, unit: chart.id === 'laps' ? 's' : weightUnit,
    values: chart.id === 'laps' ? chart.values : chart.values.map(weight),
    format: n => number.format(n),
  }))
  const records = data.records.map(row => ({
    name: row.name, value: values.volume(row.value), previous: values.volume(row.previous),
    improvement: (row.assisted ? '−' : '+') + values.volume(Math.abs(row.value - row.previous)),
  }))
  return { type: data.type, icon: data.icon, title: data.title, date, weekday, time, startAt:data.startAt, startTime, day:data.day, distanceMagnitude: positive(runDistance) ? toDist(runDistance, distanceUnit) : null, distanceUnit, metrics, selected, rows, series,
    record: records[options.recordIndex] || records[0], records, locale, number: n => number.format(n) }
}

/** Family-specific defaults. Explicitly chosen roles always take precedence. */
export function stickerMetricIds(family, model) {
  const running = model.type === 'running'
  const strength = model.type === 'strength'
  const primary = running ? 'distance' : strength && ['03', '04', '08'].includes(family.id) ? 'volume' : 'duration'
  const distances = model.metrics.filter(metric => metric.id.startsWith('distance:')).map(metric => metric.id)
  const preferred = running
    ? ['duration', ...(['01', '02', '03', '04', '17'].includes(family.id) ? ['energy', 'hr', 'pace'] : ['pace', 'hr', 'energy'])]
    : ['duration', 'distance', 'volume', ...distances, 'sets', 'exercises', 'reps', 'hr', 'energy']
  const ordered = [...new Set([...(family.metricOrder || []), primary, ...preferred, ...model.metrics.map(m => m.id)])]
  return ordered.filter(id => model.metrics.some(m => m.id === id)).slice(0, family.slots)
}
