import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { WHEEL_ITEM } from '../components/DurationWheel.jsx'
import { workoutMinutesLabel } from '../components/WorkoutMinutesWheel.jsx'
import { useUI } from '../store/useUI.js'

export function pickWorkoutMinutes(host, minutes) {
  const wheel = host.querySelector('.dw-scroll')
  const rows = [...wheel.querySelectorAll('.dw-it')]
  const label = minutes === '—' ? minutes : workoutMinutesLabel(Number(minutes))
  const index = rows.findIndex(row => row.textContent === label)
  if (index < 0) throw new Error('Expected the duration to be available on the wheel')
  act(() => {
    wheel.scrollTop = index * WHEEL_ITEM
    wheel.dispatchEvent(new Event('scroll'))
    wheel.dispatchEvent(new Event('scrollend'))
  })
}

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
    act(() => {
      effort.value = rpe
      effort.dispatchEvent(new Event('change', { bubbles: true }))
    })
    pickWorkoutMinutes(form, minutes)
    act(() => form.requestSubmit())
  } finally {
    act(() => root.unmount())
    host.remove()
  }
}
