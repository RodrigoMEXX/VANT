// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { compileTrainerProgram } from '../../../../api/trainers/program-compile.js'
import ExerciseGrid from './ExerciseGrid.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mounted = []
function render(props) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<ExerciseGrid exercises={[]} catalogue={[]} {...props} />))
  return host
}
const input = (element, value) => act(() => {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
})
const clickText = (host, text) => act(() => [...host.querySelectorAll('button')].find(button => button.textContent.includes(text)).click())

afterEach(() => {
  document.body.innerHTML = ''
  for (const root of mounted.splice(0)) act(() => root.unmount())
})

describe('ExerciseGrid reusable creation', () => {
  it('delegates detailed creation and inserts the returned reusable programme row', () => {
    const onChange = vi.fn()
    const onCreateReusable = vi.fn((name, onCreated) => onCreated({
      id: 'row-custom', exerciseId: 'custom-native', name, personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4',
    }))
    const host = render({ onChange, onCreateReusable })
    input(host.querySelector('[data-smart-row] input'), 'Jump special')
    clickText(host, 'Completar ficha')

    expect(onCreateReusable).toHaveBeenCalledWith('Jump special', expect.any(Function))
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({
      id: 'row-custom', exerciseId: 'custom-native', name: 'Jump special', personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4',
    })])
    expect(host.querySelectorAll('[data-smart-row="true"]')).toHaveLength(1)
  })

  it('keeps a quick name-only exercise local and pending', () => {
    const onChange = vi.fn()
    const onCreateReusable = vi.fn()
    const host = render({ onChange, onCreateReusable })
    input(host.querySelector('[data-smart-row] input'), 'Temporary drill')
    clickText(host, 'Guardar solo el nombre')

    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ name: 'Temporary drill', pending: true, personal: true })])
    expect(onChange.mock.calls[0][0][0]).not.toHaveProperty('exerciseId')
    expect(onCreateReusable).not.toHaveBeenCalled()
  })

  it('compiles embedded custom metadata even after the reusable source entry is gone', () => {
    const row = {
      id: 'row-custom', exerciseId: 'custom-native', name: 'Jump special', personal: true,
      muscle: 'legs', equipment: 'box', video: 'https://media.example/jump.mp4', sets: 3, reps: 6,
    }
    const program = {
      id: 'program-1', name: 'Power', version: 1,
      weeks: [{ id: 'week-1', sessions: [{ id: 'session-1', weekday: 1, slot: 'AM', name: 'Day 1', exercises: [row] }] }],
    }

    const bundle = compileTrainerProgram(program, { trainer: { id: 'trainer-1', name: 'Coach' }, startDate: '2026-11-25' })
    expect(bundle.customExercises).toEqual([expect.objectContaining({
      n: 'Jump special', custom: true, bp: 'legs', eq: 'box', gif: 'https://media.example/jump.mp4',
    })])
    expect(bundle.routines[0].ex[0].id).not.toBe('custom-native')
  })
})
