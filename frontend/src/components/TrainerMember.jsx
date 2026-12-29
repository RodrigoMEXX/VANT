import { useStore } from '../store/useStore.js'
import { readinessText } from '../lib/readiness-copy.js'
// The trainer or gym lead receives a projection of the categories the member currently shares.
import { useEffect, useMemo, useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtClock, fmtDate, fmtDaysAgo, fmtNum, todayISO, weekOrder } from '../lib/format.js'
import { CATEGORY_IDS } from '../lib/sharing-scopes.js'
import { categoryLabel } from '../lib/sharing-api.js'
import { avatarBlob, exName, flagText, changeLines, weekdayName, initials, tintOf } from '../lib/trainer-api.js'
import { Segmented, Button } from './ui.jsx'
import Icon from './Icon.jsx'
import TrainerPhotos from './TrainerPhotos.jsx'
import VantStatus from './VantStatus.jsx'
import ProfileMuscles from '../trainer/performance/ProfileMuscles.jsx'
import ProfileAdherence from '../trainer/performance/ProfileAdherence.jsx'
import ProfileAgenda from '../trainer/dashboard/ProfileAgenda.jsx'
import { MetricSeries, ComparisonBars, MetricLine } from '../trainer/dashboard/CoachMetricVisuals.jsx'
import { CoachNumber, useCoachReveal } from '../trainer/dashboard/CoachMotion.jsx'

const PRIVATE_STATUS = { sleep: { status: 'error' }, readiness: { status: 'error' }, demand: { status: 'error' } }

function ProfileHealth({ status }) {
  const [period, setPeriod] = useState(7)
  const [selected, select] = useState(null)
  const days = Array.isArray(status?.days) ? status.days.slice(-period) : []
  const hasHistory = Array.isArray(status?.days) && status.days.some(day => Number.isFinite(day.sleepMinutes))
  const activeDay = days.find(day => day.date === selected) || days.at(-1)
  const describe = day => Number.isFinite(day?.sleepMinutes) ? t('{0} min', fmtNum(day.sleepMinutes)) : t('Unavailable')
  const max = Math.max(1, ...days.map(day => day.sleepMinutes ?? 0))
  const metric = (value, unit) => Number.isFinite(value) ? fmtNum(value) + ' ' + unit : t('Unavailable')
  return <section className="coach-health-section" data-profile-health>
    <header className="trainer-panel-heading"><h3>{t('Health and recovery')}</h3>
      <select aria-label={t('Sleep period')} disabled={!hasHistory} value={period} onChange={e => setPeriod(Number(e.target.value))}>
        <option value={7}>{t('7 days')}</option>
        <option value={3}>{t('3 days')}</option>
      </select>
    </header>
    <p className="trainer-team-note">{t('Sleep · Today')}</p>
    <strong className="trainer-profile-metric"><CoachNumber value={status?.sleepMinutes} format={n => t('{0} min', fmtNum(n))} /></strong>
    {hasHistory && days.some(day => Number.isFinite(day.sleepMinutes)) ? <>
      <div className="trainer-team-chart" role="group" aria-label={t('Sleep by date')}>
        {days.map(day => <button type="button" key={day.date} data-date={day.date} aria-pressed={activeDay?.date === day.date}
          aria-label={fmtDate(day.date, true) + ', ' + describe(day)} onClick={() => select(day.date)} onFocus={() => select(day.date)}>
          <span aria-hidden="true">{day.sleepMinutes ?? '–'}</span>
          <span className="trainer-chart-track" aria-hidden="true">
            {Number.isFinite(day.sleepMinutes) && <span style={{ height: `${day.sleepMinutes / max * 100}%` }} />}
          </span>
          <time dateTime={day.date} aria-hidden="true">{day.date.slice(-2)}</time>
        </button>)}
      </div>
      <p className="trainer-chart-detail" aria-live="polite">{fmtDate(activeDay.date, true)} · {describe(activeDay)}</p>
    </> : <div className="trainer-sleep-placeholder">
      <p className="trainer-team-note">{t('Sleep history is unavailable.')}</p>
    </div>}
    {!status && <p className="trainer-team-note">{t('Health and VANT Status data are not shared here.')}</p>}
    <dl className="trainer-health-pair coach-health-vitals">
      <div><dt>HRV</dt><dd>{Number.isFinite(status?.physiology?.hrvMs) ? <CoachNumber value={status.physiology.hrvMs} format={n => metric(n, 'ms')} /> : metric(null,'ms')}</dd></div>
      <div><dt>{t('Resting heart rate')}</dt><dd>{Number.isFinite(status?.physiology?.restingHeartRateBpm) ? <CoachNumber value={status.physiology.restingHeartRateBpm} format={n => metric(n, t('bpm'))} /> : metric(null,t('bpm'))}</dd></div>
    </dl>
  </section>
}
import { isoRun } from '../lib/bidi.js'

