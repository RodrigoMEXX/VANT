// Real-canvas and clipboard acceptance checks. Run against the local Vite development server.
// CHROME="/path/to/chrome" node scripts/workout-sharing/check.mjs http://127.0.0.1:5173 /tmp/vant-qa
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { launchChrome } from '../pdf/chrome-pdf.mjs'

const origin = new URL(process.argv[2] || 'http://127.0.0.1:5173').origin
const out = resolve(process.argv[3] || '/tmp/vant-qa')
mkdirSync(out, { recursive: true })
const chrome = await launchChrome({ allowLoopback: true })

const evaluate = async (fn, ...args) => {
  const { result, exceptionDetails } = await chrome.send('Runtime.evaluate', {
    expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text)
  return result.value
}
const waitFor = async (fn, ...args) => {
  for (let i = 0; i < 100; i++) {
    const value = await evaluate(fn, ...args)
    if (value) return value
    await new Promise(done => setTimeout(done, 80))
  }
  throw new Error('Browser did not reach the expected state.')
}
const click = async coords => {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await chrome.send('Input.dispatchMouseEvent', { ...coords, type, button: 'left', clickCount: 1 })
  }
}
const saveUrl = (name, url) => writeFileSync(resolve(out, name), Buffer.from(url.split(',')[1], 'base64'))

