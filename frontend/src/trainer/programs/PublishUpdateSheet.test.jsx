// @vitest-environment happy-dom
import React, { act } from 'react'
import { setLang } from '../../lib/i18n.js'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateAssignedProgram: vi.fn() }))
vi.mock('../../lib/api.js', () => ({ api: vi.fn(async () => { throw new Error('offline') }), setRemoteAuth: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), updateAssignedProgram: mocks.updateAssignedProgram }))

import PublishUpdateSheet from './PublishUpdateSheet.jsx'
import { DEF, useStore } from '../../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const mounted = []
const oldWeeks = [
  { id: 'w1', sessions: [{ id: 's1', weekday: 1, slot: 'AM', name: 'Día 1', exercises: [{ id: 'e1', exerciseId: '0025', name: 'Press', reps: 8 }] }] },
  { id: 'w2', sessions: [{ id: 's2', weekday: 3, slot: 'AM', name: 'Día 2', exercises: [] }] },
  { id: 'w3', sessions: [{ id: 's3', weekday: 5, slot: 'AM', name: 'Día 3', exercises: [] }] },
]
const program = () => ({
  id: 'p1', name: 'Fuerza', version: 1, status: 'draft', createdAt: 1, updatedAt: 2,
  weeks: [
    { ...clone(oldWeeks[0]), sessions: [{ ...clone(oldWeeks[0].sessions[0]), name: 'Pasado editado' }] },
    clone(oldWeeks[1]),
    { ...clone(oldWeeks[2]), sessions: [...clone(oldWeeks[2].sessions), { id: 's4', weekday: 6, slot: 'AM', name: 'Nuevo', exercises: [] }] },
  ],
  published: { version: 1, publishedAt: 1, name: 'Fuerza', weeks: clone(oldWeeks) },
  versions: {},
})
const members = [
  { member: { id: 'a', name: 'Ana' }, levels: { plans: 'apply' } },
  { member: { id: 's', name: 'Sol' }, levels: { plans: 'suggest' } },
]
const assignments = [
  { id: 'a1', programId: 'p1', version: 1, memberId: 'a', status: 'active' },
  { id: 'a2', programId: 'p1', version: 1, memberId: 's', status: 'active' },
]

function mount(props = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<PublishUpdateSheet program={program()} members={members} assignments={assignments} currentWeek={2} close={() => {}} {...props} />))
  return host
}
const click = element => act(() => element.click())

beforeEach(async () => { await setLang('es');
  localStorage.clear(); document.body.innerHTML = ''; mocks.updateAssignedProgram.mockReset()
  const S = clone(DEF); S.trainerPrograms = { p1: program() }; S.trainerProgramAssignments = Object.fromEntries(assignments.map(item => [item.id, item]))
  useStore.setState({ S, user: null, ready: true })
})
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('PublishUpdateSheet', () => {
  it('explains that an unchanged published programme must be assigned separately', () => {
    const unchanged = program()
    unchanged.weeks = clone(unchanged.published.weeks)
    const host = mount({ program: unchanged, assignments: [] })
    expect(host.textContent).toContain('Esta versión ya está publicada')
    expect(host.textContent).toContain('usa Asignar')
    expect(host.querySelector('[data-action="publish-version"]').disabled).toBe(true)
  })
  it('summarises changes, affected athletes, permissions, and defaults to the next future week', () => {
    const host = mount()
    expect(host.textContent).toContain('2 semanas con cambios')
    expect(host.querySelector('[name="effectiveWeek"]').value).toBe('3')
    expect(host.textContent).toContain('También cambiaste semanas anteriores')
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).toContain('Aplicación directa')
    expect(host.textContent).toContain('Sol')
    expect(host.textContent).toContain('Requiere aceptación')
  })

  it('publishes an immutable next version before explicitly updating athletes', async () => {
    mocks.updateAssignedProgram.mockResolvedValue({
      ok: true, applied: 1, suggested: 1, skipped: 0,
      results: [{ memberId: 'a', name: 'Ana', outcome: 'applied' }, { memberId: 's', name: 'Sol', outcome: 'suggested' }],
    })
    const host = mount()
    expect(mocks.updateAssignedProgram).not.toHaveBeenCalled()
    click(host.querySelector('[data-action="publish-version"]'))
    const saved = useStore.getState().S.trainerPrograms.p1
    expect(saved.version).toBe(2)
    expect(saved.published.version).toBe(2)
    expect(saved.versions[1].version).toBe(1)
    expect(mocks.updateAssignedProgram).not.toHaveBeenCalled()

    await act(async () => host.querySelector('[data-action="update-athletes"]').click())
    expect(mocks.updateAssignedProgram).toHaveBeenCalledWith({
      programId: 'p1', fromVersion: 1, toVersion: 2, effectiveWeek: 3, memberIds: ['a', 's'],
    })
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).toContain('Actualizado directamente')
    expect(host.textContent).toContain('Sol')
    expect(host.textContent).toContain('Actualización sugerida')
  })
})

it('uses the English UI and preserves the effective week and permission selection', async () => {
  await setLang('en')
  const host = mount()
  expect(host.querySelector('h2').textContent).toBe('Publish changes')
  expect(host.textContent).toContain('2 weeks with changes')
  expect(host.textContent).toContain('Direct application')
  expect(host.textContent).toContain('Requires acceptance')
  expect(host.querySelector('[name="effectiveWeek"]').value).toBe('3')
  expect(host.querySelector('[data-action="publish-version"]').textContent).toBe('Publish version 2')
})

it('localizes known skipped reasons without losing unknown diagnostics', async () => {
  await setLang('en')
  mocks.updateAssignedProgram.mockResolvedValue({results:[
    {memberId:'a', outcome:'skipped', reason:'not-synced'},
    {memberId:'s', outcome:'skipped', reason:'custom-diagnostic'},
  ]})
  const host = mount()
  click(host.querySelector('[data-action="publish-version"]'))
  await act(async () => host.querySelector('[data-action="update-athletes"]').click())
  expect(host.textContent).toContain('The athlete profile has not finished syncing')
  expect(host.textContent).not.toContain('not-synced')
  expect(host.textContent).toContain('custom-diagnostic')
})