const TAB_CATS = { overview: ['metrics', 'bodyweight'], workouts: ['workouts'], plan: ['plans'], body: ['bodyweight', 'measurements'], notes: ['notes'] }

export function Avatar({ id, name, size = 40, maySeePhoto = false }) {
  const coachId = useStore(s => s.user?.id)
  const [image, setImage] = useState(null)
  const key = maySeePhoto && id && coachId ? coachId + ':' + id : null
  useEffect(() => {
    if (!key) return
    let live = true, generation = 0, url
    const clear = () => {
      ++generation
      if (url) URL.revokeObjectURL(url)
      url = undefined
      if (live) setImage(null)
    }
    const refresh = async () => {
      clear()
      if (document.hidden || navigator.onLine === false) return
      const request = generation
      try {
        const b = await avatarBlob(id, coachId)
        if (!live || request !== generation || document.hidden) return
        url = URL.createObjectURL(b)
        setImage({ key, url })
      } catch { /* No connection, no permission, or no photo: keep initials. */ }
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', clear)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', clear)
      clear()
    }
  }, [key, id, coachId])
  return <span className="tr-av" style={{ '--tint': tintOf(id), width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
    {key && image?.key === key ? <img src={image.url} alt="" draggable="false" onError={() => setImage(null)} /> : initials(name)}
  </span>
}

// Sessions per week as bars, the last one this week. Numbers on top, so it reads without a legend.
function WeekBars({ weeks }) {
  return <MetricSeries label={t('Sessions per week')}
    points={weeks.map(w => ({ key: w.week, label: fmtDate(w.week, true), shortLabel: fmtDate(w.week).replace(/\s.*/, ''), value: w.sessions }))}
    format={fmtNum} />
}

// The weight line of the last entries, scaled to its own range.
function Spark({ points }) {
  if (points.length < 2) return null
  const ws = points.map(p => p.w), lo = Math.min(...ws), hi = Math.max(...ws), span = hi - lo || 1
  const d = points.map((p, i) => `${(i / (points.length - 1) * 100).toFixed(2)},${(36 - (p.w - lo) / span * 32 - 2).toFixed(2)}`).join(' ')
  return <svg className="tr-spark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><polyline points={d} vectorEffect="non-scaling-stroke" /></svg>
}

function Tile({ label, value, sub }) {
  return <div className="tr-tile"><div className="tr-tile-l">{label}</div><div className="tr-tile-v">{value}</div>{sub && <div className="tr-tile-s">{sub}</div>}</div>
}

function Overview({ d }) {
  const m = d.metrics, bw = d.bodyweight
  const today = d.today || todayISO()
  const hasMuscles = d.shared?.includes('workouts') && ['view', 'suggest', 'apply'].includes(d.levels?.workouts) && d.workouts?.list
  // When Activity would otherwise be the only trend tile, share the existing
  // strength comparison with that column instead of inflating its plot.
  const liftsInTrends = Boolean(hasMuscles && m && !m.readiness?.length && !bw?.entries?.length)
  const lifts = (m?.stats?.lifts?.length > 0 && <section className="tr-card tr-profile-module" data-mosaic-card="lifts">
      <h3 className="tr-card-t">{t('Best estimated 1RM, last 120 days')}</h3>
      {m.stats.lifts.map(l => {
        const pct = l.before ? Math.round((l.e1rm - l.before) / l.before * 100) : null
        return <div key={l.id} className="coach-lift-comparison">
          <div className="tr-line"><span className="tr-line-t">{exName(l.id, d.customEx)}</span>
          <span className="tr-line-v"><CoachNumber value={l.e1rm} /> {d.unit}{pct != null && pct !== 0 && <b className={pct > 0 ? 'up' : 'down'}> {pct > 0 ? '+' : ''}{pct}%</b>}</span></div>
          <ComparisonBars current={l.e1rm} previous={l.before} tone="strength" label={[exName(l.id, d.customEx), fmtNum(l.e1rm) + ' ' + d.unit, Number.isFinite(l.before) ? t('Previous: {0}', fmtNum(l.before) + ' ' + d.unit) : null].filter(Boolean).join(' · ')} />
        </div>
      })}
    </section>)
  return <div className="coach-profile-overview">
    {m?.flags?.length > 0 && <div className="tr-flags tr-flags-wide">{m.flags.map(f => <FlagPill key={f.kind} f={f} exNames={d.customEx} unit={d.unit} />)}</div>}
    <div className="coach-mosaic-stack" data-coach-stack="profile-trends">
    {m?.readiness?.length > 0 && <div className="tr-card tr-profile-module" data-mosaic-card="readiness">
      <div className="tr-card-t">{t('Readiness')} · {readinessText('Estimated from training')}</div>
      <MetricSeries label={readinessText('Estimated from training')} maximum={100} tone="readiness" variant="lollipop"
        points={m.readiness.map(row => ({ key: row.date, label: fmtDate(row.date, true), shortLabel: row.date.slice(-2), value: row.score }))}
        format={value => fmtNum(value) + ' / 100'} />
    </div>}
    {m && <section className="tr-card tr-profile-module" data-mosaic-card="activity">
      <h3 className="tr-card-t">{t('Activity')}</h3>
          <div className="coach-activity-stats">
      <Tile label={t('Last workout')} value={m.lastWorkout ? fmtDaysAgo(m.lastWorkout, today) : t('Not yet')} />
      <Tile label={t('Streak')} value={<CoachNumber value={m.streak ?? 0} format={n => t('{0} wk', n)} />} />
      <Tile label={t('Sessions recorded this week')} value={<CoachNumber value={m.week?.done} />}
        sub={m.week?.planned == null ? null : t('{0} planned days', m.week.planned)} />
      <Tile label={t('Per week')} value={<CoachNumber value={m.perWeek ?? 0} />} sub={t('last 4 weeks')} />
    </div>

      {m.stats?.weeks && <><h4>{t('Sessions per week')}</h4><WeekBars weeks={m.stats.weeks} /></>}
    </section>}
    {bw?.entries?.length > 0 && <section className="tr-card tr-profile-module" data-mosaic-card="weight">
      <h3 className="tr-card-t">{t('Body weight')}</h3>
      <div className="tr-weight">
        <div><span className="tr-weight-v"><CoachNumber value={bw.entries[bw.entries.length - 1].w} /></span> <span className="muted">{d.unit}</span>
          <div className="tr-tile-s">{fmtDate(bw.entries[bw.entries.length - 1].d)}{bw.targetW ? ' · ' + t('Goal {0} {1}', fmtNum(bw.targetW), d.unit) : ''}</div></div>
        <MetricLine label={t('Body weight')} points={bw.entries.slice(-30).map(entry => ({
          key: entry.d, label: fmtDate(entry.d, true), value: entry.w,
        }))} format={value => fmtNum(value) + ' ' + d.unit} />
      </div>
    </section>}
    {liftsInTrends && lifts}
    </div>
    <div className="coach-mosaic-stack" data-coach-stack="profile-progress">
    {hasMuscles &&
      <ProfileMuscles key={d.member.id} workouts={d.workouts.list} customEx={d.customEx}
        limited={Boolean(d.history?.nextCursor || d.workouts.next || d.history?.coverage?.status === 'partial')} />}
    {!liftsInTrends && lifts}

    </div>
    {!m && !bw && <p className="tr-empty">{t('No key numbers shared. The other tabs show what is.')}</p>}
  </div>
}

export function FlagPill({ f, exNames, unit }) {
  const x = flagText(f, exNames, unit)
  return <span className={'tr-pill ' + x.tone}><Icon name={x.icon} />{x.text}</span>
}

function bestSet(e) {
  let best = null
  for (const s of e.sets || []) {
    if (s.phase === 'warmup' || s.warmup) continue
    const w = s.sides ? Math.max(+s.sides.L?.w || 0, +s.sides.R?.w || 0) : +s.w || 0
    const r = s.sides ? Math.max(+s.sides.L?.r || 0, +s.sides.R?.r || 0) : +s.r || 0
    if (!best || w * (1 + r / 30) > best.w * (1 + best.r / 30)) best = { w, r }
  }
  return best
}

export function WorkoutCard({ w, d, comments, onComment, onEdit, initialOpen = false, showTime = false }) {
  const [open, setOpen] = useState(initialOpen)
  const mine = comments.filter(c => c.workoutId === String(w.id))
  return <div className="tr-card tr-wo">
    <button className="tr-wo-h" onClick={() => setOpen(!open)} aria-expanded={open}>
      <span className="tr-wo-d">{fmtDate(w.d)}{showTime && <small className="tr-history-clock">{w.start ? fmtClock(w.start) : t('Time not recorded')}</small>}</span>
      <span className="tr-wo-n">{w.name || t('Workout')}{w.partial && <span className="tr-pill">Parcial</span>}
        {w.trainingOrigin && <span className="tr-pill">{t(w.trainingOrigin === 'prescribed' ? 'Prescribed workout' : 'Complementary training')}</span>}</span>
      <span className="tr-wo-m">{[w.mins ? t('{0} min', w.mins) : null, w.volume ? `${fmtNum(w.volume)} ${d.unit}` : null, t('{0} sets', w.sets)].filter(Boolean).join(' · ')}</span>
      {w.prs?.length > 0 && <span className="tr-pill good"><Icon name="trophy" />{t('PRs: {0}', w.prs.length)}</span>}
      <Icon name={open ? 'chevronUp' : 'chevronDown'} className="tr-wo-c" />
    </button>
    {open && <div className="tr-wo-b">
      {w.entries.map((e, i) => {
        const b = bestSet(e)
        const times = e.sets.flatMap(set => set.done ? (set.repTimes || []) : []).filter(value => value != null)
        const omitted = e.sets.flatMap((set, index) => set.skipped ? [{ index, note: set.skippedNote }] : [])
        return <div key={i} className="tr-line">
        <span className="tr-line-t">{exName(e.id, d.customEx)}{w.prs?.includes(String(e.id)) && <Icon name="trophy" className="tr-pr" />}</span>
        <span className="tr-line-v">{b ? isoRun(`${fmtNum(b.w)} × ${b.r}`) : '–'} <span className="muted">{t('{0} sets', e.sets.filter(s => s.done && s.phase !== 'warmup' && !s.warmup).length)}</span></span>
        {e.prescribedId && <span className="tr-note">Prescrito: {exName(e.prescribedId, d.customEx)}</span>}
        {e.skipped && <span className="tr-note">Ejercicio omitido{e.skippedNote ? ` · ${e.skippedNote}` : ''}</span>}
        {times.length > 0 && <span className="tr-note">Tiempos: {times.map(value => `${fmtNum(value)} s`).join(' · ')}</span>}
        {omitted.map(({ index, note }) => <span className="tr-note" key={index}>Vuelta {index + 1} omitida{note ? ` · ${note}` : ''}</span>)}
        {e.note && <span className="tr-note">{e.note}</span>}
      </div> })}
      {w.note && <p className="tr-note">{w.note}</p>}
    </div>}
    {mine.map(c => <div key={c.id} className="tr-comment"><Icon name="chat" /><span>{c.text}</span><span className="tr-tile-s">{c.seen ? t('Seen') : t('Sent')}</span></div>)}
    {w._by && <div className="tr-by">{t('Logged by {0}', w._by.name)}</div>}
    {w._edit && <div className="tr-by">{t('Corrected by {0}', w._edit.name)}</div>}
    {(onComment || onEdit) && <div className="tr-wo-a">
      {onComment && <Button variant="plain" size="xs" icon="chat" onClick={() => onComment(w)}>{t('Comment')}</Button>}
      {onEdit && <Button variant="plain" size="xs" icon="pencil" onClick={() => onEdit(w)}>{t('Correct')}</Button>}
    </div>}
  </div>
}

function HistoryRange({ history, onChange }) {
  const [error, setError] = useState(false)
  const submit = event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const from = String(form.get('from') || '')
    const to = String(form.get('to') || '')
    if (from && to && from > to) { setError(true); return }
    setError(false)
    onChange(from, to)
  }
  return <form className="tr-history-range" onSubmit={submit}>
    <label>{t('From date')}<input name="from" type="date" defaultValue={history.from || ''} /></label>
    <label>{t('To date')}<input name="to" type="date" defaultValue={history.to || ''} /></label>
    <Button type="submit" size="sm" variant="tinted">{t('Filter workouts')}</Button>
    {(history.from || history.to) && <Button type="button" size="sm" variant="ghost" onClick={() => onChange('', '')}>{t('Clear filters')}</Button>}
    {error && <p role="alert">{t('The start date must be on or before the end date.')}</p>}
  </form>
}

