import { favRoutinesFirst, isFavRoutine } from '../lib/routine-favs.js'
import Icon from './Icon.jsx'
import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { startFlow, menuSheet, dayOverrideSheet } from '../sheets.jsx'
import { t, tn, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { exCount, todayISO, DAYN, fmtDate, fmtDaysAgo } from '../lib/format.js'
import { setLabel } from '../lib/history.js'
import { isCompletionOnly, isWarmupRow } from '../lib/workout-model.js'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { daySessions, daySessionsStatus } from '../lib/day-sessions.js'
import { exOr } from '../lib/exercises.js'
import { speedUnitOf } from '../lib/speed.js'
import { glyphOf } from '../lib/glyphs.js'
import { completionSetDetails } from '../lib/prescribed-set.js'
import { leftoversBefore } from '../lib/leftovers.js'
import { Button, Row } from './ui.jsx'
import MiniBodyMap from './MiniBodyMap.jsx'
import { assignedSessionsOn, canStartSupervisedWorkout, supervisedOf } from '../lib/supervised.js'
import { AssignedRequestStatus, assignedScheduleRequestSheet, useAssignedScheduleRequests } from './AssignedScheduleRequest.jsx'

const ui = () => useUI.getState()
const S = () => useStore.getState().S

// Settings → Workout → "Preview before starting" (#976): a planned session opens on what it
// holds, with Start at its foot, instead of starting on the tap. Off (the default) starts at once,
// the way it always did. Every start of a planned session goes through here.
export function startOrPreview(routineIds) {
  const ids = [].concat(routineIds || [])
  if (supervisedOf(useStore.getState())) {
    if (canStartSupervisedWorkout(S(), ids)) return plannedDayPreviewSheet(todayISO())
    return
  }
  // #985: the last session ended before its routine did. Asked once per such session, then the
  // answer is remembered (S.leftoverSeen) and Start goes back to one tap.
  const left = ids.length ? leftoversBefore(S(), todayISO(), ids) : null
  if (left) return askLeftovers(left, ids)
  if (S().previewStart === true && ids.length) { previewSheet(ids); return }
  startFlow(ids)
}

const answered = left => useStore.getState().update(s => { s.leftoverSeen = left.key })
const leftFrom = left => t('From {0}, {1}', deriveSessionName(left.routines.map(r => r.name)), fmtDaysAgo(left.d))
/** Starts the leftovers first, then `ids` (today's plan, or nothing). */
export function startWithLeftovers(left, ids = []) {
  answered(left)
  startFlow(ids, { lead: left })
}
function askLeftovers(left, ids) {
  const n = left.ex.length
  menuSheet({
    title: tn('You didn’t get to {0} exercise last time', 'You didn’t get to {0} exercises last time', n),
    subtitle: leftFrom(left),
    items: [
      { icon: 'play', label: tn('Start with the {0} exercise you didn’t get to', 'Start with the {0} exercises you didn’t get to', n), sub: t('Then today’s plan, as usual'), onClick: () => startWithLeftovers(left, ids) },
      { icon: 'skipForward', label: t('Just today’s plan'), sub: t('Let them go. No one’s counting.'), onClick: () => { answered(left); startOrPreview(ids) } },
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
  const labels = work.map((set, i) => completionOnly
    ? completionSetDetails(entry.target, i, weightUnit)
    : setLabel(entry.id, set, entry.target, speedUnit))
  const same = labels.length > 0 && labels.every(l => l === labels[0])
  const count = tn('{0} set', '{0} sets', labels.length)
  const body = !labels.length ? '' : same ? [count, labels[0]].filter(Boolean).join(' · ') : labels.filter(Boolean).join(', ')
  return [body, warm ? t('warm-ups: {0}', String(warm)) : ''].filter(Boolean).join(' · ')
}

function PreviewSession({ ids, dated, canStart, close, st, request, requestChange, done }) {
  const built = useMemo(() => buildCombinedEntries(st, ids), [st, ids])
  const name = built.routines.length ? deriveSessionName(built.routines.map(r => r.name)) : t('Freestyle')
  const speedUnit = speedUnitOf(st)
  const start = () => {
    if (S().active || (supervisedOf(useStore.getState()) && !canStartSupervisedWorkout(S(), built.routineIds))) return
    close()
    startFlow(built.routineIds)
  }
  const Heading = dated ? 'h4' : 'h3'
  return <section className="preview-session">
    <div className="row between" style={{ gap: 12, marginBottom: 4 }}>
      <div style={{ minWidth: 0 }}>
        <Heading style={{ marginBottom: 2 }}>{name}</Heading>
        <div className="muted small">{exCount(built.entries.length)}</div>
      </div>
      <MiniBodyMap routines={built.routines} body={st.body} />
    </div>
    {built.entries.length
      ? <ol className="list preview-list" style={{ margin: '12px 0 16px' }} aria-label={t('In this workout')}>
        {built.entries.map((e, i) => {
          const ex = exOr(e.id)
          return <li key={e.id + ':' + i} className="lrow">
            <span className="lrow-m">
              <span className={'lrow-t ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
              <span className="lrow-s">{setsLine(e, speedUnit, st.unit) || t('Pick sets as you go')}</span>
            </span>
          </li>
        })}
      </ol>
      : <div className="muted small" style={{ margin: '12px 0 16px' }}>{t(dated ? 'No exercises yet.' : 'No exercises in it yet. You can add them once it runs.')}</div>}
    {(done || request) && <div className="row" style={{ gap: 8, marginBottom: 8 }}>
      {done && <span className="tag acc">{t('Completed')}</span>}
      <AssignedRequestStatus request={request} />
    </div>}
    {canStart && <Button variant="primary" icon="play" onClick={start}>{t('Start {0}', name)}</Button>}
    {requestChange && request?.status !== 'pending' && <Button variant="ghost" icon="calendar" onClick={requestChange}>{t('Request a change')}</Button>}
  </section>
}

function Preview({ ids, iso, close }) {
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
      return <PreviewSession key={session.join('+')} ids={session} dated={!!date} st={st} close={close} done={done}
        request={request} requestChange={requestChange}
        canStart={supervised ? date === today && canStartSupervisedWorkout(st, session, today) : !st.active && (!date || date === today)} />
    })}
    {!supervised && (date
      ? <Button variant="ghost" className="dim preview-action" onClick={() => { close(); dayOverrideSheet(date) }}>{t('Change what’s planned on one day')}</Button>
      : <Button variant="ghost" className="dim preview-action" icon="swap" onClick={() => { close(); startPickerSheet() }}>{t('Choose a different workout')}</Button>)}
  </>
}
export const previewSheet = ids => {
  if (supervisedOf(useStore.getState())) return startOrPreview(ids)
  return ui().openSheet(close => <Preview ids={[].concat(ids || [])} close={close} />)
}
export const plannedDayPreviewSheet = iso => ui().openSheet(close => <Preview iso={iso} close={close} />)
