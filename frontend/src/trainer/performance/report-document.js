import { fmtDate, fmtDateRange, fmtNum } from '../../lib/format.js'
import { exerciseNameFor, t } from '../../lib/i18n-core.js'
import { exOr } from '../../lib/exercises.js'
import { esc, paperDate, printShell } from '../../lib/print-doc.js'
import { barChartSVG } from '../../lib/report-print.js'

export const reportTypes = { executive: 'Executive Report', performance: 'Performance Report' }
export const reportSections = {
  summary: 'Period summary', adherence: 'Adherence and dose', load: 'Training load',
  trends: 'Week by week', exercises: 'Exercise progression', notes: 'Coach observations',
}
export const defaultSections = {
  executive: ['summary', 'adherence', 'load', 'notes'],
  performance: Object.keys(reportSections),
}

const metrics = {
  sessions: 'Sessions recorded', activeDays: 'Active days', frequencyPerWeek: 'Sessions per week',
  durationSeconds: 'Total duration', typicalDurationSeconds: 'Typical duration',
  workSets: 'Completed work sets', reps: 'Recorded repetitions', strengthVolume: 'Strength volume',
}
const doseLabels = {
  sets: ['Work sets', ''], reps: ['Recorded repetitions', ''], volume: ['Strength volume', 'kg·rep'],
  duration: ['Work duration', 's'], distance: ['Distance', 'm'],
}
const outcomes = {
  planned: 'Planned sessions', completed: 'Session completed', partial: 'Partial', missed: 'Session not performed',
  pending: 'Session pending', 'in-progress': 'In progress', excused: 'Session excused',
  rescheduled: 'Session rescheduled', unknown: 'Link unverified', additional: 'Additional sessions',
}
const coverageLabels = {
  empty: 'No recorded workouts in this range.',
  unavailable: 'Workout history has not synced yet.',
  partial: 'Partial coverage. Some records or fields could not be used.',
  'not-shared': 'Adherence requires a shared plan from this coach.',
  untracked: 'This period has no tracked prescriptions yet.',
}
const modalities = { strength: 'Strength', cardio: 'Cardio', mixed: 'Mixed session', unknown: 'Unknown modality' }
const sides = { L: 'Left side', R: 'Right side', single: 'Unilateral', bilateral: 'Bilateral' }
const conventions = { total: 'Total external load', 'per-limb': 'Load per limb', unknown: 'Load as entered' }

const n = value => value == null ? '—' : fmtNum(Math.round(value * 100) / 100)
const unit = (value, suffix) => value == null ? n(null) : [n(value), suffix].filter(Boolean).join(' ')
const percent = value => value == null ? n(null) : n(value) + '\u00a0%'
const au = value => value == null ? n(null) : t('{0} AU', n(value))
const measure = (key, value) => value == null ? n(null)
  : ['durationSeconds', 'typicalDurationSeconds'].includes(key) ? t('{0} min', n(value / 60))
  : key === 'strengthVolume' ? unit(value, 'kg·rep') : n(value)
const dateSpan = range => fmtDateRange(range.from, range.to)
const p = value => '<p>' + esc(value) + '</p>'
const table = (head, rows) => '<table><thead><tr>' +
  head.map(value => '<th scope="col">' + esc(value) + '</th>').join('') +
  '</tr></thead><tbody>' + rows.map(row => '<tr>' +
    row.map((value, index) => index === 0 ? '<th scope="row">' + esc(value) + '</th>' : '<td>' + esc(value) + '</td>').join('') +
  '</tr>').join('') + '</tbody></table>'
const section = (key, body) => '<section><h2>' + esc(t(reportSections[key])) + '</h2>' + body + '</section>'

function summary(model, compare) {
  const comparison = model.comparison
  const hasComparison = compare && comparison?.status === 'available'
  const rows = Object.entries(metrics).map(([key, label]) => {
    const observation = model.summary[key]
    const change = hasComparison ? comparison.metrics[key] : null
    const coverage = !['sessions', 'activeDays', 'frequencyPerWeek'].includes(key) && observation?.eligible > 0
      ? t('{0} of {1} observations', n(observation.observed), n(observation.eligible)) : '—'
    const reference = change ? [
      t('Previous: {0}', measure(key, change.previous)),
      t('Change: {0}', measure(key, change.delta)),
      change.percent == null ? null : percent(change.percent),
    ].filter(Boolean).join(' · ') : '—'
    return [t(label), measure(key, observation?.value), coverage, ...(hasComparison ? [reference] : [])]
  })
  return (model.coverage.status === 'available' ? '' : p(t(coverageLabels[model.coverage.status]))) + table(
    [t('Metric'), t('Value'), t('Coverage'), ...(hasComparison ? [t('Previous period')] : [])], rows) +
    (compare ? p(hasComparison ? t('Compared with {0}', dateSpan(comparison.range))
      : t('The previous period cannot be compared with this data.')) : '')
}