function Workouts({ d, onComment, onEdit, onLog, onMore, more, levels, pageError, onHistoryRange }) {
  const list = d.workouts?.list || []
  const history = d.history
  const coverage = history?.coverage?.status
  const next = history ? history.nextCursor : d.workouts?.next
  const log = onLog && <Button variant="tinted" icon="plus" onClick={onLog}>{levels?.workouts === 'apply' ? t('Log a workout') : t('Suggest a workout')}</Button>
  return <>
    {history && onHistoryRange && <HistoryRange history={history} onChange={onHistoryRange} />}
    {!list.length && <p className="tr-empty">{t(coverage === 'unavailable' ? 'Workout history has not synced yet.'
      : history?.from || history?.to ? 'No recorded workouts in this range.' : 'No workouts yet. Everyone starts somewhere.')}</p>}
    {coverage === 'partial' && <p className="muted small">{t('The synced history includes partial or undated records.')}</p>}
    {log}
    {list.map(w => <WorkoutCard key={w.historyKey ?? w.id} w={w} d={d} comments={d.comments || []}
      onComment={onComment} onEdit={onEdit} showTime={!!history} />)}
    {d.activitiesUnavailable && <p role="status">{t('Some imported activities are temporarily unavailable.')}</p>}
    {d.activities?.length > 0 && <section className="tr-card">
      <h3>{t('Activities')}</h3>
      {d.activities.map(activity => <div className="tr-line" key={activity.id}>
        <span>{fmtDate(activity.date)} · {t(activity.sport)}</span>
        <span>{activity.minutes == null ? t('Duration unavailable') : t('{0} min', activity.minutes)} · {t(activity.origin === 'imported' ? 'Imported activity' : 'Personal activity')}</span>
      </div>)}
    </section>}
    {pageError && <p className="tr-empty" role="alert">{pageError}</p>}
    {more && <p role="status" className="muted small">{t('Loading older workouts…')}</p>}
    {next && onMore && <Button onClick={onMore} disabled={more}>{t(pageError ? 'Retry' : 'Show older')}</Button>}
    {history && list.length > 0 && !next && <p className="muted small">{t('End of workout history')}</p>}
  </>
}

