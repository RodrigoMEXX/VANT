import { useTrainerMembers } from '../trainer/dashboard/useTrainerMembers.js'
import { useVisibleProjection } from '../trainer/dashboard/useVisibleProjection.js'
import TrainerPerformance from '../trainer/performance/TrainerPerformance.jsx'
import { agendaEntryLink, agendaEntryOrder, agendaMonday, agendaReturn, isUpcomingAgendaEntry, shiftAgendaDate, validAgendaDate } from '../trainer/dashboard/agenda-context.js'
import { DirectoryNavigation, isDirectoryProfile, isDirectoryReturn } from '../trainer/dashboard/directory-navigation.jsx'
// The trainer dashboard (docs/TRAINERS.md): the people who connected to me, what each of them
// shares, who needs a nudge, and one gym's whole picture for its gym lead. Only for sessions that
// train someone or lead a gym (config.trainers.roles); every number on it is a projection the
// server built from what each member chose to share, and it lives in this screen's memory only.
//
//   /trainer/athletes        directory
//   /trainer/athletes/:id    athlete profile
//   /trainer/athletes?gym=  gym directory
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, fmtDaysAgo, todayISO } from '../lib/format.js'
import { categoryLabel } from '../lib/sharing-api.js'
import {
  getOverview, getMember, getMemberHistory, getGym, sendOps, answerRequest, dropMember, setGymTrainer,
  sortMembers, trainerError, trainerRoles, showsDashboard,
} from '../lib/trainer-api.js'
import { confirmSheet } from '../sheets.jsx'
import { Section, Row, Button, SearchField, Segmented, Check, TextField, openSelectSheet } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { CoachMotionScope } from '../trainer/dashboard/CoachMotion.jsx'
import TrainerMember, { Avatar, FlagPill } from '../components/TrainerMember.jsx'
import { InviteSheet, GymCodeSheet, AssignSheet, CommentSheet, WeighSheet, WorkoutEditSheet, WorkoutAddSheet, MeasureSheet } from '../components/TrainerSheets.jsx'
import CoachScheduleRequests from '../trainer/CoachScheduleRequests.jsx'
function openAthleteProgram(navigate, athlete) {
  navigate(`/trainer/programs/assigned/${encodeURIComponent(athlete.member.id)}`, {
    state: { athlete },
  })
}

const directoryRowKey = row => JSON.stringify([row.member.id, row.grantId, row.gym?.id])

function clearTrainerSheets() {
  useUI.setState({ sheets: [] })
}

const SORTS = () => [{ value: 'attention', label: t('Needs you first') }, { value: 'last', label: t('Last workout') }, { value: 'streak', label: t('Streak') }, { value: 'name', label: t('Name') }]

function WeekCounts({ week }) {
  if (!week) return null
  return <span className="tr-week-counts">
    <span>{t('{0} recorded', week.done)}</span>
    <span>{t('{0} planned days', week.planned)}</span>
  </span>
}

function metaLine(s, today) {
  if (!s || !('lastWorkout' in s)) return s?.shares?.length ? t('Shares: {0}', s.shares.map(categoryLabel).join(', ')) : t('Shares nothing right now')
  const parts = [s.lastWorkout ? t('Trained {0}', fmtDaysAgo(s.lastWorkout, today)) : t('No workout yet')]
  if (s.streak) parts.push(t('{0} wk streak', s.streak))
  return parts.join(' · ')
}

function MemberRow({ m, today, selecting, picked, onPick, onOpen, showGym, compact }) {
  const hold = useRef(null)
  const start = () => { clearTimeout(hold.current); hold.current = setTimeout(() => { hold.current = 'fired'; onPick(m, true) }, 450) }
  const end = () => { if (hold.current !== 'fired') clearTimeout(hold.current) }
  useEffect(() => () => clearTimeout(hold.current), [])
  const click = () => {
    if (hold.current === 'fired') { hold.current = null; return }
    if (selecting) onPick(m); else onOpen(m)
  }
  return <div className={'tr-row' + (m.paused ? ' paused' : '')}>
    {selecting && <Check checked={picked} onChange={() => onPick(m)} label={t('Select {0}', m.member.name)} />}
    <button type="button" className="tr-row-b" data-member-id={m.member.id} data-directory-link={directoryRowKey(m)}
      onClick={click} onPointerDown={start} onPointerUp={end} onPointerLeave={end}
      onPointerCancel={end} onContextMenu={e => { e.preventDefault(); onPick(m, true) }}>
      <Avatar id={m.member.id} name={m.member.name} size={compact ? 32 : 40} maySeePhoto={!m.paused && m.levels?.avatar === 'view'} />
      <span className="tr-row-m">
        <span className="tr-row-t">{m.member.name}</span>
        <span className="tr-row-s">{compact ? t('Discipline unavailable')
          : m.paused ? t('Paused for now. Nothing is shared while it is.') : metaLine(m.summary, today)}{showGym ? ' · ' + (m.gym ? m.gym.name : t('Private client')) : ''}</span>
        {!compact && !m.paused && <MemberFlags m={m} />}
      </span>
      {!compact && !m.paused && <WeekCounts week={m.summary?.week} />}
      {!compact && !selecting && <Icon name="chevronRight" className="tr-row-c" />}
    </button>
  </div>
}

