// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { AssignedRequestStatus } from './AssignedScheduleRequest.jsx'
globalThis.IS_REACT_ACT_ENVIRONMENT = true
it('renders expired and superseded states for the athlete instead of a trapped Pending badge', () => {
  const host = document.createElement('div'), root = createRoot(host)
  try {
    act(() => root.render(<AssignedRequestStatus request={{ status: 'expired', reason: 'target-past' }} />))
    expect(host.textContent).toBe('Expired')
    act(() => root.render(<AssignedRequestStatus request={{ status: 'superseded', reason: 'connection-changed' }} />))
    expect(host.textContent).toBe('Superseded')
  } finally { act(() => root.unmount()) }
})
