import TrainerSession from './calendar/TrainerSession.jsx'
import { agendaReturn } from './dashboard/agenda-context.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import BrandLogo from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'
import { DEFAULT_ACCENT, NEW_ACCENT } from '../lib/accent.js'
import { t } from '../lib/i18n.js'
import { useMemberAccess } from './use-member-access.js'
import { discardScheduleDraft } from './programs/schedule-drafts.js'
import { showsDashboard } from '../lib/trainer-api.js'
import { useStore } from '../store/useStore.js'
import TrainerPageHeader from './TrainerPageHeader.jsx'
import TrainerHome, { TrainerSection } from './TrainerHome.jsx'
import ProgramList from './programs/ProgramList.jsx'
import { useUI } from '../store/useUI.js'
import AthleteProgramSheet from './programs/AthleteProgramSheet.jsx'
import AssignedPlanEditor from './programs/AssignedPlanEditor.jsx'
import ProgramEditor from './programs/ProgramEditor.jsx'
import TrainerCalendar from './calendar/TrainerCalendar.jsx'
import Library from '../views/Library.jsx'
import { hasOfflineTrainerDrafts } from './workspace.js'
import './trainer.css'

const NAV = [
  ['/trainer/home', 'Team', 'house'],
  ['/trainer/athletes', 'Athletes', 'person'],
  ['/trainer/programs', 'Programs', 'clipboard'],
  ['/trainer/calendar', 'Calendar', 'calendar'],
  ['/trainer/library', 'Library', 'dumbbell'],
  ['/trainer/settings', 'Settings', 'gear'],
]

const SIDEBAR_PREFERENCE = 'vant:trainer-sidebar-collapsed'

function readSidebarPreference() {
  try { return window.localStorage.getItem(SIDEBAR_PREFERENCE) === '1' } catch { return false }
}

function NavItem({ item: [to, label, icon], onClick }) {
  return <NavLink to={to} onClick={onClick}><Icon name={icon} /><span>{t(label)}</span></NavLink>
}

function MoreNavigation({ items, onClose, onSwitchWorkspace }) {
  const panel = useRef(null)
  useEffect(() => {
    const dialog = panel.current
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    dialog.querySelector('a, button')?.focus()
    return () => { if (dialog.open && typeof dialog.close === 'function') dialog.close() }
  }, [])

  return <dialog ref={panel} id="trainer-more" className="trainer-more" aria-labelledby="trainer-more-title"
    onCancel={event => { event.preventDefault(); onClose(true) }}
    onClick={event => { if (event.target === event.currentTarget) onClose(true) }}>
    <div className="trainer-more-content">
      <header><h2 id="trainer-more-title">{t('More')}</h2>
        <button type="button" className="iconbtn" aria-label={t('Close')} onClick={() => onClose(true)}><Icon name="xmark" /></button>
      </header>
      <nav aria-label={t('More')}>{items.map(item => <NavItem key={item[0]} item={item} onClick={() => onClose(false)} />)}</nav>
      <button type="button" className="trainer-workspace-switch" onClick={onSwitchWorkspace}><Icon name="swap" />{t('Athlete workspace')}</button>
    </div>
  </dialog>
}

