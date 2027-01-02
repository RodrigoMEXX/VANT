// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { setLang } from '../../lib/i18n.js'
import { DEF, useStore } from '../../store/useStore.js'
import ProgramList from './ProgramList.jsx'
import SessionCard from './SessionCard.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const roots = []
afterEach(async () => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
  await setLang('en')
})
async function render(language, element) {
  await setLang(language)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(element))
  return host
}
it.each([
  ['en', 'New programme', 'Delete Fuerza', '1 week · Version 2'],
  ['es', 'Nuevo programa', 'Eliminar Fuerza', '1 semana · Versión 2'],
])('programme list controls and metadata use %s without translating programme names', async (lang, create, remove, meta) => {
  useStore.setState({ ready: true, S: { ...DEF, trainerPrograms: { fixture: { id: 'fixture', name: 'Fuerza', version: 2, updatedAt: 1, weeks: [{ id: 'w1', sessions: [] }] } } } })
  const host = await render(lang, <MemoryRouter><ProgramList /></MemoryRouter>)
  expect([...host.querySelectorAll('button')].some(b => b.textContent === create)).toBe(true)
  expect(host.querySelector('[aria-label="' + remove + '"]')).not.toBeNull()
  expect(host.querySelector('.tr-program-open').textContent).toContain(meta)
  expect(host.querySelector('.tr-program-open strong').textContent).toBe('Fuerza')
})
it.each([
  ['en', 'Delete session Strength', 'Name', 'Duplicate session'],
  ['es', 'Eliminar sesión Strength', 'Nombre', 'Duplicar sesión'],
])('session controls and accessible delete label use %s', async (lang, remove, name, duplicate) => {
  const host = await render(lang, <SessionCard session={{ id: 'x', name: 'Strength', exercises: [] }}
    expanded catalogue={[]} onToggle={() => {}} onChange={() => {}} onDelete={() => {}} onDuplicate={() => {}} scheduleFields={<span />} />)
  expect(host.querySelector('[aria-label="' + remove + '"]')).not.toBeNull()
  expect(host.querySelector('.tr-session-settings label').textContent).toContain(name)
  expect([...host.querySelectorAll('button')].some(b => b.textContent === duplicate)).toBe(true)
  expect(host.querySelector('.tr-session-title').textContent).toBe('Strength')
})
