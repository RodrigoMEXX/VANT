import { favRoutinesFirst, isFavRoutine } from '../lib/routine-favs.js'
import Icon from './Icon.jsx'
import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { startFlow, menuSheet, dayOverrideSheet } from '../sheets.jsx'
import { t, tn, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { exCount, todayISO, DAYN, fmtDate, fmtDaysAgo, fmtNum } from '../lib/format.js'
import { modeOf, setLabel } from '../lib/history.js'
import { durationText } from '../lib/duration.js'
import { isCompletionOnly, isWarmupRow } from '../lib/workout-model.js'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { daySessions, daySessionsStatus } from '../lib/day-sessions.js'
import { exOr } from '../lib/exercises.js'
import { speedUnitOf } from '../lib/speed.js'
import { glyphOf } from '../lib/glyphs.js'
import { completionSetDetails, prescribedSetDetails } from '../lib/prescribed-set.js'
import { leftoversBefore } from '../lib/leftovers.js'
import { Button, Row } from './ui.jsx'
import MiniBodyMap from './MiniBodyMap.jsx'
import WorkoutEffortChart, { effortColors } from './WorkoutEffortChart.jsx'
import { CIRCUIT_FORMATS } from '../../../api/trainers/circuit-formats.js'
import { circuitFormatCopy } from '../lib/circuit-format-copy.js'
import TechniqueThumb from './TechniqueThumb.jsx'
import { workoutPreviewBlocks } from '../lib/workout-structure.js'
import { assignedSessionsOn, canStartSupervisedWorkout, completedAssignedWorkout, complementaryOf, isAssignedRoutine, supervisedOf } from '../lib/supervised.js'
import { editCompletedSession } from '../lib/session-edit.js'
import { closeThenNav } from '../lib/nav.js'
import { AssignedRequestStatus, assignedScheduleRequestSheet, useAssignedScheduleRequests } from './AssignedScheduleRequest.jsx'

const ui = () => useUI.getState()
const S = () => useStore.getState().S

// Settings → Workout → "Preview before starting" (#976): a planned session opens on what it
// holds, with Start at its foot, instead of starting on the tap. Off (the default) starts at once,
// the way it always did. Every start of a planned session goes through here.
export function startOrPreview(routineIds, { planned = false } = {}) {
  const ids = [].concat(routineIds || [])
  if (supervisedOf(useStore.getState())) {
    if (canStartSupervisedWorkout(S(), ids)) return plannedDayPreviewSheet(todayISO())
    return
  }
  // #985: the last session ended before its routine did. Asked once per such session, then the
  // answer is remembered (S.leftoverSeen) and Start goes back to one tap.
  const left = ids.length ? leftoversBefore(S(), todayISO(), ids) : null
  if (left) return askLeftovers(left, ids, planned)
  if (S().previewStart === true && ids.length) { previewSheet(ids, { planned }); return }
  if (planned) startFlow(ids, { planned: true })
  else startFlow(ids)
}

const answered = left => useStore.getState().update(s => { s.leftoverSeen = left.key })
const leftFrom = left => t('From {0}, {1}', deriveSessionName(left.routines.map(r => r.name)), fmtDaysAgo(left.d))
/** Starts the leftovers first, then `ids` (today's plan, or nothing). */
export function startWithLeftovers(left, ids = [], planned = false) {
  answered(left)
  startFlow(ids, { lead: left, ...(planned ? { planned: true } : {}) })
}
function askLeftovers(left, ids, planned) {
  const n = left.ex.length
  menuSheet({
    title: tn('You didn’t get to {0} exercise last time', 'You didn’t get to {0} exercises last time', n),
    subtitle: leftFrom(left),
    items: [
      { icon: 'play', label: tn('Start with the {0} exercise you didn’t get to', 'Start with the {0} exercises you didn’t get to', n), sub: t('Then today’s plan, as usual'), onClick: () => startWithLeftovers(left, ids, planned) },
      { icon: 'skipForward', label: t('Just today’s plan'), sub: t('Let them go. No one’s counting.'), onClick: () => { answered(left); startOrPreview(ids, { planned }) } },
    ],
  })
}

/* ---------- the start picker (#930) ---------- */
// Which workout to start, straight from the Start button (a long press, or every tap with
// Settings → Workout → Start button → "Lets you pick"), and from Home's "Choose a different
// workout": today's plan on top, every other routine below it (scheduled on another day or on
// none), and a freestyle session last. One tap starts it, or opens its preview.
function StartPicker({ close }) {
  const st = useStore(s => s.S)
  const today = todayISO()
  const sessions = daySessionsStatus(st, today).filter(x => x.routines.length)
  const planned = new Set(sessions.flatMap(x => x.ids))
  // Starred routines first (lib/routine-favs.js, #327), each half in Plan's order.
  const others = favRoutinesFirst((st.routines || []).filter(r => !planned.has(r.id)))
  const go = ids => { close(); startOrPreview(ids) }
  const nameOf = s => deriveSessionName(s.routines.map(r => r.name))
  const firstOpen = sessions.find(x => !x.done)
  const left = leftoversBefore(st, today, firstOpen ? firstOpen.ids : [])
  return <>
    <h3 style={{ marginBottom: 2 }}>{t('What are we training?')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {sessions.length ? t('Today is {0}. Or pick anything else.', sessions.map(nameOf).join(', ')) : t('Rest day, but no one’s stopping you.')}
    </div>
    {left && <div className="list menu-list" style={{ marginBottom: 14 }}>
      <Row icon="history" iconTint="var(--orange)" title={tn('Start with the {0} exercise you didn’t get to', 'Start with the {0} exercises you didn’t get to', left.ex.length)}
        subtitle={leftFrom(left) + (firstOpen ? ' · ' + t('then {0}', nameOf(firstOpen)) : '')} accessory="chevron"
        onClick={() => { close(); startWithLeftovers(left, firstOpen ? firstOpen.ids : []) }} />
    </div>}
    {sessions.length > 0 && <>
      <h4 className="sec">{t('Today')} · {t(DAYN[new Date(today + 'T12:00:00').getDay()])}</h4>
      <div className="list menu-list start-today" style={{ marginBottom: 14 }}>
        {sessions.map((s, i) => <Row key={s.ids.join('+')} icon={s.done ? 'checkCircle' : glyphOf(s.routines[0].emoji)}
          iconTint={s.done ? 'var(--green)' : 'var(--acc)'} title={nameOf(s)}
          subtitle={s.done ? t('Done today. Again?') : exCount(s.routines.reduce((n, r) => n + (r.ex || []).length, 0))}
          accessory="chevron" className={!s.done && i === sessions.findIndex(x => !x.done) ? 'start-first' : ''}
          onClick={() => go(s.ids)} />)}
      </div>
    </>}
    {others.length > 0 && <>
      <h4 className="sec">{sessions.length ? t('Other routines') : t('Your routines')}</h4>
      <div className="list menu-list" style={{ marginBottom: 14 }}>
        {others.map(r => <Row key={r.id} icon={glyphOf(r.emoji)} title={isFavRoutine(r) ? <><Icon name="starFill" className="fav-star" />{r.name}</> : r.name} subtitle={exCount((r.ex || []).length)}
          accessory="chevron" onClick={() => go([r.id])} />)}
      </div>
    </>}
    <div className="list menu-list" style={{ marginBottom: 14 }}>
      <Row icon="shuffle" title={t('Freestyle workout (pick as you go)')} accessory="chevron" onClick={() => { close(); startFlow([]) }} />
    </div>
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}
export const startPickerSheet = () => {
  if (supervisedOf(useStore.getState())) {
    if (assignedSessionsOn(S()).length) return plannedDayPreviewSheet(todayISO())
    return
  }
  return ui().openSheet(close => <StartPicker close={close} />)
}

/* ---------- the preview (#976) ---------- */
// What the session will put on screen, built the way Start builds it (lib/session-merge.js), so
// the weights shown are the ones you will get: each exercise with its work sets, and the warm-ups
// counted. Nothing is started or stored until Start.
function setsLine(entry, speedUnit, weightUnit) {
  const sets = entry.sets || []
  const work = sets.filter(s => !isWarmupRow(s))
  const warm = sets.length - work.length
  const completionOnly = isCompletionOnly(entry.target)
  const labels = work.map((set, i) => {
    const target = entry.target
    if (completionOnly) return completionSetDetails(target, i, weightUnit)
    const dose = !entry.sessionTarget && target.prescribedSets?.[i]
    if (!entry.sessionTarget && !dose && (target.quickDose || target.quickCardio || target.quickRun)) {
      const measure = target.quickCardio ? durationText(set.min * 60)
        : set.m > 0 ? `${fmtNum(set.m)} m` : durationText(set.sec)
      return [measure, set.w > 0 && `${fmtNum(set.w)} ${weightUnit}`, prescribedSetDetails(set)].filter(Boolean).join(' · ')
    }
    if (!dose) {
      const label = setLabel(entry.id, set, target, speedUnit)
      const details = target.prescriptionKind === 'strength' && !entry.sessionTarget
        ? prescribedSetDetails({ targetRir: target.rir, restSec: target.restSec > 0 ? target.restSec : undefined })
        : !entry.sessionTarget && ['time', 'distance'].includes(modeOf(target))
          ? prescribedSetDetails({ targetRpe: target.targetRpe }) : ''
      return [label, details].filter(Boolean).join(' · ')
    }
    const mode = modeOf(target)
    // The session's initial distance, duration and speed can be operational defaults.
    const duration = target.coachPrescription ? dose.min : dose.min ?? target.min
    let label = setLabel(entry.id, set, target, speedUnit)
    if (mode === 'cardio' && !(duration > 0)) label = t('Duration unknown')
    else if (mode === 'cardio' && !(dose.speed > 0 || (!target.coachPrescription && target.speed > 0))) label = durationText(duration * 60)
    else if (mode === 'time' && !(dose.sec > 0)) label = t('Duration unknown')
    else if (mode === 'distance' && !(dose.m > 0)) label = t('Distance unknown')
    return [label, prescribedSetDetails({ ...set, restSec: undefined })].filter(Boolean).join(' · ')
  })
  const same = labels.length > 0 && labels.every(l => l === labels[0])
  const count = tn('{0} set', '{0} sets', labels.length)
  const body = !labels.length ? '' : same ? [count, labels[0]].filter(Boolean).join(' · ') : labels.filter(Boolean).join(', ')
  return [body, warm ? t('warm-ups: {0}', String(warm)) : ''].filter(Boolean).join(' · ')
}

function prescriptionLine(config, unit) {
  const doses = config.prescribedSets?.length ? config.prescribedSets : [{}]
  const labels = doses.map(dose => {
    const weight = doses.length === 1 && !config.prescribedSets?.length ? config.weight : dose.w
    const reps = dose.r ?? (config.prescribedSets?.length ? undefined : config.reps)
    const duration = dose.sec ?? (dose.min == null ? (config.prescribedSets?.length ? undefined : config.duration ?? config.sec ?? (config.min == null ? undefined : config.min * 60)) : dose.min * 60)
    const distance = config.prescribedSets?.length ? dose.m : config.m
    const details = prescribedSetDetails({
      targetRir: config.prescribedSets?.length ? dose.targetRir : config.rir,
      targetRpe: config.prescribedSets?.length ? dose.targetRpe : config.rpe,
      intensityPct: dose.intensityPct,
      velocityLossPct: dose.velocityLossPct,
      restSec: config.prescribedSets?.length ? dose.restSec : config.restSec,
    })
    return [
      reps != null && tn('{0} rep', '{0} reps', reps),
      weight != null && `${fmtNum(weight)} ${unit}`,
      distance != null && `${fmtNum(distance)} m`,
      duration != null && durationText(duration),
      config.pct != null && `${fmtNum(config.pct)}% 1RM`,
      config.tempo,
      details,
    ].filter(Boolean).join(' · ')
  })
  const count = config.prescribedSets?.length || config.sets
  if (labels.every(label => label === labels[0])) {
    return [count && tn('{0} set', '{0} sets', count), labels[0]].filter(Boolean).join(' · ')
  }
  return labels.map((label, index) => `${index + 1}. ${label || '–'}`).join(' / ')
}

export function PreviewSession({ ids, date, supervised, canStart, close, st, request, requestChange, done, readOnly = false, prescriptionOnly = false, planned = false }) {
  const { built, blocks } = useMemo(() => {
    const built = buildCombinedEntries(st, ids, { date, supervised })
    return { built, blocks: workoutPreviewBlocks(built, st) }
  }, [st, ids, date, supervised])
  const name = built.routines.length ? deriveSessionName(built.routines.map(r => r.name)) : t('Freestyle')
  const speedUnit = speedUnitOf(st)
  const exercise = id => (readOnly && st.customEx?.find(item => item.id === id)) || exOr(id)
  const configs = prescriptionOnly ? built.routines.flatMap(routine => routine.ex || []) : []
  const completed = !readOnly && supervised && done ? completedAssignedWorkout(st, ids, date) : null
  const resume = () => {
    const workout = completedAssignedWorkout(S(), ids, date)
    if (!workout) return
    try { useStore.getState().update(state => { editCompletedSession(state, workout) }); closeThenNav(close, '/workout') }
    catch (error) { ui().toast(t(error.message)) }
  }
  const start = () => {
    if (S().active) {
      ui().openSheet(closeAlert => <>
        <h3>{t('Workout in progress')}</h3>
        <p>{t('Finish the current workout first.')}</p>
        <Button variant="primary" icon="play" onClick={() => { close(); closeThenNav(closeAlert, '/workout') }}>{t('Continue session')}</Button>
        <Button variant="ghost" onClick={closeAlert}>{t('Cancel')}</Button>
      </>, { kind: 'center' })
      return
    }
    if (supervisedOf(useStore.getState()) && !canStartSupervisedWorkout(S(), built.routineIds, date)) return
    close()
    startFlow(built.routineIds, { ...(supervised && date ? { scheduledDate: date } : {}), ...(planned ? { planned: true } : {}) })
  }
  const Heading = date ? 'h4' : 'h3'
  return <section className="preview-session">
    <div className="row between" style={{ gap: 12, marginBottom: 4 }}>
      <div style={{ minWidth: 0 }}>
        <Heading style={{ marginBottom: 2 }}>{name}</Heading>
        <div className="muted small">{exCount(built.entries.length)}</div>
      </div>
      <MiniBodyMap routines={built.routines} body={st.body} />
    </div>
    {blocks.length ? blocks.map(block => {
      const colors = effortColors(block.structure)
      const heading = block.kind === 'circuit' ? block.name || t('Circuit')
        : block.kind === 'strength' ? t(block.superset ? 'Strength block · superset' : 'Strength block')
          : blocks.length > 1 ? t('Intervals') : null
      const circuit = prescriptionOnly && configs[block.indices[0]]?.sgCircuit
      const format = Object.hasOwn(CIRCUIT_FORMATS, block.format) ? block.format : null
      return <section key={block.indices[0]} className="workout-preview-block">
        {heading && <h5>{heading}</h5>}
        {block.kind === 'circuit' && <p className="muted small workout-preview-format">
          {format && <strong>{t(CIRCUIT_FORMATS[format])} · </strong>}
          {circuit?.mode === 'emom'
            ? t('{0} intervals every {1}', circuit.count, durationText(circuit.every))
            : tn('{0} round', '{0} rounds', block.rounds)}
          {format && <span>{t(circuitFormatCopy[format])}</span>}
        </p>}
        {block.structure && <WorkoutEffortChart structure={block.structure} colors={colors} getExercise={readOnly ? exercise : undefined} />}
        <ol className="list preview-list" aria-label={heading || t('In this workout')}>
          {block.indices.map(i => {
            const e = built.entries[i]
            const ex = exercise(e.id)
            const dose = prescriptionOnly && configs[i] ? prescriptionLine(configs[i], st.unit) : setsLine(e, speedUnit, st.unit)
            const color = colors.get(e.id)
            return <li key={e.id + ':' + i} className="lrow">
              {color && <span className="workout-preview-swatch" style={{ backgroundColor: color }} aria-hidden="true" />}
              {!readOnly && <TechniqueThumb ex={ex} />}
              <span className="lrow-m">
                <span className={'lrow-t ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                <span className="lrow-s">{dose || (prescriptionOnly ? '–' : t('Pick sets as you go'))}</span>
                {e.target.note && <span className="lrow-s">{e.target.note}</span>}
              </span>
            </li>
          })}
        </ol>
      </section>
    }) : <div className="muted small" style={{ margin: '12px 0 16px' }}>{t(date ? 'No exercises yet.' : 'No exercises in it yet. You can add them once it runs.')}</div>}
    {(done || request) && <div className="row" style={{ gap: 8, marginBottom: 8 }}>
      {done && <span className="tag acc">{t('Completed')}</span>}
      <AssignedRequestStatus request={request} />
    </div>}
    {canStart && <Button variant="primary" icon="play" onClick={start}>{t('Start {0}', name)}</Button>}
    {completed && <Button variant="primary" icon="play" onClick={resume}>{t('Continue workout')}</Button>}
    {requestChange && request?.status !== 'pending' && <Button variant="ghost" icon="calendar" onClick={requestChange}>{t('Request a change')}</Button>}
  </section>
}

function Preview({ ids, iso, close, planned = false }) {
  const st = useStore(s => s.S)
  const supervised = useStore(supervisedOf)
  const today = todayISO()
  const date = supervised ? iso || today : iso
  const sessions = supervised ? assignedSessionsOn(st, date)
    : (date ? daySessions(st, date, today) : [ids]).map(ids => ({ ids }))
  const { requests } = useAssignedScheduleRequests(supervised)
  return <>
    {date && <h3>{fmtDate(date, true)}</h3>}
    {supervised && sessions.length === 0 && <p className="muted">{t('Rest day')}</p>}
    {sessions.map(({ ids: session, routines, done }) => {
      const routine = routines?.[0]
      const request = routine && requests.find(item => item.routineId === routine.id && item.sourceDate === date)
      const requestChange = routine?.origin?.kind === 'trainer-program' && !done && st.active?.routineIds?.includes(routine.id) !== true
        ? () => { close(); assignedScheduleRequestSheet(date, routine) } : null
      return <PreviewSession key={session.join('+')} ids={session} date={date} supervised={supervised} st={st} close={close} done={done}
        request={request} requestChange={requestChange} planned={planned || date === today}
        canStart={supervised ? canStartSupervisedWorkout({ ...st, active: null }, session, date) : true} />
    })}
    {!supervised && (date
      ? <Button variant="ghost" className="dim preview-action" onClick={() => { close(); dayOverrideSheet(date) }}>{t('Change what’s planned on one day')}</Button>
      : <Button variant="ghost" className="dim preview-action" icon="swap" onClick={() => { close(); startPickerSheet() }}>{t('Choose a different workout')}</Button>)}
  </>
}
function PersonalRoutinePreview({ id, close }) {
  const st = useStore(s => s.S)
  const allowed = useStore(complementaryOf)
  if (!allowed || !st.routines.some(row => row.id === id && !isAssignedRoutine(row))) return null
  return <>
    <PreviewSession ids={[id]} st={st} close={close} />
    <Button type="button" variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

export const personalRoutinePreviewSheet = id =>
  ui().openSheet(close => <PersonalRoutinePreview id={id} close={close} />)

export const previewSheet = (ids, { planned = false } = {}) => {
  if (supervisedOf(useStore.getState())) return startOrPreview(ids)
  return ui().openSheet(close => <Preview ids={[].concat(ids || [])} close={close} planned={planned} />)
}
export const plannedDayPreviewSheet = iso => ui().openSheet(close => <Preview iso={iso} close={close} />)
