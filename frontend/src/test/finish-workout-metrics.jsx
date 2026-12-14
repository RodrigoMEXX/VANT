import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useUI } from '../store/useUI.js'

export function submitWorkoutMetrics({ verify, rpe = '6', minutes = '20' } = {}) {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    const form = host.querySelector('form')
    if (!form) throw new Error('Expected the required workout metrics form')
    verify?.(form)
    const effort = form.querySelector('select')
    const duration = form.querySelector('input')
    act(() => {
      effort.value = rpe
      effort.dispatchEvent(new Event('change', { bubbles: true }))
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(duration, minutes)
      duration.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => form.requestSubmit())
  } finally {
    act(() => root.unmount())
    host.remove()
  }
}