function Plan({ d, onAssign, onRemove, levels }) {
  const p = d.plans
  const name = id => p.routines.find(r => r.id === id)?.name
  const order = weekOrder(p.weekStart === 0 ? 0 : 1)
  return <>
    <div className="tr-card">
      <div className="tr-card-t">{t('Week plan')}</div>
      <div className="tr-week-grid">
        {order.map(day => {
          const ids = [].concat(p.week?.[day] || [])
          return <div key={day} className={'tr-day' + (ids.length ? ' on' : '')}>
            <span className="tr-day-n">{weekdayName(day).slice(0, 3)}</span>
            <span className="tr-day-r">{ids.map(name).filter(Boolean).join(', ') || t('Rest')}</span>
          </div>
        })}
      </div>
      {p.queue && <div className="tr-tile-s">{t('Uses a queue: sessions move to the next free day.')}</div>}
    </div>
    <div className="tr-card">
      <div className="tr-card-t">{t('Routines')}</div>
      {!p.routines.length && <p className="tr-empty">{t('No routines yet.')}</p>}
      {p.routines.map(r => <div key={r.id} className="tr-line">
        <span className="tr-line-t">{r.name}{r._by && <span className="tr-badge">{t('from {0}', r._by.name)}</span>}</span>
        <span className="tr-line-v muted">{t('{0} exercises', r.ex.length)}</span>
        {onRemove && levels?.plans !== 'view' && r.origin?.kind === 'trainer' && <button className="tr-x" onClick={() => onRemove(r)} aria-label={t('Remove {0}', r.name)}><Icon name="xmark" /></button>}
      </div>)}
    </div>
    {onAssign && <Button variant="primary" icon="plus" onClick={onAssign}>{levels?.plans === 'apply' ? t('Assign a routine') : t('Suggest a routine')}</Button>}
  </>
}

