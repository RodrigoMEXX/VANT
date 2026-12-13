// Local development fixture. Vite's production entry point has no reference to this page.
import React from 'react'
import { createRoot } from 'react-dom/client'
import '../../../src/index.css'
import '../../../src/trainer/trainer.css'
import TrainerPerformance from '../../../src/trainer/performance/TrainerPerformance.jsx'
import { setLang } from '../../../src/lib/i18n.js'

const athlete = { id: 'synthetic-a', name: 'Marina Ortega · Perfil sintético' }
const other = { id: 'synthetic-b', name: 'Alex Rivera · Perfil sintético' }
const realFetch = window.fetch.bind(window)
window.fetch = (input, ...args) => {
  const url = new URL(input, location.origin)
  if (!url.pathname.endsWith('/api/trainer/member/performance')) return realFetch(input, ...args)
  const { id, from, to } = Object.fromEntries(url.searchParams)
  const result = window.syntheticReport
  if (id !== result.athleteId || from !== result.range.from || to !== result.range.to) {
    return Promise.resolve(Response.json({ error: 'Unrecognized synthetic scenario' }, { status: 403 }))
  }
  return Promise.resolve(Response.json(result))
}

document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'light'
await setLang('es')
createRoot(document.getElementById('app')).render(
  <main className="trainer-workspace" data-trainer-accent="brand" style={{ padding: 20 }}>
    <TrainerPerformance athleteId={athlete.id} athlete={athlete} reportAthletes={[other]} />
  </main>,
)