function adherence(model) {
  if (!model?.summary) return p(t('Adherence requires a shared plan from this coach.'))
  const { coverage, summary: counts, dose } = model
  const rows = Object.entries(outcomes).map(([key, label]) => [t(label), n(counts[key])])
  const doses = Object.entries(doseLabels).flatMap(([key, [label, suffix]]) => {
    const value = dose?.[key]
    return value ? [[t(label), unit(value.planned, suffix), unit(value.executed, suffix), n(value.samples), percent(value.percent)]] : []
  })
  const ratio = counts.adherence
  return (coverage.status !== 'available' ? p(t(coverage.status === 'empty'
    ? 'No tracked sessions in this period.' : coverageLabels[coverage.status])) : '') +
    p(t('Verified adherence: {0}. Completed: {1} of {2} eligible.', percent(ratio.percent), n(ratio.completed), n(ratio.eligible))) +
    p(t('{0} of {1} eligible outcomes verified; {2} workouts without a verified link.',
      n(coverage.verifiedOutcomes), n(coverage.eligibleOutcomes), n(coverage.unlinkedWorkouts))) +
    table([t('Status'), t('Sessions')], rows) +
    (doses.length ? '<h3>' + esc(t('Prescribed and executed dose')) + '</h3>' +
      table([t('Metric'), t('Prescribed'), t('Executed'), t('Comparable rows'), '%'], doses)
      : p(t('No comparable prescribed and executed dose.')))
}

function charts(rows, specs) {
  return specs.map(([label, read, format]) => {
    const values = rows.map(read)
    if (!values.some(value => value != null)) return ''
    const bars = rows.map((row, index) => ({
      label: fmtDate(row.from), value: values[index],
      title: dateSpan(row) + ' · ' + format(values[index]),
    }))
    return '<figure class="keep"><figcaption>' + esc(label) + '</figcaption>' +
      barChartSVG(bars, { unit: label, h: 110 }) + '</figure>'
  }).join('')
}

function trainingLoad(model, compare, detailed) {
  if (!model) return p(t('No recorded value'))
  const rows = [
    [t(model.status === 'subtotal' || model.unmeasuredActivities ? 'Observed load subtotal' : 'Accumulated internal load'), au(model.load),
      t('{0} of {1} sessions with measurable load', n(model.observed), n(model.recorded))],
    [t('Average Session RPE (arithmetic mean)'), unit(model.averageRpe, '/ 10'),
      t('{0} of {1} sessions rated', n(model.evaluated), n(model.recorded))],
  ]
  const comparison = model.comparison
  const reference = !compare ? '' : p(comparison?.status === 'available'
    ? [t('Compared with {0}', dateSpan(comparison.range)), t('Previous: {0}', au(comparison.previous)),
      t('Change: {0}', au(comparison.delta)), comparison.percent == null ? '' : percent(comparison.percent)].filter(Boolean).join(' · ')
    : t('Training load needs two closed periods with full coverage for comparison.'))
  const weekly = (model.weekly || []).filter(row => row.recorded > 0)
  const modes = model.modalities || []
  return table([t('Metric'), t('Value'), t('Coverage')], rows) + reference +
    p(t('Internal load uses recorded minutes × athlete-reported Session RPE.')) +
    (modes.some(row => row.id !== 'unknown' && row.observed > 0)
      ? '<h3>' + esc(t('Load by modality')) + '</h3>' + table([t('Modality'), t('Training load'), t('Coverage')],
        modes.filter(row => row.observed > 0).map(row => [t(modalities[row.id] || modalities.unknown), au(row.load),
          t('{0} of {1} sessions with measurable load', n(row.observed), n(row.recorded))])) : '') +
    (detailed ? charts(model.weekly || [], [[t('Internal load over time') + ' (' + t('{0} AU', '').trim() + ')', row => row.load, au]]) +
      (weekly.length ? table([t('Week'), t('Training load'), t('Coverage')], weekly.map(row => [
        dateSpan(row), au(row.load), t('{0} of {1} sessions with measurable load', n(row.observed), n(row.recorded)),
      ])) : '') : '')
}

function trends(model, detailed) {
  const keys = ['sessions', 'durationSeconds', 'strengthVolume']
  const read = (row, key) => row[key]?.value ?? (typeof row[key] === 'number' ? row[key] : null)
  if (!model.coverage.sessions || !model.timeline?.length) return p(t(coverageLabels[model.coverage.status] || 'No recorded value'))
  return (detailed ? charts(model.timeline, keys.map(key => [
    t(metrics[key]) + (key === 'durationSeconds' ? ' (min)' : key === 'strengthVolume' ? ' (kg·rep)' : ''),
    row => key === 'durationSeconds' && read(row, key) != null ? read(row, key) / 60 : read(row, key),
    value => key === 'durationSeconds' ? unit(value, 'min') : measure(key, value),
  ])) : '') + table([t('Week'), ...keys.map(key => t(metrics[key]))],
    model.timeline.map(row => [[dateSpan(row), row.open ? t('Open week') : !row.complete ? t('Partial week') : ''].filter(Boolean).join(' · '),
      ...keys.map(key => measure(key, read(row, key)))]))
}