export default function TrainerShell() {
  const config = useStore(state => state.config)
  const usesProfileAccent = useStore(({ S }) => !!S.edited?.accent
    || !!S.accent && S.accent !== DEFAULT_ACCENT && S.accent !== NEW_ACCENT)
  const update = useStore(state => state.update)
  const user = useStore(state => state.user)
  const sync = useStore(state => state.sync)
  const programs = useStore(state => state.S.trainerPrograms)
  const refreshConfig = useStore(state => state.refreshConfig)
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarPreference)
  const sidebarTrigger = useRef(null)
  const restoreSidebarFocus = useRef(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreTrigger = useRef(null)
  useLayoutEffect(() => {
    if (!restoreSidebarFocus.current) return
    restoreSidebarFocus.current = false
    sidebarTrigger.current?.focus({ preventScroll: true })
  }, [sidebarCollapsed])
  useEffect(() => {
    const desktop = window.matchMedia?.('(min-width: 900px)')
    const syncViewport = event => { if (event.matches) setMoreOpen(false) }
    desktop?.addEventListener?.('change', syncViewport)
    return () => desktop?.removeEventListener?.('change', syncViewport)
  }, [])
  const closeMore = useCallback(restoreFocus => {
    setMoreOpen(false)
    if (restoreFocus) requestAnimationFrame(() => moreTrigger.current?.focus())
  }, [])

  useEffect(() => {
    if (!user || !refreshConfig) return
    const refresh = () => { refreshConfig() }
    if (!config && sync?.offline === false) refresh()
    window.addEventListener('online', refresh)
    return () => window.removeEventListener('online', refresh)
  }, [config, sync?.offline, user, refreshConfig])

  const offlineDrafts = hasOfflineTrainerDrafts(config, user, sync, programs)
  if (offlineDrafts && !/^\/trainer\/programs(?:\/[^/]+)?\/?$/.test(location.pathname)) return <Navigate to="/trainer/programs" replace />
  const navItems = offlineDrafts ? NAV.filter(([to]) => to === '/trainer/programs') : NAV
  if (!config && !offlineDrafts) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!offlineDrafts && !showsDashboard(config)) return <Navigate to="/home" replace />

  const toggleSidebar = () => {
    const next = !sidebarCollapsed
    restoreSidebarFocus.current = true
    setSidebarCollapsed(next)
    try { window.localStorage.setItem(SIDEBAR_PREFERENCE, next ? '1' : '0') } catch { /* storage is optional */ }
  }
  const sidebarLabel = t(sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar')
  const sidebarToggle = <button type="button" ref={sidebarTrigger} className="trainer-sidebar-toggle"
    aria-label={sidebarLabel} title={sidebarLabel} aria-expanded={!sidebarCollapsed}
    aria-controls="trainer-sidebar" onClick={toggleSidebar}>
    <Icon name="sidebar" />
  </button>
  const mainItems = navItems.filter(item => NAV.indexOf(item) < 4)
  const moreItems = navItems.filter(item => NAV.indexOf(item) >= 4)
  const moreActive = moreItems.some(([to]) => location.pathname === to)
  const openAthleteWorkspace = () => {
    closeMore(false)
    update(state => { state.workspaceMode = 'athlete' })
    navigate('/home', { replace: true })
  }

  return (
    <div className="trainer-workspace" data-sidebar-collapsed={sidebarCollapsed} data-trainer-accent={usesProfileAccent ? 'profile' : 'brand'}>
      <aside className="trainer-sidebar" id="trainer-sidebar" hidden={sidebarCollapsed}>
        <header className="trainer-brand">
          <BrandLogo size={28} /><span>{t('Trainer')}</span>
          {!sidebarCollapsed && sidebarToggle}
        </header>
        <nav className="trainer-nav" aria-label={t('Trainer')}>
          {navItems.map(item => <NavItem key={item[0]} item={item} />)}
        </nav>
        <button className="trainer-workspace-switch" type="button" data-workspace="athlete" onClick={openAthleteWorkspace}>
          <Icon name="swap" />{t('Athlete workspace')}
        </button>
      </aside>
      <div className="trainer-mobile-header trainer-brand"><BrandLogo size={24} /><span>{t('Trainer')}</span></div>
      <section className="trainer-content">
        {sidebarCollapsed && <div className="trainer-desktop-tools">{sidebarToggle}</div>}
        <Outlet />
      </section>
      <nav className="trainer-mobile-nav" aria-label={t('Trainer')}>
        {mainItems.map(item => <NavItem key={item[0]} item={item} />)}
        <button ref={moreTrigger} type="button" className={moreActive ? 'active' : ''} aria-expanded={moreOpen}
          aria-controls={moreOpen ? 'trainer-more' : undefined} aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
          <Icon name={moreItems.length ? 'more' : 'swap'} /><span>{t(moreItems.length ? 'More' : 'Athlete')}</span>
        </button>
      </nav>
      {moreOpen && <MoreNavigation items={moreItems} onClose={closeMore} onSwitchWorkspace={openAthleteWorkspace} />}
    </div>
  )
}


