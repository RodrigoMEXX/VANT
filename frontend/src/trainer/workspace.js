import { showsDashboard } from '../lib/trainer-api.js'

export function workspaceMode(config, preferred) {
  if (!showsDashboard(config)) return 'athlete'
  return preferred === 'athlete' ? 'athlete' : 'trainer'
}

export const trainerLandingPath = (config, preferred) =>
  workspaceMode(config, preferred) === 'trainer' ? '/trainer/home' : '/home'