function exercises(model, detailed) {
  if (!model.exercises?.length) return p(t('No comparable load records in this period.'))
  const labels = model.exercises.map(group => {
    const catalogue = exOr(group.exerciseId)
    return [catalogue.missing ? group.name : exerciseNameFor(catalogue), group.brand || (group.equipment && t(group.equipment)),
      t(sides[group.side]), t(conventions[group.loadConvention])].filter(Boolean).join(' · ')
  })
  const labelCounts = new Map()
  for (const label of labels) labelCounts.set(label, (labelCounts.get(label) || 0) + 1)
  const seen = new Map()
  const rows = model.exercises.flatMap((group, index) => {
    const label = labels[index]
    const order = (seen.get(label) || 0) + 1
    seen.set(label, order)
    const variant = labelCounts.get(label) > 1 ? label + ' · ' + t('Variant {0}', order) : label
    const points = detailed ? group.points : group.points.slice(-1)
    return points.map(point => [variant, paperDate(point.date), unit(point.loadKg, 'kg'),
      point.estimate ? [unit(point.estimate.kg, 'kg'), t(point.estimate.kind === 'estimated' ? 'Estimated 1RM' : 'Recorded single'),
        unit(point.estimate.fromKg, 'kg') + ' × ' + n(point.estimate.reps),
        point.estimate.rir == null ? t('RIR not recorded') : 'RIR ' + n(point.estimate.rir)].join(' · ') : '—'])
  })
  return (!detailed ? p(t('Latest observation per exercise variant.')) : '') +
    table([t('Exercise and variant'), t('Date'), t('Recorded load'), t('Estimated 1RM / recorded single')], rows)
}

export function reportFilename({ type, athlete, range }) {
  return ['VANT', t(reportTypes[type]), athlete, range.from, range.to].join(' - ')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')
}

export function coachReportHTML(model, { athlete, type, sections, compare, notes }) {
  const detailed = type === 'performance'
  const versions = ['Analytics Core v' + model.version]
  if (sections.includes('adherence') && model.adherence?.summary) versions.push(t('Adherence and dose') + ' v' + model.adherence.version)
  if (sections.includes('load') && model.trainingLoad) versions.push(t('Training load') + ' v' + model.trainingLoad.version)
  const blocks = {
    summary: () => summary(model, compare),
    adherence: () => adherence(model.adherence),
    load: () => trainingLoad(model.trainingLoad, compare, detailed),
    trends: () => trends(model, detailed),
    exercises: () => exercises(model, detailed),
    notes: () => '<p class="report-notes">' + esc(notes.trim()) + '</p>',
  }
  const body = Object.keys(reportSections).filter(key => sections.includes(key) && (key !== 'notes' || notes.trim()))
    .map(key => section(key, blocks[key]())).join('')
  return printShell({
    title: t(reportTypes[type]), documentName: reportFilename({ type, athlete, range: model.range }),
    brand: 'VANT', kicker: t('Performance report'), owner: athlete, date: model.today,
    facts: [paperDate(model.range.from) + ' – ' + paperDate(model.range.to), model.timeZone],
    body: '<aside>' + esc(versions.join(' · ')) + '<br>' +
      esc(t('Source: synchronized workouts. Dates follow the stored training day.')) +
      (model.range.open ? '<br>' + esc(t('Open period')) : '') + '</aside>' + body, css: REPORT_CSS,
  })
}

const REPORT_CSS = `
  @page { size: A4; @bottom-left { content: "VANT"; color: #00685d; } }
  :root { --lime-ink: #00685d; --rule: #d5e4e0; }
  .mast { border-bottom-color: #00685d; }
  .brand { color: #00685d; font-weight: 800; letter-spacing: .13em; }
  .mast-meta, th, td, p { overflow-wrap: anywhere; }
  aside { font-size: 8pt; color: #465751; margin-block: 10pt; }
  section { margin-block: 12pt; }
  h2, h3, thead { break-after: avoid; }
  h2 { color: #00685d; font-size: 13pt; border-bottom: 1px solid var(--rule); padding-bottom: 3pt; margin: 0 0 5pt; }
  h3, figcaption { font-weight: 700; font-size: 9pt; margin: 8pt 0 4pt; }
  p { margin: 4pt 0; orphans: 2; widows: 2; }
  table { font-size: 8.5pt; }
  th, td { text-align: start; vertical-align: top; padding: 3pt 5pt; }
  th[scope="row"] { font-weight: 600; color: #273c37; text-transform: none; letter-spacing: normal; }
  thead { background: #edf6f4; }
  thead th { color: #36524a; letter-spacing: normal; }
  tr { break-inside: avoid; }
  figure { margin: 8pt 0; }
  svg { display: block; }
  svg .ax { font: 12px system-ui, sans-serif; fill: #354541; }
  svg .g { stroke: #cbdcd7; }
  svg .bar { fill: #297c71; }
  svg .bar.hot { fill: #006156; }
  .report-notes { white-space: pre-wrap; }
  @media screen {
    body { padding: 12px 8px; }
    .doc { width: 100%; padding: clamp(12px, 4vw, 40px); }
  }
  @media screen and (max-width: 480px) {
    th, td { padding-inline: 2pt; }
  }
`
