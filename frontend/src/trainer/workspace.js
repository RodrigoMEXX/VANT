import { showsDashboard } from '../lib/trainer-api.js'

export function workspaceMode(config, preferred) {
  if (!showsDashboard(config)) return 'athlete'
  return preferred === 'athlete' ? 'athlete' : 'trainer'
}

// The saved profile already stays available offline. Restrict this fallback to its own drafts.
export const hasOfflineTrainerDrafts = (config, user, sync, programs) =>
  !config && !!user?.id && sync?.offline === true && !sync.auth && Object.keys(programs || {}).length > 0

export const trainerLandingPath = (config, preferred, offlineDrafts = false) => {
  if (preferred === 'athlete') return '/home'
  if (offlineDrafts) return '/trainer/programs'
  return workspaceMode(config, preferred) === 'trainer' ? '/trainer/home' : '/home'
}
