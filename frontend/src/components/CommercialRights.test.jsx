// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import CommercialRights from './CommercialRights.jsx'
import { api } from '../lib/api.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
vi.mock('./ManagedCoaches.jsx', () => ({ ManagedOwnerAction: () => null }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const click = (el, label) => [...el.querySelectorAll('button')].find(b => b.textContent.trim() === label).click()

it('loads effective status and history and opens reauthentication for grant and withdrawal before sending a change', async () => {
  api.mockResolvedValue({ status: { premium: true, access: 'independent' }, coaches: [{ id: 'coach', name: 'Coach' }],
    rights: [{ id: 'right', kind: 'premium', startsAt: 0, endsAt: null, createdAt: 0, active: true }] })
  useUI.setState({ sheets: [] })
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  try {
    await act(async () => root.render(<CommercialRights user={{ id: 'athlete', name: 'Atleta' }} onChanged={() => {}} />))
    expect(el.textContent).toContain('Estado efectivo Premium')
    expect(el.textContent).toContain('Historial de derechos')
    act(() => click(el, 'Asignar derecho'))
    const sheet = () => useUI.getState().sheets.at(-1).render(() => {})
    expect(sheet().props.body).toMatchObject({ uid: 'athlete', action: 'grant', kind: 'premium' })
    act(() => click(el, 'Retirar derecho'))
    expect(sheet().props).toMatchObject({ danger: true, body: { uid: 'athlete', action: 'revoke', id: 'right' } })
    expect(api.mock.calls).toEqual([['/api/admin/account-rights?uid=athlete', { cache: 'no-store' }]])
  } finally {
    await act(async () => root.unmount())
    el.remove()
    useUI.setState({ sheets: [] })
  }
})