function Body({ d, onWeigh, onMeasure, levels }) {
  const bw = d.bodyweight, ms = d.measurements
  return <>
    {bw && <div className="tr-card">
      <div className="tr-card-t">{t('Body weight')}</div>
      {!bw.entries.length && <p className="tr-empty">{t('No weigh-ins yet.')}</p>}
      {bw.entries.length > 1 && <Spark points={bw.entries.slice(-60)} />}
      {bw.entries.slice(-8).reverse().map(e => <div key={e.d} className="tr-line">
        <span className="tr-line-t">{fmtDate(e.d)}{e._by && <span className="tr-badge">{t('from {0}', e._by.name)}</span>}</span>
        <span className="tr-line-v">{fmtNum(e.w)} {d.unit}</span>
      </div>)}
      {onWeigh && levels?.bodyweight !== 'view' && <div className="tr-wo-a"><Button size="sm" icon="scale" onClick={onWeigh}>{levels?.bodyweight === 'apply' ? t('Log a weigh-in') : t('Suggest a weigh-in')}</Button></div>}
    </div>}
    {ms && <div className="tr-card">
      <div className="tr-card-t">{t('Body measurements')}</div>
      {!ms.entries.length && <p className="tr-empty">{t('No check-ins yet.')}</p>}
      {ms.entries.slice(-5).reverse().map(e => <div key={e.d} className="tr-line">
        <span className="tr-line-t">{fmtDate(e.d)}</span>
        <span className="tr-line-v muted">{t('{0} values', Object.keys(e).filter(k => k !== 'd' && k !== '_by' && typeof e[k] === 'number').length)}</span>
      </div>)}
      {onMeasure && levels?.measurements !== 'view' && <div className="tr-wo-a"><Button size="sm" icon="ruler" onClick={onMeasure}>{levels?.measurements === 'apply' ? t('Log a check-in') : t('Suggest a check-in')}</Button></div>}
    </div>}
  </>
}