async function renderFixtures() {
  const { setLang } = await import('/src/lib/i18n.js')
  const { activityShareData, buildShareModel, SHARE_FAMILIES, shareAvailability, stickerMetricIds } =
    await import('/src/lib/workout-sharing/model.js')
  const { renderWorkoutCanvas, renderWorkoutPng } = await import('/src/lib/workout-sharing/render.js')
  const { sharingText } = await import('/src/lib/workout-sharing/strings.js')
  await setLang('es')
  const fail = label => { throw new Error(label) }
  const day = '2026-11-30'
  const start = new Date(day + 'T07:12:00').getTime()
  const entry = (id, n, loads) => ({ id, n, sets: loads.map(([w, r]) => ({ w, r, done: true })) })
  const squat = (loads) => entry('squat', 'Sentadilla con barra', loads)
  const previous = { id: 'past', start: start - 86400000, entries: [squat([[165, 2]])] }
  const strength = { id: 'present', d: day, start, end: start + 3150000, prs: ['squat'],
    entries: [squat([[110, 8], [125, 8], [145, 6], [165, 3], [170, 2]]),
      entry('press', 'Press de banca', [[80, 8], [80, 8], [80, 8], [90, 6]]),
      entry('row', 'Remo con mancuerna', [[40, 10], [40, 10], [40, 10]])] }
  const running = { d: day, at: start, sport: 'run', min: 46, km: 10.2, kcal: 648, avgHr: 162, maxHr: 176,
    laps: [281, 278, 276, 275, 271, 272, 270, 270, 267, 264] }
  const hybrid = { ...strength, prs: [], entries: [...strength.entries,
    { id: 'treadmill', n: 'Cinta', target: { mode: 'cardio' }, sets: [{ km: 4, min: 20, done: true }] },
    { id: 'bicycle', n: 'Bicicleta', target: { mode: 'cardio' }, sets: [{ km: 8, min: 25, done: true }] }] }
  const state = { unit: 'kg', workouts: [previous, strength] }

  // Synthetic local photo fixture. The colors have enough contrast to detect crop changes.
  const photo = document.createElement('canvas')
  photo.width = 720
  photo.height = 900
  const scene = photo.getContext('2d')
  const sky = scene.createLinearGradient(0, 0, 0, 620)
  sky.addColorStop(0, '#274c67')
  sky.addColorStop(1, '#edc49b')
  scene.fillStyle = sky
  scene.fillRect(0, 0, 720, 900)
  const ridge = (y, color, a, angle) => {
    scene.fillStyle = color
    scene.beginPath()
    scene.moveTo(0, 900)
    for (let x = 0; x <= 720; x += 4) {
      scene.lineTo(x, y + Math.sin(x / 173 + angle) * a + Math.sin(x / 21 + angle) * 5 + Math.sin(x / 6) * 1.1)
    }
    scene.lineTo(720, 900)
    scene.fill()
  }
  ridge(432, '#63717a', 87, .8)
  ridge(510, '#465864', 87, 1.5)
  ridge(610, '#334949', 62, -.5)
  ridge(708, '#47594a', 36, 2.4)
  scene.fillStyle = '#977c5b'
  scene.beginPath()
  scene.moveTo(94, 900)
  scene.bezierCurveTo(276, 811, 578, 792, 380, 712)
  scene.bezierCurveTo(619, 765, 436, 843, 374, 900)
  scene.fill()
  scene.fillStyle = '#fff3d221'
  for (let i = 0; i < 35000; i++) scene.fillRect(i * 3967 % 727, i * 5927 % 907, .8, .8)
  const photoData = { width: photo.width, height: photo.height, image: photo }

  const board = document.createElement('canvas')
  board.width = 1600
  board.height = 2040
  const paint = board.getContext('2d')
  const sheets = {}
  const emitted = []
  for (const [name, input, source] of [['fuerza', strength, 'workout'], ['running', running, 'sport'], ['hibrido', hybrid, 'workout']]) {
    paint.fillStyle = '#151619'
    paint.fillRect(0, 0, board.width, board.height)
    paint.font = '750 35px system-ui'
    paint.fillStyle = '#fff'
    paint.fillText(`VANT Workout Sharing / ${name === 'hibrido' ? 'híbrido' : name}`, 24, 54)
    paint.font = '19px system-ui'
    paint.fillStyle = '#cbcbd1'
    paint.fillText('Datos sintéticos para revisión · cuadrícula solo de previsualización', 24, 82)
    const data = activityShareData(input, state, source)
    const base = buildShareModel(data)
    const families = SHARE_FAMILIES.flatMap(family => family.id === '06'
      ? [[family, { variant: 'purpose' }], [family, { variant: 'stronger' }]]
      : family.id === '08'
        ? [[family, {}], [family, { variant: 'solid' }]]
        : [[family, family.id === '10' ? { photo: photoData, note: 'Un día más.' } : {}]])
    for (const [index, [family, options]] of families.entries()) {
      const model = buildShareModel(data, { ...options, metricIds: stickerMetricIds(family, base) })
      const x = 24 + (index % 3) * 520
      const y = 112 + Math.floor(index / 3) * 320
      const unavailable = shareAvailability(family.id, model, options)
      for (let i = 0; i < 31; i++) {
        for (let j = 0; j < 17; j++) {
          paint.fillStyle = (i + j) % 2 ? '#26282c' : '#303236'
          paint.fillRect(x + i * 16, y + j * 16, 16, 16)
        }
      }
      paint.font = '600 22px system-ui'
      paint.fillStyle = '#fff'
      paint.fillText(sharingText(family.name) + (options.variant ? ` · ${sharingText(options.variant === 'solid' ? 'report' : options.variant)}` : ''), x, y + 301, 490)
      const output = await renderWorkoutPng(family.id, model, options)
      if (unavailable) {
        if (output) fail('Unexpected availability')
        paint.font = '19px system-ui'
        paint.fillText(sharingText(unavailable === 'record' ? 'noRecord' : unavailable), x + 35, y + 138)
        continue
      }
      if (!output?.blob.size || output.blob.type !== 'image/png') fail('Missing PNG: ' + family.id)
      const bitmap = await createImageBitmap(output.blob)
      const { width, height } = bitmap
      if (width !== output.width || height !== output.height) fail('Wrong PNG dimensions')
      const canvas = new OffscreenCanvas(width, height)
      const sample = canvas.getContext('2d')
      sample.drawImage(bitmap, 0, 0)
      const { data: rgba } = sample.getImageData(0, 0, width, height)
      const alpha = (px, py) => rgba[(py * width + px) * 4 + 3]
      for (let col = 0; col < width; col++) {
        if (alpha(col, 0) || alpha(col, height - 1)) fail('Opaque outer row: ' + family.id)
      }
      for (let row = 0; row < height; row++) {
        if (alpha(0, row) || alpha(width - 1, row)) fail('Opaque outer column: ' + family.id)
      }
      let opaque = 0
      let clear = 0
      for (let i = 3; i < rgba.length; i += 4) {
        if (rgba[i] === 0) clear++
        if (rgba[i] === 255) opaque++
      }
      if (!clear || (family.id !== '02' && !opaque)) fail('Missing pixels: ' + family.id)
      if (['05', '06'].includes(family.id) && clear < width * height * .55) fail('Typography background is filled')
      if (['07', '09', '10'].includes(family.id) && alpha(width >> 1, height >> 1) !== 255) fail('Missing solid interior: ' + family.id)
      const zoom = Math.min(444 / width, 248 / height)
      paint.drawImage(bitmap, x + 248 - width * zoom / 2, y + 136 - height * zoom / 2, width * zoom, height * zoom)
      bitmap.close()
      emitted.push(`${name}/${family.id}${options.variant ? '-' + options.variant : ''} ${width}×${height}`)
    }
    sheets[name] = board.toDataURL('image/jpeg', .9)
  }
  const noData = activityShareData({ sport: 'other', min: 2440 }, state, 'sport')
  for (const family of SHARE_FAMILIES.filter(f => !f.record && !f.photo)) {
    const model = buildShareModel(noData)
    if (model.metrics.length !== 1 || model.series.length || model.rows.length) fail('Unavailable metrics leaked')
    if (!shareAvailability(family.id, model, {}) && !(await renderWorkoutCanvas(family.id, model))) fail('Missing duration-only sticker')
  }
  const extreme = activityShareData({ ...strength, end: start + 108000000, entries: [
    entry('custom', 'Nombre extremadamente largo '.repeat(14), Array.from({ length: 120 }, (_, i) => [1000 + i * 2, 30])),
  ] }, state)
  const extremeModel = buildShareModel(extreme)
  const details = await renderWorkoutCanvas('07', extremeModel, { details: true })
  if (details.height > 1920 || extremeModel.rows.length !== 120) fail('Long receipt overflow')
  const editorial = buildShareModel(activityShareData(running, state, 'sport'))
  const opt = { ink: 'black', photo: photoData, pan: { x: .2, y: -.7, zoom: 1.4 }, headline: 'Una frase editorial propia para el entrenamiento'.repeat(2) }
  const sticker = await renderWorkoutPng('06', editorial, opt)
  const story = await renderWorkoutPng('06', editorial, { ...opt, composition: true })
  if (sticker.blob.type !== 'image/png' || !sticker.blob.size || story.height !== 1920 || story.width !== 1080) fail('PNG format or dimensions')
  const runningData = activityShareData(running, state, 'sport')
  for (const family of SHARE_FAMILIES.filter(f => Number(f.id) >= 11)) {
    const options = { metricIds: stickerMetricIds(family, buildShareModel(runningData)) }
    const model = buildShareModel(runningData, options)
    const exportTone = async ink => {
      const { blob } = await renderWorkoutPng(family.id, model, { ink })
      const image = await createImageBitmap(blob)
      const canvas = new OffscreenCanvas(image.width, image.height)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const { data } = ctx.getImageData(0, 0, image.width, image.height)
      image.close()
      let black = 0
      let white = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 255) continue
        if (data[i] < 20 && data[i + 1] < 20 && data[i + 2] < 20) black++
        if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) white++
      }
      return { black, white }
    }
    const light = await exportTone('white')
    const dark = await exportTone('black')
    if (!(light.white > dark.white + 200 && dark.black > light.black + 200)) fail('Ink did not change: ' + family.id)
  }
  window.qaActivity = running
  window.qaWorkout = strength
  return { sheets, emitted, version: navigator.userAgent }
}

