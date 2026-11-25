import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { showsDashboard } from '../lib/trainer-api.js'
import { useStore } from '../store/useStore.js'
import TrainerHome, { TrainerSection } from './TrainerHome.jsx'
import ProgramList from './programs/ProgramList.jsx'
import ProgramEditor from './programs/ProgramEditor.jsx'
import TrainerCalendar from './calendar/TrainerCalendar.jsx'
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
  const navigate = useNavigate()

  if (!config) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!showsDashboard(config)) return <Navigate to="/home" replace />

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
          {NAV.map(([to, label]) => (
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
  return <ProgramEditor programId={id} />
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
        <Route path="programs/:id" element={<ProgramEditorRoute />} />
        <Route path="calendar" element={<TrainerCalendar />} />
        <Route path="library" element={<TrainerSection title="Library" text="Manage exercises for your programs." />} />
        <Route path="settings" element={<TrainerSection title="Settings" />} />
        <Route path="m/:id" element={<LegacyMemberRedirect />} />
      </Route>
    </Routes>
  )
}
