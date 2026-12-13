// Run from frontend with its Vite dev server on loopback and CHROME pointing to a local Chrome.
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { launchChrome } from './chrome-pdf.mjs'
import { workoutAnalytics } from '../../../api/trainers/analytics-core.js'

const day = 86400000
const fmt = ms => new Date(ms).toISOString().slice(0, 10)
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' })
const midnight = Date.parse(today)
const exerciseIds = ['0025', '0032', '0033', '0097', '0043', '0063', '0066', '0110']
const workouts = Array.from({ length: 56 }, (_, index) => {
  const start = midnight - (index + 1) * day + 10 * 3600000
  const end = start + (30 + index % 25) * 60000
  return {
    id: 'fixture-' + index, d: fmt(start), name: 'Fuerza · Sesión ' + (index + 1), start, end, executionKind: 'additional',
    sessionRpe: { value: 4 + index % 5, recordedAt: end, revision: end, source: 'athlete' },
    entries: exerciseIds.slice(index % 3, 5 + index % 4).map((id, move) => ({
      id, target: { eq: 'barbell', mode: 'reps' },
      sets: [{ done: true, w: 24 + move * 8 + (index % 12), r: 5 + index % 4, rir: 1 }],
    })),
  }
})



const origin = 'http://127.0.0.1:4184'
const folder = resolve(process.argv[2] || 'coach-report-samples')
await mkdir(folder, { recursive: true })
const chrome = await launchChrome({ allowLoopback: true })
const evaluate = async expression => {
  const answer = await chrome.send('Runtime.evaluate', { expression, returnByValue: true })
  if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text)
  return answer.result.value
}
async function until(expression) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const value = await evaluate(expression)
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for ' + expression)
}
async function click(label) {
  const find = `[...document.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(label)} && !button.disabled)`
  await until(`Boolean(${find})`)
  await evaluate(`${find}.click()`)
}
const screenshot = async file => {
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  await writeFile(join(folder, file), Buffer.from(data, 'base64'))
}
async function load(width, height, theme) {
  await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await chrome.send('Page.navigate', { url: origin + '/scripts/pdf/coach-report-fixture/?theme=' + theme })
  await until(`[...document.querySelectorAll('button')].some(b => b.textContent === 'Generar informe')`)
  await click('Generar informe')
  await until('document.querySelector("dialog")?.open')
  assert(await evaluate("document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth + 1"))
}
async function preview(type) {
  if (type === 'performance') {
    await evaluate(`(() => {
      const select = document.querySelectorAll('.tr-report select')[2]
      select.value = 'performance'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }
  await click('Generar vista previa')
  return until('document.querySelector(".tr-report iframe")?.srcdoc')
}

try {
  const from = fmt(midnight - 28 * day)
  const to = fmt(midnight - day)
  const timeZone = 'America/Mexico_City'
  const model = workoutAnalytics({ unit: 'kg', workouts }, { from, to, today, occurrenceContext: { access: false } })
  const fixture = { athleteId: 'synthetic-a', today, timeZone, ...model }
  await chrome.send('Emulation.setTimezoneOverride', { timezoneId: timeZone })
  await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.syntheticReport = ' + JSON.stringify(fixture),
  })
  await load(1440, 1000, 'light')
  await screenshot('configurador-escritorio-claro.png')
  const executive = await preview('executive')
  assert(executive.includes('Informe ejecutivo') && executive.includes('Marina Ortega'))
  await load(1440, 1000, 'dark')
  const performance = await preview('performance')
  assert(performance.includes('Informe de rendimiento') && performance.includes('<svg'))
  await new Promise(resolve => setTimeout(resolve, 400))
  await screenshot('vista-previa-escritorio-oscuro.png')
  for (const theme of ['light', 'dark']) {
    await load(390, 844, theme)
    await screenshot('configurador-movil-' + theme + '.png')
    await preview('performance')
    await evaluate("document.querySelector('.tr-report-preview').scrollIntoView({ block: 'end' })")
    await new Promise(resolve => setTimeout(resolve, 400))
    await screenshot('vista-previa-movil-' + theme + '.png')
  }
  await load(320, 760, 'light')
  await preview('executive')
  await load(768, 900, 'dark')
  for (const [name, html] of [['Informe-ejecutivo-sintetico', executive], ['Informe-de-rendimiento-sintetico', performance]]) {
    await chrome.send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(html) })
    await until('document.readyState === "complete" && document.querySelector("h1")?.textContent === ' +
      JSON.stringify(name.includes('ejecutivo') ? 'Informe ejecutivo' : 'Informe de rendimiento'))
    const { data } = await chrome.send('Page.printToPDF', {
      paperWidth: 8.27, paperHeight: 11.69, preferCSSPageSize: true, printBackground: true,
    })
    await writeFile(join(folder, name + '.pdf'), Buffer.from(data, 'base64'))
  }
  console.log('Vistas 320/390/768/1440 y PDFs A4 generados en ' + folder)
} finally {
  await chrome.close()
}
