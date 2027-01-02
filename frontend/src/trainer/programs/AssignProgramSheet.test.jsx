// @vitest-environment happy-dom
import React, { act } from 'react'
import { setLang } from '../../lib/i18n.js'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ assignProgram: vi.fn() }))
vi.mock('../../lib/trainer-api.js', async importOriginal => ({ ...(await importOriginal()), assignProgram: mocks.assignProgram }))

import AssignProgramSheet from './AssignProgramSheet.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounted = []
const members = [
  { member: { id: 'a', name: 'Ana' }, levels: { plans: 'apply' } },
  { member: { id: 's', name: 'Sol' }, levels: { plans: 'suggest' } },
  { member: { id: 'o', name: 'Olga' }, levels: { plans: 'off' } },
]
const program = { id: 'p1', name: 'Fuerza', version: 2, weeks: [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }] }

function mount(props = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<AssignProgramSheet program={program} members={members} close={() => {}} {...props} />))
  return host
}
const input = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
const click = element => act(() => element.click())

beforeEach(async () => { await setLang('es'); document.body.innerHTML = ''; mocks.assignProgram.mockReset() })
afterEach(() => { for (const root of mounted.splice(0)) act(() => root.unmount()) })

describe('AssignProgramSheet', () => {
  it('shows each athlete permission outcome and only selects eligible athletes', () => {
    const host = mount()
    const rows = [...host.querySelectorAll('[data-member-id]')]
    expect(rows.map(row => row.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining('Se aplicará directamente'),
      expect.stringContaining('Se enviará como sugerencia'),
      expect.stringContaining('Sin permiso para planes'),
    ]))
    expect(rows.find(row => row.dataset.memberId === 'a').querySelector('input').checked).toBe(false)
    expect(rows.find(row => row.dataset.memberId === 's').querySelector('input').checked).toBe(false)
    expect(rows.find(row => row.dataset.memberId === 'o').querySelector('input').disabled).toBe(true)
  })

  it('submits athlete selection, start date, initial week and message, then shows per-member results', async () => {
    let resolve
    mocks.assignProgram.mockReturnValue(new Promise(done => { resolve = done }))
    const done = vi.fn()
    const host = mount({ done })
    click(host.querySelector('[data-member-id="a"] input'))
    click(host.querySelector('[data-member-id="s"] input'))
    input(host.querySelector('[name="startDate"]'), '2026-12-07')
    input(host.querySelector('[name="initialWeek"]'), '2')
    input(host.querySelector('[name="message"]'), 'Prioriza técnica')

    const submit = host.querySelector('[data-action="assign-program"]')
    await act(async () => submit.click())
    expect(mocks.assignProgram).toHaveBeenCalledWith({
      memberIds: ['a', 's'], programId: 'p1', version: 2, startDate: '2026-12-07', initialWeek: 2, startMode: 'calendar', message: 'Prioriza técnica',
    })
    expect(submit.disabled).toBe(true)
    expect(submit.textContent).toContain('Asignando')

    await act(async () => resolve({
      ok: true, applied: 1, suggested: 1, skipped: 0,
      results: [
        { memberId: 'a', name: 'Ana', outcome: 'applied', assignmentId: 'u1' },
        { memberId: 's', name: 'Sol', outcome: 'suggested', assignmentId: 's1' },
      ],
    }))
    expect(host.textContent).toContain('Ana')
    expect(host.textContent).toContain('Aplicado directamente')
    expect(host.textContent).toContain('Sol')
    expect(host.textContent).toContain('Sugerencia enviada')
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ applied: 1, suggested: 1 }))
  })

  it('explains when a programme could not be assigned because the athlete has not synced yet', async () => {
    mocks.assignProgram.mockResolvedValue({
      ok: true, applied: 0, suggested: 0, skipped: 1,
      results: [{ memberId: 'a', name: 'Ana', outcome: 'skipped', reason: 'not-synced' }],
    })
    const host = mount()
    click(host.querySelector('[data-member-id="a"] input'))
    input(host.querySelector('[name="startDate"]'), '2026-12-07')

    await act(async () => host.querySelector('[data-action="assign-program"]').click())

    expect(host.querySelector('h2').textContent).toBe('No se pudo asignar')
    expect(host.textContent).toContain('El perfil del cliente todavía no terminó de sincronizarse')
    expect(host.textContent).not.toContain('not-synced')
  })
})

it('starts with no selected athlete and filters by name without losing selection', () => {
  const host = mount({ members: [members[0]] })
  expect(host.querySelector('[data-member-id="a"] input').checked).toBe(false)
  expect(host.querySelector('[data-action="assign-program"]').disabled).toBe(true)
  input(host.querySelector('[name="memberSearch"]'), 'ana')
  expect(host.querySelector('[data-member-id="a"]')).not.toBeNull()
  input(host.querySelector('[name="memberSearch"]'), 'nadie')
  expect(host.querySelector('[data-member-id="a"]')).toBeNull()
})

it.each([['align', '2026-12-07', 'calendar'], ['exact', '2026-12-10', 'exact']])('asks how to start on Thursday: %s', async (choice, startDate, startMode) => {
  mocks.assignProgram.mockResolvedValue({ applied: 1, suggested: 0, skipped: 0 })
  const host = mount()
  click(host.querySelector('[data-member-id="a"] input'))
  input(host.querySelector('[name="startDate"]'), '2026-12-10')
  click(host.querySelector('[data-action="assign-program"]'))
  expect(mocks.assignProgram).not.toHaveBeenCalled()
  expect(host.textContent).toContain('lunes')
  await act(async () => host.querySelector(`[data-start-choice="${choice}"]`).click())
  expect(mocks.assignProgram).toHaveBeenCalledWith(expect.objectContaining({ startDate, ...(startMode ? { startMode } : {}) }))
})

it('uses the English UI while keeping the prescribed programme name and athlete names', async () => {
  await setLang('en')
  const host = mount()
  expect(host.querySelector('h2').textContent).toBe('Assign “Fuerza”')
  expect(host.textContent).toContain('Start date')
  expect(host.textContent).toContain('Will be applied directly')
  expect(host.textContent).toContain('Ana')
  expect(host.querySelector('[name="memberSearch"]').closest('label').textContent).toContain('Search athlete by name')
  input(host.querySelector('[name="memberSearch"]'), 'nobody')
  expect(host.textContent).toContain('No matching athletes')
})