function TrainerIndex() {
  const { search } = useLocation()
  const gym = new URLSearchParams(search).get('gym')
  return <Navigate to={gym ? { pathname: 'athletes', search } : 'home'} replace />
}

function LegacyMemberRedirect() {
  const { id } = useParams()
  const location = useLocation()
  return <Navigate to={`/trainer/athletes/${encodeURIComponent(id)}${location.search}`} replace />
}

function ProgramEditorRoute() {
  const { id } = useParams()
  const athleteId = new URLSearchParams(useLocation().search).get('athlete')
  return <ProgramEditor key={id} programId={id} athleteId={athleteId} />
}

function AssignedProgramRoute(){
  const owner=useStore(state=>state.user?.id ?? null)
  return <AssignedProgramRouteInstance key={owner || 'guest'} />
}
function AssignedProgramRouteInstance() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const query = new URLSearchParams(location.search)
  const [revokedId, setRevokedId] = useState(null)
  useMemberAccess(id, () => {
    discardScheduleDraft(useStore.getState().user?.id,'assigned',id)
    useUI.setState({ sheets: [] })
    setRevokedId(id)
  }, { category: 'plans', enabled: revokedId !== id })
  if (revokedId === id) return <p role="alert">{t('This athlete is no longer shared.')}</p>
  const athlete = location.state?.athlete || { member: { id, name: location.state?.athleteName } }
  const openAssignment = details => useUI.getState().openSheet(close =>
    <AthleteProgramSheet athlete={details} close={close} openDraft={programId =>
      navigate(`/trainer/programs/${programId}?athlete=${encodeURIComponent(id)}`)}
      done={() => navigate(location.pathname + location.search, { replace: true, state: location.state })} />)
  return <AssignedPlanEditor key={location.key} athlete={athlete} onAssign={openAssignment}
    initialDate={query.get('date')} initialSession={query.get('session')} restartOnOpen={query.get('restart') === '1'}
    back={() => navigate(agendaReturn(query) || `/trainer/athletes/${encodeURIComponent(id)}`)} />
}

function TrainerSettings() {
  return <main className="trainer-home">
    <TrainerPageHeader title={t('Settings')} />
    <div className="trainer-attention-list">
      {[
        ['/settings/account', 'Account', 'personCircle'],
        ['/settings/look', 'Look & Home', 'sparkles'],
        ['/settings/trainer', 'Trainer & gym', 'gear'],
      ].map(([to, label, icon]) => <Link key={to} to={to}>
        <Icon name={icon} /><span className="trainer-row-copy">{t(label)}</span><Icon name="chevronRight" />
      </Link>)}
    </div>
  </main>
}

export function TrainerWorkspaceRoutes({ TrainerView }) {
  const Athletes = TrainerView || (() => <TrainerSection title="Athletes" />)
  return (
    <Routes>
      <Route element={<TrainerShell />}>
        <Route index element={<TrainerIndex />} />
        <Route path="home" element={<TrainerHome />} />
        <Route path="athletes" element={<Athletes />} />
        <Route path="athletes/:id" element={<Athletes />} />
        <Route path="programs" element={<ProgramList />} />
        <Route path="programs/assigned/:id" element={<AssignedProgramRoute />} />
        <Route path="programs/:id" element={<ProgramEditorRoute />} />
        <Route path="calendar" element={<TrainerCalendar />} />
        <Route path="calendar/session/:id" element={<TrainerSession />} />
        <Route path="library" element={<div className="trainer-library"><Library /></div>} />
        <Route path="settings" element={<TrainerSettings />} />
        <Route path="m/:id" element={<LegacyMemberRedirect />} />
      </Route>
    </Routes>
  )
}