function MemberFlags({ m }) {
  const flags = m.summary?.flags || []
  if (!flags.length) return null
  return <span className="tr-flags">
    {flags.slice(0, 2).map(f => <FlagPill key={f.kind} f={f} exNames={m.exNames} unit={m.summary?.unit} />)}
    {flags.length > 2 && <span className="tr-pill more">+{flags.length - 2}</span>}
  </span>
}

function DirectoryRows({ shown, list, from, selecting, selected, pick, open, mixed, today }) {
  const nav = useNavigate()
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1050px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1050px)')
    const update = event => setDesktop(event.matches)
    setDesktop(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const to = shiftAgendaDate(from, 6)
  const nextByMember = useMemo(() => {
    const next = new Map()
    const agenda = Array.isArray(list?.agenda) ? list.agenda : []
    for (const item of agenda) {
      if (!validAgendaDate(item.date) || item.date < from || item.date > to || !isUpcomingAgendaEntry(item)) continue
      const previous = next.get(item.memberId)
      if (!previous || agendaEntryOrder(item, previous) < 0) next.set(item.memberId, item)
    }
    return next
  }, [list, from, to])
  const unavailable = t('Unavailable')
  const rows = shown.map(m => {
    const canSeePlan = !m.paused && !!m.levels?.plans && m.levels.plans !== 'off'
    const next = canSeePlan ? nextByMember.get(m.member.id) : null
    const identity = <MemberRow m={m} today={today} compact={desktop} selecting={selecting}
      picked={selected.includes(m.member.id)} showGym={mixed} onPick={pick} onOpen={open} />
    const program = !selecting && canSeePlan && <Button size="xs" variant={desktop ? 'plain' : undefined}
      onClick={() => openAthleteProgram(nav, m)} aria-label={t('Open program for {0}', m.member.name)}>{t('Open program')}</Button>
    if (!desktop) return <li className="tr-athlete-row" key={directoryRowKey(m)}>{identity}{program}</li>
    return <tr className="tr-athlete-row" key={directoryRowKey(m)}>
      <th scope="row">{identity}</th>
      <td className="tr-directory-unavailable">{unavailable}</td>
      <td>{m.paused ? <span className="tr-directory-unavailable">{t('Paused for now')}</span> : <>
        <MemberFlags m={m} />
        <span className="tr-directory-meta">{metaLine(m.summary, today)}</span>
      </>}</td>
      <td className="tr-directory-unavailable">{unavailable}</td>
      <td>{next ? <Link to={agendaEntryLink(next, { from: 'calendar', athlete: m.member.id, week: next.date })}>
        <strong>{next.name || t('Session')}</strong>
        <time className="tr-directory-meta" dateTime={next.date}>{fmtDate(next.date, true)}</time>
      </Link> : <span className="tr-directory-unavailable">{canSeePlan && Array.isArray(list?.agenda)
        ? t('No upcoming session confirmed in the shared 7-day agenda') : unavailable}</span>}</td>
      <td>{program}</td>
    </tr>
  })
  if (!rows.length) return null
  return desktop ? <div className="tr-directory-table tr-rows">
    <table aria-label={t('Athletes')}>
      <thead><tr>{[t('Athlete'), t('Athlete readiness'), t('Follow-up'), t('Adherence · 7 days'), t('Next session'), t('Actions')].map(label =>
        <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows}</tbody>
    </table>
  </div> : <ul className="tr-rows tr-directory-mobile" aria-label={t('Athletes')}>{rows}</ul>
}

function Requests({ overview, reload }) {
  const toast = useUI(s => s.toast)
  const reqs = overview?.requests || []
  if (!reqs.length) return null
  const answer = (r, yes) => answerRequest(r.id, yes).then(() => { toast(yes ? t('{0} is connected', r.member.name) : t('Turned down. They will not be told why.')); reload() }).catch(e => toast(trainerError(e)))
  return <Section title={t('Want to connect')} footer={t('Confirming lets you see what they ticked. Nothing else.')}>
    {reqs.map(r => <div key={r.id} className="lrow tr-req">
      <Avatar id={r.member.id} name={r.member.name} size={34} />
      <span className="lrow-m"><span className="lrow-t">{r.member.name}</span>
        <span className="lrow-s">{Object.entries(r.scopes || {}).filter(([, v]) => v !== 'off').map(([k]) => categoryLabel(k)).join(', ')}</span></span>
      <Button size="xs" variant="tinted" onClick={() => answer(r, true)}>{t('Confirm')}</Button>
      <Button size="xs" variant="plain" className="dim" onClick={() => answer(r, false)}>{t('Not now')}</Button>
    </div>)}
  </Section>
}

function MemberList({ list, overview, reload, onScheduleChanged, selected, setSelected, openMember, filters, setFilters, status, agendaFrom }) {
  const openSheet = useUI(s => s.openSheet)
  const { query, sort, filter } = filters
  const setQuery = query => setFilters({ query })
  const setSort = sort => setFilters({ sort })
  const setFilter = filter => setFilters({ filter })
  const open = member => openMember(member, { q: query, sort: sort === 'attention' ? '' : sort, filter: filter === 'all' ? '' : filter })
  const [selecting, setSelecting] = useState(false)
  const today = list?.today || todayISO()
  const shown = useMemo(() => sortMembers(list?.members || [], sort, query, filter), [list, sort, query, filter])
  const pick = (m, enter) => {
    if (enter && !selecting) setSelecting(true)
    setSelected(s => (s.includes(m.member.id) ? s.filter(x => x !== m.member.id) : [...s, m.member.id]))
  }
  const stop = () => { setSelecting(false); setSelected([]) }
  const chosen = (list?.members || []).filter(m => selected.includes(m.member.id))
  const assign = () => openSheet(close => <AssignSheet members={chosen} close={close} done={() => { stop(); reload() }} />)
  const invite = () => openSheet(close => <InviteSheet overview={overview} close={close} />)
  const n = list?.members?.length || 0
  const mixed = new Set((list?.members || []).map(m => m.gym?.id || '')).size > 1
  return <div className="tr-list">
    <div className="hdr">
      <div><h1>{t('Athletes')}</h1>{list && <div className="sub">{t('{0} linked athletes', n)}</div>}</div>
      <div className="hdr-actions">
        {n > 0 && <Button size="sm" variant="plain" onClick={selecting ? stop : () => setSelecting(true)}>{selecting ? t('Done') : t('Select')}</Button>}
        {n > 0 && status === 'ready' && <button className="iconbtn" onClick={invite} aria-label={t('Connect a member')}><Icon name="qr" /></button>}
      </div>
    </div>
    {n > 0 && <>
      <SearchField value={query} onChange={event => setQuery(event.target.value)} onClear={() => setQuery('')} placeholder={t('Search members')} aria-label={t('Search members')} />
      <div className="tr-controls">
        <div className="tr-chips" role="group" aria-label={t('Filter')}>
          {[{ value: 'all', label: t('All') }, { value: 'attention', label: t('Needs you') }, { value: 'unshared', label: t('No shared data') }, { value: 'pr', label: t('PRs') }, { value: 'inactive', label: t('Quiet') }].map(o =>
            <button key={o.value} className={'chip nocap' + (filter === o.value ? ' on' : '')} aria-pressed={filter === o.value} onClick={() => setFilter(o.value)}>{o.label}</button>)}
        </div>
        <button className="iconbtn tr-sort" aria-label={t('Sort: {0}', SORTS().find(o => o.value === sort)?.label)} aria-haspopup="dialog"
          onClick={() => openSelectSheet({ title: t('Sort'), value: sort, options: SORTS(), onChange: setSort })}><Icon name="chevronsUpDown" /></button>
      </div>
    </>}
    {status === 'loading' && <p className="muted small tr-pad" role="status">{t('Loading…')}</p>}
    {(status === 'error' || status === 'unauthorized') && <div className="tr-pad"><p role="alert">{t('Could not load athletes.')}</p>
      <Button size="sm" onClick={reload}>{t('Retry')}</Button></div>}
    {status === 'ready' && !n && <div className="tr-hello">
      <strong>{t('Nobody connected yet')}</strong>
      <p>{t('Make a code, they scan it, they choose what you see. That is the whole handshake.')}</p>
      <Button variant="primary" onClick={invite}>{t('Connect a member')}</Button>
    </div>}
    {status === 'ready' && n > 0 && !shown.length && <div className="tr-empty">{t('Nobody here with that. Try another filter.')}
      <Button size="sm" variant="plain" onClick={() => setFilters({ query: '', filter: 'all' })}>{t('Clear filters')}</Button>
    </div>}
    <DirectoryRows shown={shown} list={list} from={agendaFrom} selecting={selecting} selected={selected}
      pick={pick} open={open} mixed={mixed} today={today} />
    {selecting && <div className="tr-bulk" role="toolbar" aria-label={t('Selected members')}>
      <span>{t('{0} selected', chosen.length)}</span>
      <Button variant="primary" size="sm" icon="dumbbell" disabled={!chosen.length} onClick={assign}>{t('Assign a routine')}</Button>
    </div>}
    {status === 'ready' && <Requests overview={overview} reload={reload} />}
    {status === 'ready' && <CoachScheduleRequests members={list?.members || []} compact onChanged={onScheduleChanged} />}
  </div>
}

// The gym lead's view: the gym's trainers and every member who joined, with what each lets the lead see.
function GymView({ gymId, openMember, ownerId, intervalMs }) {
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const [who, setWho] = useState('')
  const [trainer, setTrainer] = useState('all')
  const [add, setAdd] = useState('')
  const { result, retry: load } = useVisibleProjection(gymId, async signal => {
    const data = await getGym(gymId, signal)
    if (data?.gym?.id !== gymId || !Array.isArray(data.members) || !Array.isArray(data.trainers)) throw new Error()
    return data
  }, { onInvalidate: clearTrainerSheets, ownerId, intervalMs })
  if (!result || result.status === 'loading') return <p className="muted small tr-pad" role="status">{t('Loading…')}</p>
  if (result.status !== 'ready') return <div className="tr-pad"><p role="alert">{trainerError(result.error)}</p><Button size="sm" onClick={load}>{t('Retry')}</Button></div>
  const g = result.data
  const today = g.today || todayISO()
  const members = g.members.filter(m => (trainer === 'all' || (trainer === 'none' ? !m.trainers.length : m.trainers.some(x => x.id === trainer)))
    && (!who.trim() || m.member.name.toLowerCase().includes(who.trim().toLowerCase())))
  const addTrainer = () => setGymTrainer(gymId, add.trim(), true).then(r => { toast(t('{0} trains here now', r.trainer.name)); setAdd(''); load() }).catch(e => toast(trainerError(e)))
  const remove = tr => confirmSheet({
    title: t('Take {0} off {1}?', tr.name, g.gym.name),
    message: t('Their members here pause at once and get 30 days to keep training with them privately.'),
    confirmText: t('Remove'), danger: true,
    onConfirm: () => setGymTrainer(gymId, tr.id, false).then(() => { toast(t('Done')); load() }).catch(e => toast(trainerError(e))),
  })
  return <div className="tr-list">
    <div className="hdr">
      <div><h1>{g.gym.name}</h1><div className="sub">{t('Members: {0} · Trainers: {1}', g.members.length, g.trainers.length)}</div></div>
      <div className="hdr-actions"><button className="iconbtn" onClick={() => openSheet(close => <GymCodeSheet gym={g.gym} close={close} />)} aria-label={t('Gym join code')}><Icon name="qr" /></button></div>
    </div>
    {g.members.length > 0 && <SearchField value={who} onChange={event => setWho(event.target.value)} onClear={() => setWho('')} placeholder={t('Search members')} aria-label={t('Search members')} />}
    {g.members.length > 0 && g.trainers.length > 0 && <div className="tr-chips" role="group" aria-label={t('Filter by trainer')}>
      {[{ id: 'all', name: t('All') }, ...g.trainers, { id: 'none', name: t('No trainer') }].map(x =>
        <button key={x.id} className={'chip nocap' + (trainer === x.id ? ' on' : '')} aria-pressed={trainer === x.id} onClick={() => setTrainer(x.id)}>{x.name}</button>)}
    </div>}
    <div className="tr-rows">
      {members.map(m => <div key={m.member.id} className="tr-row">
        <button className="tr-row-b" disabled={!m.sharesWithLead} onClick={() => openMember({ member: m.member })}>
          <Avatar id={m.member.id} name={m.member.name} maySeePhoto={!m.paused && m.levels?.avatar === 'view'} />
          <span className="tr-row-m">
            <span className="tr-row-t">{m.member.name}</span>
            <span className="tr-row-s">{[m.trainers.map(x => x.name).join(', ') || t('No trainer'), m.sharesWithLead ? metaLine(m.summary, today) : t('Shares nothing with you')].join(' · ')}</span>
            {m.sharesWithLead && (m.summary?.flags || []).length > 0 && <span className="tr-flags">{m.summary.flags.map(f => <FlagPill key={f.kind} f={f} unit={m.summary?.unit} />)}</span>}
          </span>
          {m.sharesWithLead && <Icon name="chevronRight" className="tr-row-c" />}
        </button>
      </div>)}
    </div>
    {!members.length && <div className="tr-empty" role="status">
      {g.members.length ? t('Nobody here with that. Try another filter.') : t('Nobody joined yet. The join code is up top.')}
      {g.members.length > 0 && <Button size="sm" variant="plain" onClick={() => { setWho(''); setTrainer('all') }}>{t('Clear filters')}</Button>}
    </div>}
    <details className="tr-schedule-requests">
      <summary>{t('Trainers')} ({g.trainers.length})</summary>
      <Section footer={t('Add a trainer by the account id from their Settings. Members still decide what each trainer sees.')}>
        {g.trainers.map(tr => <Row key={tr.id} icon="personCircle" iconTint="var(--acc)" title={tr.name} subtitle={t('Members: {0}', tr.members)}>
          <Button size="xs" variant="plain" className="tr-danger" onClick={() => remove(tr)}>{t('Remove')}</Button>
        </Row>)}
        <div className="tr-add">
          <TextField value={add} onChange={e => setAdd(e.target.value)} placeholder={t('Account id')} aria-label={t('Account id')} autoCapitalize="off" spellCheck={false} />
          <Button size="sm" variant="tinted" disabled={!add.trim()} onClick={addTrainer}>{t('Add')}</Button>
        </div>
      </Section>
    </details>
  </div>
}

// The exercises a member did lately, newest first: the quick picks when logging a workout for them.
const recentIds = d => [...new Set((d.workouts?.list || []).flatMap(w => w.entries.map(e => String(e.id))))]

function Detail({ id, ownerId, onBack, reloadList, initialTab, planDate, sessionChanged, suggestionId, historyFrom, historyTo, onHistoryRange, reportAthletes, reportGymId, agenda }) {
  const toast = useUI(s => s.toast)
  const openSheet = useUI(s => s.openSheet)
  const nav = useNavigate()
  const [page, setPage] = useState(null)
  const [pageError, setPageError] = useState(null)
  const [more, setMore] = useState(false)
  const [activeTab, setActiveTab] = useState(initialTab)
  const [agendaSelection, setAgendaSelection] = useState('')
  const paging = useRef(null)
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const clearPage = () => {
    paging.current?.abort()
    paging.current = null
    setPage(null)
    setPageError(null)
    setMore(false)
  }
  useEffect(() => () => paging.current?.abort(), [])
  const { result, retry: load } = useVisibleProjection(id, async signal => {
    const data = await getMemberHistory(id, { from: historyFrom, to: historyTo, timeZone }, signal)
    if (data?.member?.id !== id || !Array.isArray(data.shared) || !data.levels ||
      typeof data.levels !== 'object' || Array.isArray(data.levels) ||
      !data.shared.every(category => ['view', 'suggest', 'apply'].includes(data.levels[category]))) {
      throw new Error()
    }
    return data
  }, {
    ownerId, budget: 'detail',
    onInvalidate: () => { clearPage(); clearTrainerSheets() },
    onReplace: (previous, fresh) => {
      clearPage()
      if (previous && (previous.shared.some(category => !fresh.shared.includes(category)) ||
        Object.entries(previous.levels).some(([category, level]) => fresh.levels[category] !== level))) clearTrainerSheets()
    },
  })
  const currentPage = page?.result === result ? page : null
  const d = currentPage?.data ? { ...currentPage.data, coachStatus: result?.data?.coachStatus } : result?.data
  const err = currentPage?.error || (result?.error && trainerError(result.error))
  const backButton = onBack && <button className="iconbtn tr-back" onClick={onBack} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
  if (err) return <div className="tr-detail">{backButton}<p className="tr-empty" role="alert">{err}</p>
    <Button onClick={load}>{t('Retry')}</Button>{onBack && <Button onClick={onBack}>{t('Back')}</Button>}</div>
  if (!d) return <div className="tr-detail">{backButton}<p role="status" className="muted small tr-pad">{t('Loading…')}</p></div>
  const member = d.member
  const mine = (d.grants || []).find(g => g.kind === 'trainer' && !g.paused)
  const levels = d.levels || {}
  const asMember = { member, levels }
  const writable = c => levels[c] === 'suggest' || levels[c] === 'apply'
  const older = async () => {
    const cursor = d.history?.nextCursor
    const before = d.workouts?.next
    if (paging.current || (!cursor && !before)) return
    const controller = new AbortController()
    paging.current = controller
    setPageError(null)
    setMore(true)
    try {
      const next = cursor
        ? await getMemberHistory(id, { from: historyFrom, to: historyTo, timeZone, cursor }, controller.signal)
        : await getMember(id, before, controller.signal)
      if (controller.signal.aborted) return
      if ((cursor && (next.history?.athleteId !== id || !next.workouts)) || (!cursor &&
          (d.levels?.notes !== next.levels?.notes || !next.workouts))) {
        load()
        return
      }
      const mergeBy = (left, right, key) =>
        [...new Map([...(left || []), ...(right || [])].map(value => [key(value), value])).values()]
      setPage({ result, data: {
        ...(cursor ? d : next),
        history: next.history,
        customEx: mergeBy(d.customEx, next.customEx, value => value.id),
        comments: mergeBy(d.comments, next.comments, value => value.id),
        workouts: { ...next.workouts, list: mergeBy(d.workouts.list, next.workouts.list, row => row.historyKey ?? row.id) },
      } })
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.data?.code === 'stale-history-cursor') {
        clearTrainerSheets()
        setPage({ result, error: t('The history query changed. Reload it to see the current results.') })
      } else if ([401, 403, 404].includes(error.status)) {
        clearTrainerSheets()
        setPage({ result, error: trainerError(error) })
      } else {
        setPageError(trainerError(error))
      }
    } finally {
      if (paging.current === controller) {
        paging.current = null
        if (!controller.signal.aborted) setMore(false)
      }
    }
  }
  const removeRoutine = r => confirmSheet({
    title: t('Remove {0}?', r.name), message: levels.plans === 'apply' ? t('{0} can undo it from their side.', member.name) : t('{0} gets it as a suggestion.', member.name),
    confirmText: t('Remove'), danger: true,
    onConfirm: () => sendOps(member.id, [{ op: 'routine.remove', id: r.id }]).then(x => { toast(x.applied ? t('Removed') : t('Sent. {0} decides.', member.name)); load() }).catch(e => toast(trainerError(e))),
  })
  const disconnect = () => confirmSheet({
    title: t('Disconnect {0}?', member.name), message: t('You stop seeing anything at once. What you assigned stays theirs.'),
    confirmText: t('Disconnect'), danger: true,
    onConfirm: () => dropMember(mine.id).then(() => { toast(t('Disconnected')); reloadList(); nav('/trainer', { replace: true }) }).catch(e => toast(trainerError(e))),
  })
  return <TrainerMember d={d} onBack={onBack} more={more} pageError={pageError} initialTab={activeTab} onTabChange={setActiveTab} agenda={{ ...agenda, selectedDate: agendaSelection, onSelectDate: setAgendaSelection }}
    onHistoryRange={d.history ? onHistoryRange : undefined}
    renderPerformance={levels.workouts && levels.workouts !== 'off' && levels.metrics && levels.metrics !== 'off'
      ? () => <TrainerPerformance athleteId={id} athlete={member} reportAthletes={reportAthletes}
        reportGymId={reportGymId} showAdherence={d.shared.includes('plans')} onInspect={onHistoryRange} /> : undefined} planDate={planDate} sessionChanged={sessionChanged} suggestionId={suggestionId}
    onProgram={mine && levels.plans && levels.plans !== 'off' ? () => openAthleteProgram(nav, asMember) : null}
    onMore={older}
    onComment={levels.workouts && levels.workouts !== 'off' && mine ? w => openSheet(close => <CommentSheet member={member} workout={w} close={close} done={load} />) : null}
    onAssign={writable('plans') && mine ? () => openSheet(close => <AssignSheet members={[asMember]} close={close} done={load} />) : null}
    onWeigh={writable('bodyweight') && mine ? () => openSheet(close => <WeighSheet member={member} unit={d.unit} level={levels.bodyweight} close={close} done={load} />) : null}
    onEdit={writable('workouts') && mine ? w => openSheet(close => <WorkoutEditSheet member={member} workout={w} customEx={d.customEx} unit={d.unit} level={levels.workouts} close={close} done={load} />) : null}
    onLog={writable('workouts') && mine ? () => openSheet(close => <WorkoutAddSheet member={member} recent={recentIds(d)} customEx={d.customEx} unit={d.unit} level={levels.workouts} close={close} done={load} />) : null}
    onMeasure={writable('measurements') && mine ? () => openSheet(close => <MeasureSheet member={member} level={levels.measurements} close={close} done={load} />) : null}
    onRemoveRoutine={writable('plans') && mine ? removeRoutine : null}
    onDisconnect={mine ? disconnect : null} />
}

