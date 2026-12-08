import { useEffect } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { showsDashboard } from '../lib/trainer-api.js'
import { useStore } from '../store/useStore.js'
import TrainerHome, { TrainerSection } from './TrainerHome.jsx'
import ProgramList from './programs/ProgramList.jsx'
import AssignedPlanEditor from './programs/AssignedPlanEditor.jsx'
import ProgramEditor from './programs/ProgramEditor.jsx'
import TrainerCalendar from './calendar/TrainerCalendar.jsx'
import Library from '../views/Library.jsx'
import { hasOfflineTrainerDrafts } from './workspace.js'
import './trainer.css'

const NAV = [
  ['/trainer/home', 'Home'],
  ['/trainer/athletes', 'Athletes'],
  ['/trainer/programs', 'Programs'],
  ['/trainer/calendar', 'Calendar'],
  ['/trainer/library', 'Library'],
  ['/trainer/settings', 'Settings'],
]

export default function TrainerShell() {
  const config = useStore(state => state.config)
  const update = useStore(state => state.update)
  const user = useStore(state => state.user)
  const sync = useStore(state => state.sync)
  const programs = useStore(state => state.S.trainerPrograms)
  const refreshConfig = useStore(state => state.refreshConfig)
  const location = useLocation()
  const navigate = useNavigate()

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

  const openAthleteWorkspace = () => {
    update(state => { state.workspaceMode = 'athlete' })
    navigate('/home', { replace: true })
  }

  return (
    <div className="trainer-workspace">
      <aside className="trainer-sidebar">
        <div className="trainer-brand">
          <strong>{t('Trainer')}</strong>
          <span>{t('Workspace')}</span>
        </div>
        <nav className="trainer-nav" aria-label={t('Trainer')}>
          {navItems.map(([to, label]) => (
            <NavLink key={to} to={to} className={({ isActive }) => isActive ? 'active' : ''}>
              {t(label)}
            </NavLink>
          ))}
        </nav>
        <button className="trainer-workspace-switch" type="button" data-workspace="athlete" onClick={openAthleteWorkspace}>
          {t('Athlete workspace')}
        </button>
      </aside>
      <section className="trainer-content"><Outlet /></section>
    </div>
  )
}

function LegacyMemberRedirect() {
  const { id } = useParams()
  const location = useLocation()
  return <Navigate to={`/trainer/athletes/${encodeURIComponent(id)}${location.search}`} replace />
}

function ProgramEditorRoute() {
  const { id } = useParams()
  const athleteId = new URLSearchParams(useLocation().search).get('athlete')
  return <ProgramEditor programId={id} athleteId={athleteId} />
}

function AssignedProgramRoute() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const query = new URLSearchParams(location.search)
  return <AssignedPlanEditor key={location.key} athlete={{ member: { id, name: location.state?.athleteName } }}
    initialDate={query.get('date')} initialSession={query.get('session')} restartOnOpen={query.get('restart') === '1'}
    back={() => navigate(`/trainer/athletes/${encodeURIComponent(id)}`)} />
}

function TrainerSettings() {
  return <main className="trainer-home">
    <h1>{t('Settings')}</h1>
    <div className="trainer-attention-list">
      <Link to="/settings/account">{t('Account')}</Link>
      <Link to="/settings/look">{t('Look & Home')}</Link>
      <Link to="/settings/trainer">{t('Trainer & gym')}</Link>
    </div>
  </main>
}

export function TrainerWorkspaceRoutes({ TrainerView }) {
  const Athletes = TrainerView || (() => <TrainerSection title="Athletes" />)
  return (
    <Routes>
      <Route element={<TrainerShell />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<TrainerHome />} />
        <Route path="athletes" element={<Athletes />} />
        <Route path="athletes/:id" element={<Athletes />} />
        <Route path="programs" element={<ProgramList />} />
        <Route path="programs/assigned/:id" element={<AssignedProgramRoute />} />
        <Route path="programs/:id" element={<ProgramEditorRoute />} />
        <Route path="calendar" element={<TrainerCalendar />} />
        <Route path="library" element={<Library />} />
        <Route path="settings" element={<TrainerSettings />} />
        <Route path="m/:id" element={<LegacyMemberRedirect />} />
      </Route>
    </Routes>
  )
}
