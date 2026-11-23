import { describe, expect, it } from 'vitest'
import { trainerLandingPath, workspaceMode } from './workspace.js'

const config = (trainer = false, lead = false) => ({
  trainers: { on: true, roles: { trainer, lead } },
})

describe('workspaceMode', () => {
  it('opens a trainer account in the trainer workspace by default', () => {
    expect(workspaceMode(config(true), null)).toBe('trainer')
  })

  it('keeps a member-only account in the athlete workspace', () => {
    expect(workspaceMode(config(false), null)).toBe('athlete')
  })

  it('honours an explicit athlete choice for a dual-role account', () => {
    expect(workspaceMode(config(true), 'athlete')).toBe('athlete')
  })

  it('ignores a stale trainer choice after the trainer role is removed', () => {
    expect(workspaceMode(config(false), 'trainer')).toBe('athlete')
  })
})

describe('trainerLandingPath', () => {
  it('lands trainers on their home and everyone else on athlete home', () => {
    expect(trainerLandingPath(config(true), null)).toBe('/trainer/home')
    expect(trainerLandingPath(config(false), 'trainer')).toBe('/home')
  })
})