export default function TrainerPage() {
  const config = useStore(s => s.config)
  const userId = useStore(s => s.user?.id)
  if (!config || !userId) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!showsDashboard(config)) return <Navigate to="/home" replace />
  return <Dashboard key={userId} config={config} ownerId={userId} />
}

function Dashboard({ config, ownerId }) {
  const roles = trainerRoles(config)
  const nav = useNavigate()
  const loc = useLocation()
  const { id } = useParams()
  const search = new URLSearchParams(loc.search)
  const gymParam = search.get('gym')
  const [directoryState, setDirectoryState] = useState(null)
  const directoryRoot = useRef(null)
  const navigation = useContext(DirectoryNavigation)
  const active = navigation && navigation.location.key === loc.key && navigation.location.pathname === loc.pathname
  const pending = active ? navigation.pending : null
  const trip = pending?.current
  const fromDirectory = !!trip && isDirectoryProfile(loc, trip)
  const returning = !id && trip && isDirectoryReturn(loc, trip) ? trip : null
  const filters = directoryState?.key === loc.key && directoryState
    ? directoryState.filters
    : returning?.filters || {
      query: search.get('q') || '',
      sort: SORTS().some(item => item.value === search.get('sort')) ? search.get('sort') : 'attention',
      filter: ['attention', 'unshared', 'pr', 'inactive'].includes(search.get('filter')) ? search.get('filter') : 'all',
    }
  const setFilters = patch => setDirectoryState({ key: loc.key, filters: { ...filters, ...patch } })
  const [selected, setSelected] = useState([])
  const date = search.get('date')
  const planDate = validAgendaDate(date) ? date : undefined
  const today = todayISO()
  const agendaFrom = id ? agendaMonday(planDate || today) : today
  const rosterFrom = roles.trainer && (id || !gymParam) ? agendaFrom : null
  // The lead-only default gym mounts from the roster. Allow for a gym remount after a roster expiry.
  const intervalMs = !roles.trainer && !id && !gymParam ? 180_000 : undefined
  const { view: roster, retry: loadRoster, refreshSilently: refreshRoster } = useTrainerMembers(ownerId, rosterFrom, rosterFrom && shiftAgendaDate(rosterFrom, 6), {
    intervalMs,
    onInvalidate: () => { if (!id) clearTrainerSheets() },
    onReplace: (previous, fresh) => {
      if (!id && previous?.members.some(row => {
        const link = fresh.members.find(item => directoryRowKey(item) === directoryRowKey(row))
        return !link || link.paused !== row.paused ||
          Object.entries(row.levels).some(([category, level]) => link.levels[category] !== level)
      })) clearTrainerSheets()
    },
  })
  const list = roster.data
  const rosterStatus = roster.status
  useLayoutEffect(() => {
    if (!returning || rosterStatus !== 'ready' || pending.current !== returning) return
    pending.current = null
    setDirectoryState({ key: loc.key, filters: returning.filters })
    const buttons = directoryRoot.current?.querySelectorAll('.tr-athlete-row button[data-directory-link]')
    Array.from(buttons || []).find(button => button.dataset.directoryLink === returning.linkKey)?.focus()
  }, [loc.key, pending, returning, rosterStatus])
  const { result: overview, retry: loadOverview } = useVisibleProjection(
    roles.trainer && !id && !gymParam ? ownerId : null, getOverview, { ownerId, poll: false })
  const load = () => { loadRoster(); loadOverview() }
  const gyms = list?.leads || []
  const view = gymParam || (!roles.trainer && gyms[0]?.id) || 'mine'
  const directory = new URLSearchParams()
  for (const key of ['gym', 'filter', 'q', 'sort']) {
    if (search.has(key) && (key === 'gym' || !loc.state?.directoryEntry)) directory.set(key, search.get(key))
  }
  const fromAgenda = agendaReturn(search)
  const back = () => {
    const target = fromAgenda || `/trainer/athletes${directory.size ? `?${directory}` : ''}`
    const state = !fromAgenda && fromDirectory && trip.memberId === id ? loc.state : undefined
    nav(target, { state })
  }
  const open = (member, context) => {
    const query = new URLSearchParams(directory)
    for (const [key, value] of Object.entries(context || {})) {
      if (value) query.set(key, value)
      else query.delete(key)
    }
    const suffix = query.size ? `?${query}` : ''
    const memberId = member.member.id
    const profilePath = `/trainer/athletes/${encodeURIComponent(memberId)}`
    if (pending && active && context) {
      pending.current = { memberId, linkKey: directoryRowKey(member), profilePath,
        directoryPath: loc.pathname, directoryKey: loc.key, filters }
      const gym = directory.get('gym')
      nav(profilePath + (gym ? '?' + new URLSearchParams({ gym }) : ''), { state: { directoryEntry: loc.key } })
      return
    }
    nav(profilePath + suffix)
  }
  const switchOpts = (roles.trainer ? 1 : 0) + gyms.length
  const switcher = switchOpts > 1 && <Segmented className="tr-switch" value={view} onChange={v => nav(v === 'mine' ? '/trainer/athletes' : `/trainer/athletes?gym=${v}`, { replace: true })}
    options={[...(roles.trainer ? [{ value: 'mine', label: t('My members') }] : []), ...gyms.map(g => ({ value: g.id, label: g.name }))]} />
  let left
  if (view !== 'mine') left = <GymView key={view} gymId={view} openMember={open} ownerId={ownerId} intervalMs={intervalMs} />
  else if (roles.trainer) left = <MemberList list={list} overview={overview?.data} reload={load} onScheduleChanged={refreshRoster} selected={selected} setSelected={setSelected}
    openMember={open} filters={filters} setFilters={setFilters} status={rosterStatus} agendaFrom={agendaFrom} />
  else left = <div className="tr-pad">
    <h1>{t('Athletes')}</h1>
    {rosterStatus === 'loading' && <p role="status">{t('Loading…')}</p>}
    {rosterStatus === 'ready' && <p>{t('No gyms yet.')}</p>}
    {['error', 'unauthorized'].includes(rosterStatus) && <><p role="alert">{t('Could not load athletes.')}</p><Button size="sm" onClick={load}>{t('Retry')}</Button></>}
  </div>
  const historyFrom = search.get('historyFrom') || ''
  const historyTo = search.get('historyTo') || ''
  const selectHistoryRange = (from, to) => {
    const next = new URLSearchParams(search)
    next.set('tab', 'workouts')
    for (const [key, value] of [['historyFrom', from], ['historyTo', to]]) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    nav({ pathname: loc.pathname, search: '?' + next }, fromDirectory ? { state: loc.state } : undefined)
  }
  const reportAthletes = (list?.members || []).filter(row => !row.paused && row.levels?.workouts &&
    row.levels.workouts !== 'off' && row.levels?.metrics && row.levels.metrics !== 'off').map(row => row.member)
  const detail = id && <Detail key={id + loc.search} id={id} ownerId={ownerId} onBack={back} reloadList={load}
    initialTab={search.get('tab')} planDate={planDate} reportAthletes={reportAthletes}
    agenda={{ roster: list, status: rosterStatus, from: agendaFrom, today: list?.today || today, date: planDate, retry: load }}
    reportGymId={gyms.some(gym => gym.id === view) ? view : undefined}
    historyFrom={historyFrom} historyTo={historyTo} onHistoryRange={selectHistoryRange} sessionChanged={search.has('sessionChanged')} suggestionId={search.get('suggestion')} />
  if (id) return <main className="tr-dash trainer-profile"><CoachMotionScope key={id + loc.search}>{detail}</CoachMotionScope></main>
  return <main className="tr-dash trainer-directory" ref={directoryRoot}>
    {switcher}{left}
  </main>
}
