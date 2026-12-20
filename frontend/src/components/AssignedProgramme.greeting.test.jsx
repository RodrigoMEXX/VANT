// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import { AssignedHome } from './AssignedProgramme.jsx'
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../greetings/Greeting.jsx', () => ({ default: ({ user }) => <h1>{user.name}</h1> }))
vi.mock('./AssignedToday.jsx', () => ({ default: () => <div>Today</div> }))
let root, host
afterEach(() => { if (root) act(() => root.unmount()); host?.remove() })
it('renders an authenticated supervised athlete home', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  useStore.setState({ user: { id: 'test-athlete', name: 'Atleta Demo' } })
  act(() => root.render(<AssignedHome />))
  expect(host.querySelector('h1').textContent).toBe('Atleta Demo')
  expect(host.querySelector('.home-greeting-container').children).toHaveLength(1)
  expect(host.querySelector('[data-tour=settings-gear]')).toBeNull()
  expect(host.textContent).toContain('Today')
})