function Notes({ d }) {
  const days = Object.entries(d.notes?.days || {}).sort((a, b) => (a[0] < b[0] ? 1 : -1))
  if (!days.length) return <p className="tr-empty">{t('No notes in the last 90 days.')}</p>
  return <div className="tr-card">{days.map(([day, n]) => <div key={day} className="tr-line">
    <span className="tr-line-t">{fmtDate(day)}</span><span className="tr-line-v">{n.text || n.tag}</span>
  </div>)}</div>
}

function Activity({ d, suggestionId }) {
  const rows = [
    ...(d.changes || []).map(c => ({ at: c.at, icon: 'pencil', text: changeLines(c.summary, d.unit).join(', '), sub: c.undoneAt ? t('Undone by them') : t('Changed directly') })),
    ...(d.suggestions || []).map(s => ({ id: s.id, at: s.at, icon: 'lightbulb', text: changeLines(s.summary, d.unit).join(', '),
      sub: { open: t('Waiting for an answer'), accepted: t('Taken'), declined: t('Not taken'), expired: t('Lapsed') }[s.status] || s.status })),
  ].sort((a, b) => Number(!!suggestionId && b.id === suggestionId) - Number(!!suggestionId && a.id === suggestionId) || b.at - a.at)
  if (!rows.length) return <p className="tr-empty">{t('Nothing from you yet. Assign a routine or leave a comment.')}</p>
  return <div className="tr-card">{rows.map((r, i) => <div key={r.id || i} className="tr-line" data-agenda-suggestion={!!suggestionId && r.id === suggestionId || undefined}>
    <span className="tr-line-t"><Icon name={r.icon} className="tr-line-i" />{r.text}</span>
    <span className="tr-line-v muted">{r.sub} · {fmtDate(new Date(r.at).toISOString().slice(0, 10))}</span>
  </div>)}</div>
}

