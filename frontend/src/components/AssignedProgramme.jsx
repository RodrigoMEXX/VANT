import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { DAYS, fmtDate, isoOf, todayISO, weekDayOffset, weekStartOf } from '../lib/format.js'
import { dateLocale, t, tn } from '../lib/i18n.js'
import { assignedProgramme, assignedSessionsOn } from '../lib/supervised.js'
import { streakInfo } from '../lib/streak.js'
import { isOn } from '../lib/modules.js'
import { plannedDayPreviewSheet } from './StartSheets.jsx'
import { AssignedScheduleRequests } from './AssignedScheduleRequest.jsx'
import { StreakFlame } from './Streak.jsx'
import Icon from './Icon.jsx'
import { Button, Row } from './ui.jsx'

function useAssignedWeek(S) {
  const [offset, setOffset] = useState(0)
  const today = new Date()
  const start = new Date(today)
  start.setDate(today.getDate() - weekDayOffset(today.getDay(), weekStartOf(S)) + offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start)
    date.setDate(start.getDate() + i)
    const iso = isoOf(date)
    return { date, iso, sessions: assignedSessionsOn(S, iso) }
  })
  const thisWeek = offset === 0
  return {
    days, setOffset,
    title: thisWeek ? t('This week') : fmtDate(days[0].iso) + ' – ' + fmtDate(days[6].iso),
  }
}

function AssignedWeek({ week, today }) {
  return <div className="card">
    <div className="row between" style={{ marginBottom: 8 }}>
      <button type="button" className="iconbtn" onClick={() => week.setOffset(offset => offset - 1)} aria-label={t('Previous week')}><Icon name="chevronLeft" /></button>
      <div className="small muted">{week.title}</div>
      <button type="button" className="iconbtn" onClick={() => week.setOffset(offset => offset + 1)} aria-label={t('Next week')}><Icon name="chevronRight" /></button>
    </div>
    <div className="week">
      {week.days.map(({ date, iso, sessions }) => <button key={iso} type="button"
        className={'wday' + (iso === today ? ' today' : '')} disabled={!sessions.length}
        aria-current={iso === today ? 'date' : undefined} aria-haspopup={sessions.length ? 'dialog' : undefined}
        aria-label={fmtDate(iso, true) + ' · ' + tn('{0} workout', '{0} workouts', sessions.length)}
        onClick={() => plannedDayPreviewSheet(iso)}>
        <span className="lbl">{t(DAYS[date.getDay()])}</span><span className="num">{date.getDate()}</span>
        <span className="workout-dots" aria-hidden="true">{sessions.map(({ ids, done }) =>
          <span key={ids[0]} className={'dot ' + (done ? 'done' : 'plan')} />)}</span>
      </button>)}
    </div>
  </div>
}

function SessionRows({ sessions, iso }) {
  return <div className="list">{sessions.map(({ ids, routines, done }) =>
    <Row key={ids[0]} icon={done ? 'checkCircle' : 'dumbbell'} iconTint={done ? 'var(--green)' : 'var(--acc)'}
      title={routines[0].name} subtitle={done ? t('Completed') : undefined} accessory="chevron"
      onClick={() => plannedDayPreviewSheet(iso)} />)}</div>
}

export function AssignedHome() {
  const nav = useNavigate()
  const S = useStore(state => state.S)
  const user = useStore(state => state.user)
  const today = todayISO()
  const programme = assignedProgramme(S, today)
  const sessions = assignedSessionsOn(S, today)
  const week = useAssignedWeek(S)
  const streak = isOn(S, 'motivation') ? streakInfo(S, today) : null

  return <div className="narrow">
    <div className="hdr">
      <div><h1>{user ? t('Hi {0}', user.name) : 'VANT'}</h1><div className="sub">{new Date().toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
      <div className="home-header-actions">
        {streak && <button type="button" className="home-streak" aria-label={t('{0} week streak', streak.current)} onClick={() => nav('/stats')}>
          <span className="streak-flame-wrap" aria-hidden="true"><StreakFlame lit={streak.current > 0} /></span>
          <span>{streak.current}</span>
        </button>}
        <button type="button" className="iconbtn" data-tour="settings-gear" aria-label={t('Settings')} onClick={() => nav('/settings')}><Icon name="gear" /></button>
      </div>
    </div>
    <AssignedWeek week={week} today={today} />
    {S.active && <div className="card">
      <Button variant="primary" icon="play" onClick={() => nav('/workout')}>{t('Resume')} · {S.active.name}</Button>
    </div>}
    <section className="card">
      <h2 className="sec">{t('Today')}</h2>
      {sessions.length ? <SessionRows sessions={sessions} iso={today} />
        : <p className="muted">{programme ? t('Rest day') : t('Your coach has not assigned a programme yet.')}</p>}
    </section>
  </div>
}

export function AssignedPlan() {
  const S = useStore(state => state.S)
  const today = todayISO()
  const programme = assignedProgramme(S, today)
  const week = useAssignedWeek(S)

  return <div className="narrow plan">
    <div className="hdr"><div><h1>{t('My programme')}</h1>{programme && <div className="sub">{programme.programme.name}</div>}</div></div>
    {(programme || week.days.some(day => day.sessions.length)) ? <>
      <AssignedWeek today={today} week={week} />
      <section className="card">
        <h2 className="sec">{week.title}</h2>
        {week.days.some(day => day.sessions.length) ? week.days.filter(day => day.sessions.length).map(({ iso, sessions }) =>
          <div key={iso}>
            <h3 className="sec">{fmtDate(iso, true)}</h3>
            <SessionRows sessions={sessions} iso={iso} />
          </div>) : <p className="muted">{t('No workouts scheduled this week.')}</p>}
      </section>
    </> : <p className="card muted">{t('Your coach has not assigned a programme yet.')}</p>}
    <AssignedScheduleRequests />
  </div>
}