async function showGallery() {
  const { default: refresh } = await import('/@react-refresh')
  refresh.injectIntoGlobalHook(window)
  window.$RefreshReg$ = () => {}
  window.$RefreshSig$ = () => type => type
  window.__vite_plugin_react_preamble_installed__ = true
  const entry = await fetch('/src/main.jsx').then(response => response.text())
  const moduleUrl = name => entry.match(new RegExp('"/[^"]*/' + name + '\\.js[^"]*"'))?.[0].slice(1, -1)
  const { default: { createElement } } = await import(moduleUrl('react'))
  const { default: { createRoot } } = await import(moduleUrl('react-dom_client'))
  const { default: WorkoutStickers } = await import('/src/components/WorkoutStickers.jsx')
  await import('/src/index.css?import')
  document.body.innerHTML = '<main class="sheet" style="position:relative;width:100%;height:100dvh;max-height:none;overflow-y:auto;animation:none;margin:0;padding:16px"><div id="qa-gallery"></div></main>'
  document.documentElement.dataset.theme = 'dark'
  createRoot(document.getElementById('qa-gallery')).render(createElement(WorkoutStickers, { session: window.qaActivity, source: 'sport' }))
}

try {
  const navigation = await chrome.send('Page.navigate', { url: origin + '/src/lib/workout-sharing/strings.js' })
  if (navigation.errorText) throw new Error(navigation.errorText)
  await waitFor(origin => location.origin === origin && document.readyState === 'complete', origin)
  await chrome.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: false })
  const { sheets, emitted, version } = await evaluate(renderFixtures)
  for (const [name, url] of Object.entries(sheets)) saveUrl(`previews-${name}.jpg`, url)
  console.log(`${emitted.length} sticker/variant exports passed real Canvas alpha checks. All five new stickers passed light/dark ink checks.`)
  console.log(version)
  await evaluate(showGallery)
  const classic = await evaluate(async () => {
    const { shareCardPng } = await import('/src/components/ShareWorkout.jsx')
    const { shareCardModel, shownElements } = await import('/src/lib/share-card.js')
    const model = shareCardModel(window.qaWorkout, { nameOf: entry => entry.n })
    const png = await shareCardPng(model, { template: 'classic', format: 'story', look: 'dark', show: shownElements() })
    return png?.type === 'image/png' && png.size > 0
  })
  if (!classic) throw new Error('Classic sharing no longer exports PNG.')
  console.log('Classic sharing still exports a PNG.')
  const coords = await waitFor(() => {
    const button = document.querySelector('[data-sticker="01"] .vant-sticker-preview:not(:disabled)')
    if (!button?.querySelector('img')?.complete) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })
  await chrome.send('Page.bringToFront')
  await click(coords)
  await waitFor(() => document.querySelector('[data-sticker="01"] [role="status"]')?.textContent.includes('Sticker copiado.'))
  await chrome.send('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] })
  const verified = await evaluate(async () => {
    const current = document.querySelector('[data-sticker="01"] .vant-sticker-preview img')
    const item = (await navigator.clipboard.read()).find(i => i.types.includes('image/png'))
    if (!item) return false
    const preview = await fetch(current.src).then(response => response.blob())
    const png = await item.getType('image/png')
    const pixels = async blob => {
      const bitmap = await createImageBitmap(blob)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    }
    const [a, b] = await Promise.all([pixels(preview), pixels(png)])
    return a.length === b.length && a.every((v, i) => v === b[i])
  })
  if (!verified) throw new Error('Clipboard PNG differs from the current preview.')
  console.log('Trusted Chrome click produced clipboard PNG with pixels identical to the live preview.')
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  saveUrl('gallery-mobile-chrome.png', 'data:image/png;base64,' + data)

  // The actual download is the exact encoded blob that the preview uses.
  const downloads = mkdtempSync(resolve(out, 'downloads-'))
  try {
    await chrome.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
    const { expected, coords } = await evaluate(async () => {
      const link = document.querySelector('[data-sticker="01"] a[download]')
      const blob = await fetch(link.href).then(response => response.blob())
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
      const rect = link.getBoundingClientRect()
      return { expected: Array.from(hash, n => n.toString(16).padStart(2, '0')).join(''),
        coords: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } }
    })
    await click(coords)
    const file = resolve(downloads, 'vant-workout.png')
    for (let tries = 0; tries < 80 && !existsSync(file); tries++) await new Promise(done => setTimeout(done, 100))
    if (!existsSync(file)) throw new Error('PNG download missing: ' + readdirSync(downloads).join(', '))
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== expected) throw new Error('Downloaded PNG differs from the preview.')
    console.log('Saved the same PNG bytes using the download action.')
  } finally {
    rmSync(downloads, { recursive: true, force: true })
  }

  const geometry = () => {
    const sheet = document.querySelector('.sheet')
    const tiles = [...sheet.querySelectorAll('[data-sticker]')]
    return {
      height: sheet.scrollHeight,
      cards: tiles.map(tile => Math.round(tile.getBoundingClientRect().height)),
    }
  }
  const before = await evaluate(geometry)
  const firstPreview = await evaluate(() => document.querySelector('[data-sticker="01"] img')?.src)
  const imageAt = id => !!document.querySelector('[data-sticker="' + id + '"] .vant-sticker-preview img')?.complete
  for (const id of ['07', '08', '12', '15', '01']) {
    const top = await evaluate(id => {
      document.querySelector('[data-sticker="' + id + '"]').scrollIntoView({ block: 'center', behavior: 'instant' })
      return document.querySelector('.sheet').scrollTop
    }, id)
    await waitFor(imageAt, id)
    const after = await evaluate(geometry)
    const afterTop = await evaluate(() => document.querySelector('.sheet').scrollTop)
    if (JSON.stringify(before.cards) !== JSON.stringify(after.cards) || Math.abs(before.height - after.height) > 1 || Math.abs(top - afterTop) > 1) {
      throw new Error('Gallery geometry shifted while scrolling to ' + id + ': ' + JSON.stringify({ before, after }))
    }
  }
  if (await evaluate(() => document.querySelector('[data-sticker="01"] img')?.src) !== firstPreview) {
    throw new Error('Returning to the first sticker rendered it again.')
  }
  console.log('Mobile-sized sheet kept card heights and scroll range stable while loading previews and scrolling back.')

} finally {
  await chrome.close()
}