/**
 * `d` is a projection (GET /api/trainer/member). The handlers are optional:
 * without them the view is read-only.
 */
export default function TrainerMember({ d, onBack, onComment, onEdit, onLog, onAssign, onProgram, onWeigh, onMeasure, onRemoveRoutine, onDisconnect, onMore, more, pageError, onHistoryRange, onTabChange, renderPerformance, initialTab, planDate, sessionChanged, suggestionId, agenda }) {
  const shared = useMemo(() => new Set(d.shared || []), [d])
  const tabs = useMemo(() => [
    { value: 'overview', label: t('Overview') },
    renderPerformance && { value: 'performance', label: t('Performance') },
    shared.has('workouts') && { value: 'workouts', label: t('Workouts') },
    shared.has('plans') && { value: 'plan', label: t('Plan') },
    (shared.has('bodyweight') || shared.has('measurements')) && { value: 'body', label: t('Body') },
    shared.has('notes') && { value: 'notes', label: t('Notes') },
    { value: 'activity', label: t('You') },
  ].filter(Boolean), [shared, renderPerformance])
  const [tab, setTab] = useState(() => tabs.some(item => item.value === initialTab) ? initialTab : 'overview')
  useEffect(() => { if (!tabs.some(x => x.value === tab)) setTab('overview') }, [tabs])
  const reveal = useCoachReveal(tab === 'overview', d.member?.id + ':' + tab)
  const selectTab = value => { setTab(value); onTabChange?.(value) }
  const notShared = CATEGORY_IDS.filter(c => !shared.has(c))
  const levels = d.levels || {}
  const gym = (d.grants || []).find(g => g.gym)?.gym
  return <div className="tr-detail">
    <div className="tr-dh">
      {onBack && <button className="iconbtn tr-back" onClick={onBack} aria-label={t('Back')}><Icon name="chevronLeft" /></button>}
      <Avatar id={d.member?.id} name={d.member?.name} size={52} maySeePhoto={d.levels?.avatar === 'view'} />
      <div className="tr-dh-t">
        <h2>{d.member?.name}</h2>
        <div className="sub">{gym ? t('At {0}', gym.name) : t('Private client')}</div>
      </div>
      {onProgram && <Button className="tr-profile-action" variant="tinted" size="sm" onClick={onProgram}>{t('Open program')}</Button>}
    </div>
    {tabs.length > 1 && <Segmented className="tr-tabs" options={tabs} value={tab} onChange={selectTab} />}
    <div className="tr-pane" data-coach-reveal={reveal} key={tab}>
      {tab === 'overview' && <>
        <div className="trainer-profile-context">
          <div className="coach-mosaic-stack" data-coach-stack="profile-health">
          <div className="trainer-team-card coach-recovery-block" data-profile-recovery>
          <section className="trainer-profile-status" data-profile-status>
            <VantStatus metrics={d.coachStatus?.metrics || PRIVATE_STATUS} className="home-status-slot" />
            {d.coachStatus?.metrics?.readiness?.status === 'partial' && <p className="trainer-team-note">{t('Low-confidence readiness estimate')}</p>}
          </section>
          <ProfileHealth status={d.coachStatus} />
          </div>
          <ProfileAgenda key={d.member.id + ':' + agenda.from} {...agenda} member={d.member} shared={shared.has('plans')} levels={levels} />
          </div>
          <div className="coach-mosaic-stack" data-coach-stack="profile-performance">
          {renderPerformance && shared.has('plans')
            ? <ProfileAdherence key={d.member.id} athleteId={d.member.id} onOpen={() => selectTab('performance')} />
            : <section className="trainer-team-card" data-profile-adherence>
              <header className="trainer-panel-heading"><h3>{t('Plan and adherence')}</h3></header>
              <p className="trainer-team-note">{t('Adherence is unavailable.')}</p>
              {renderPerformance && <Button size="sm" variant="plain" onClick={() => selectTab('performance')}>{t('View adherence')}</Button>}
            </section>}
          </div>
        </div>
        <Overview d={d} />
      </>}
      {tab === 'performance' && renderPerformance?.()}
      {tab === 'workouts' && <Workouts d={d} onComment={onComment} onEdit={onEdit} onLog={onLog} onMore={onMore} more={more} levels={levels} pageError={pageError} onHistoryRange={onHistoryRange} />}
      {tab === 'plan' && d.plans && planDate && <p className="tr-agenda-context">{t('Calendar · {0}', fmtDate(planDate, true))}</p>}
      {tab === 'plan' && d.plans && sessionChanged && <p className="tr-agenda-context" role="status">{t('The exact session could not be verified. Here is the athlete’s plan.')}</p>}
      {tab === 'plan' && d.plans && <Plan d={d} onAssign={onAssign} onRemove={onRemoveRoutine} levels={levels} />}
      {tab === 'body' && <Body d={d} onWeigh={onWeigh} onMeasure={onMeasure} levels={levels} />}
      {tab === 'notes' && <Notes d={d} />}
      {tab === 'activity' && <Activity d={d} suggestionId={suggestionId} />}
      {tab === 'overview' && shared.has('nutrition') && <div className="tr-card"><div className="tr-card-t">{t('Nutrition')}</div>
        <p className="tr-empty">{d.nutrition?.status === 'ok' ? t('Linked. Numbers arrive with the next version of openNutrition.') : t('Shared, but no nutrition app is linked yet.')}</p></div>}
      {tab === 'overview' && shared.has('photos') && <TrainerPhotos photos={d.photos} memberId={d.member?.id} />}
    </div>
    {notShared.length > 0 && <p className="tr-foot">{t('Not shared: {0}. {1} decides.', notShared.map(categoryLabel).join(', '), d.member?.name || '')}</p>}
    {onDisconnect && <div className="tr-foot-a"><Button variant="plain" size="sm" icon="signOut" className="tr-danger" onClick={onDisconnect}>{t('Disconnect')}</Button></div>}
  </div>
}
export { TAB_CATS }
