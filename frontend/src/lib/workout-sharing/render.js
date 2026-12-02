import { roundRect } from '../card-draw.js'
import { photoRect } from '../share-card.js'
import { makeCanvas, toPng } from '../share-image.js'
import { drawIcon, wrapText } from '../workout-card.js'
import { t } from '../i18n-core.js'
import { drawVantWordmark, loadVantArtwork } from './brand.js'
import { shareAvailability } from './model.js'
import { sharingText as s, upper } from './strings.js'

const SANS = 'system-ui, sans-serif'
const SERIF = 'Georgia, serif'
const MONO = 'ui-monospace, Menlo, monospace'
const HAND = '"Bradley Hand", "Segoe Print", cursive'
const LIKE_FACE = { weight: 520 }
const SPORT = '"Arial Black", system-ui, sans-serif'
const WHITE = '#fff'
const DARK = '#191713'
const PAD = 12
const HEART = ['M12 20c-.4 0-.8-.1-1-.4l-6.2-6a4.6 4.6 0 0 1 0-6.6 4.4 4.4 0 0 1 6.2 0l1 1 1-1a4.4 4.4 0 0 1 6.2 0 4.6 4.6 0 0 1 0 6.6l-6.2 6c-.2.3-.6.4-1 .4Z']
const SPORT_ICONS = {
  figureRun: ['M16.1 4.9a1.9 1.9 0 1 0-3.8 0 1.9 1.9 0 1 0 3.8 0', 'M13.4 9.1 9.6 11.4l1.7 3.3-2.4 5.4M13.4 9.1l3.4 1.5 1.4 3.4M11.3 14.7l4.3.9 1.5 4.5M9.6 11.4 6 10.2'],
  dumbbell: ['M5.9 7.9h3.2v8.2H5.9zM14.9 7.9h3.2v8.2h-3.2zM9.1 12h5.8M3.6 9.9v4.2M20.4 9.9v4.2'],
  flag: ['M5 22V4c5-5 9 3 15-1v11c-6 4-10-4-15 1'],
}

function font(size, { family = SANS, weight = 500, italic = false } = {}) {
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`
}

function drawing(ctx, w, h, ink, locale, artwork) {
  const measure = (value, size, style) => {
    ctx.font = font(size, style)
    return ctx.measureText(value).width
  }
  const text = (value, x, y, width, size, style = {}) => {
    if (!value) return
    const measured = measure(value, size, style)
    // Keep italic overhang inside each column. Abbreviate long labels before they become illegible.
    const available = Math.max(1, width - (style.italic ? size * 0.12 : 0))
    const minimum = Math.min(size, size >= 50 ? 24 : 11)
    const fitted = Math.min(size, size * available / (measured || 1))
    ctx.font = font(Math.max(minimum, fitted), style)
    if (fitted < minimum) {
      const chars = Array.from(value)
      let low = 0
      let high = chars.length
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        if (ctx.measureText(chars.slice(0, mid).join('') + '…').width <= available) low = mid
        else high = mid - 1
      }
      value = chars.slice(0, low).join('').trimEnd() + '…'
    }
    ctx.fillStyle = style.color || ink
    ctx.textAlign = style.align || 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(value, x, y)
  }
  const label = (value, x, y, width, style) => text(upper(value, locale), x, y, width, 13, { weight: 750, ...style })
  const brand = (x, y, align) => drawVantWordmark(ctx, artwork[ink === WHITE ? 0 : 1], x, y, align)
  const rect = (x, y, width, height, radius, fill, stroke) => {
    roundRect(ctx, x, y, width, height, radius)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  const line = (x, y, end, to = y, dash = false) => {
    ctx.save()
    ctx.globalAlpha *= 0.4
    ctx.strokeStyle = ink
    ctx.lineWidth = 1
    ctx.setLineDash(dash ? [3, 3] : [])
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(end, to)
    ctx.stroke()
    ctx.restore()
  }
  const grad = (height, top, bottom) => {
    const g = ctx.createLinearGradient(0, 0, w * 0.12, height)
    g.addColorStop(0, top)
    g.addColorStop(1, bottom)
    return g
  }
  const icon = (paths, x, y, size, fill = false, color = ink) => drawIcon(ctx, paths, { x, y, size, color, fill })
  return { ctx, w, h, ink, text, label, line, rect, brand, grad, measure, icon, artwork }
}

const values = metrics => metrics.map(m => m.inline || m.value).join(' · ')
const heading = model => model.title || s('hybrid')

function statColumns(d, metrics, x, y, w, style = {}) {
  const col = w / metrics.length
  metrics.forEach((m, i) => {
    const start = x + i * col
    if (i) d.line(start - 10, y - 10, start - 10, y + 34)
    d.label(m.label, start, y, col - 18, style)
    d.text(m.value, start, y + 29, col - 18, 26, { weight: 780, ...style })
  })
}

function message(d, m) {
  const { w, ctx } = d
  const primary = m.selected[0]
  const message = s('completed')
  const headline = primary ? message + ' ' + (primary.inline || primary.value) : message
  const secondary = values(m.selected.slice(1, 3))
  d.brand(w - 26, 17, 'right')
  d.rect(0, 28, w - 8, 56, 28, d.grad(85, '#1599f9', '#0076df'))
  ctx.fillStyle = '#0076df'
  ctx.beginPath()
  ctx.moveTo(w - 38, 71)
  ctx.quadraticCurveTo(w - 30, 85, w, 84)
  ctx.quadraticCurveTo(w - 12, 80, w - 10, 65)
  ctx.fill()
  d.text(headline, (w - 8) / 2, 63, w - 42, 23, { align: 'center', color: WHITE })
  d.text(secondary, w - 23, 108, w - 24, 18, { align: 'right' })
}

function notification(d, m) {
  const { w, h } = d
  const light = d.ink !== WHITE
  d.rect(0, 0, w, h, 26, light ? d.grad(h, '#fffffff2', '#dfdfe7ed') : d.grad(h, 'rgba(91,91,97,.92)', 'rgba(39,39,43,.90)'),
    light ? '#00000030' : '#ffffff42')
  d.ctx.drawImage(d.artwork[2], 15, (h - 48) / 2, 48, 48)
  d.label(heading(m), 77, 25, 95)
  d.text(m.time || m.date, w - 18, 25, w - 175, 13, { align: 'right', color: light ? '#393941' : '#ededee' })
  d.text(s('completed'), 77, 51, w - 95, 23, { weight: 750 })
  d.text(values(m.selected.slice(0, 3)), 77, 77, w - 95, 17)
}

function like(d, m) {
  const { w, ctx } = d
  const primary = m.selected[0]?.inline || m.selected[0]?.value || s('done')
  const width = d.measure(primary, 39, LIKE_FACE)
  d.brand(w / 2, 17, 'center')
  d.rect(0, 29, w, 67, 33, '#fa003f')
  ctx.fillStyle = '#fa003f'
  ctx.beginPath()
  ctx.moveTo(w / 2 - 17, 94)
  ctx.lineTo(w / 2 - 3, 108)
  ctx.quadraticCurveTo(w / 2, 111, w / 2 + 3, 108)
  ctx.lineTo(w / 2 + 17, 94)
  ctx.fill()
  const left = Math.max(15, (w - Math.min(w - 75, width) - 49) / 2)
  d.icon(HEART, left, 44, 38, true, WHITE)
  d.text(primary, left + 49, 75, w - left - 65, 39, { ...LIKE_FACE, color: WHITE })
  d.text(values(m.selected.slice(1, 3)), w / 2, 137, w - 10, 19, { align: 'center' })
}

function live(d, m) {
  const { w, h } = d
  const light = d.ink !== WHITE
  d.rect(0, 0, w, h, 29, light ? d.grad(h, '#fffffff4', '#e6e6edf2') : d.grad(h, '#242426f5', '#09090cf2'),
    light ? '#00000035' : '#ffffff62')
  d.rect(19, 17, 36, 36, 9, light ? '#00000013' : '#ffffff18')
  d.icon(SPORT_ICONS[m.icon] || SPORT_ICONS.flag, 25, 23, 24)
  d.label(heading(m), 66, 39, 166)
  d.rect(w - 154, 21, 135, 25, 12, light ? '#00000016' : '#ffffff25')
  d.label('✓ ' + s('done'), w - 86, 38, 119, { align: 'center' })
  const [primary, ...rest] = m.selected
  d.text(primary?.value || s('done'), 20, 105, w - 40, 52, { weight: 850 })
  d.brand(w - 20, h - 14, 'right')
  if (rest.length) statColumns(d, rest.slice(0, 3), 20, 134, w - 28)
}

function sport(d, m) {
  const { w } = d
  const labelWidth = Math.min(w * .47, d.measure(upper(heading(m), m.locale), 13, { weight: 750 }))
  d.label(heading(m), 5, 26, w * .47)
  d.line(20 + labelWidth, 21, w - 70)
  d.brand(w - 4, 26, 'right')
  const [primary, ...rest] = m.selected
  const style = { family: SPORT, italic: true, weight: 950 }
  d.text(primary?.value || s('done'), 2, 139, w - 8, 115, style)
  if (rest.length) statColumns(d, rest.slice(0, 3), 5, 175, w, style)
}

function editorial(d, m, o, { headline, headlineSize, ruleY: y }) {
  const { w } = d
  const serif = { family: SERIF, italic: true }
  d.brand(1, 18)
  d.label(heading(m), w - 1, 18, w - 110, { align: 'right' })
  headline.forEach((line, i) => d.text(line, 0, 28 + (i + 1) * headlineSize, w - 4, headlineSize, { ...serif, italic: i > 0 || o.variant === 'stronger' }))
  d.line(0, y, w)
  const [primary, ...rest] = m.selected
  if (primary) {
    d.label(primary.label, 0, y + 27, w)
    d.text(primary.value, 0, y + 78, w - 4, 54, serif)
  }
  if (rest.length) {
    d.line(0, y + 91, w)
    statColumns(d, rest.slice(0, 3), 0, y + 114, w + 2, serif)
  }
}

function paper(d, shape) {
  const { ctx, w, h } = d
  ctx.save()
  if (shape) ctx.clip(shape)
  const wash = d.grad(h, '#fcf8ed', '#e4dacc')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, w, h)
  // Draw creases and fibers directly. Their pattern is independent of all session data.
  for (let i = 0; i < 5; i++) {
    const y = (i + 0.7) * h / 5.3
    const drift = (i % 2 ? -1 : 1) * w * 0.1
    const crease = ctx.createLinearGradient(0, y - 13, 0, y + 19)
    crease.addColorStop(0, '#ffffff00')
    crease.addColorStop(.42, '#fffdfa78')
    crease.addColorStop(.49, '#6c584c24')
    crease.addColorStop(1, '#6c584c00')
    ctx.fillStyle = crease
    ctx.beginPath()
    ctx.moveTo(0, y - 24)
    ctx.lineTo(w, y - 24 + drift)
    ctx.lineTo(w, y + 24 + drift)
    ctx.lineTo(0, y + 24)
    ctx.fill()
  }
  ctx.fillStyle = '#544a3513'
  for (let i = 0; i < 1150; i++) ctx.fillRect(((i * 6397) % 21523) / 21523 * w, ((i * 7477) % 25031) / 25031 * h, i % 9 === 0 ? 1.5 : .55, .65)
  ctx.restore()
}

function detailTable(d, rows, y, { inset = 20, family = MONO, label = '', valueLabel = '' } = {}) {
  const w = d.w - inset * 2
  if (label || valueLabel) {
    d.label(label, inset, y, w * .52, { family })
    d.label(valueLabel, d.w - inset, y, w * .44, { family, align: 'right' })
    y += 24
  }
  rows.forEach(r => {
    d.text(r.label, inset, y, w * .49, 16, { family })
    d.text(r.value, d.w - inset, y, w * .47, 16, { family, align: 'right' })
    y += 21
  })
  return y
}

function receipt(d, m, o, info) {
  const { w, h, ctx } = d
  const tear = new Path2D()
  tear.moveTo(0, 4)
  for (let x = 0; x <= w; x += 8) tear.lineTo(x, 1 + (x * x % 29) / 7)
  for (let x = w; x >= 0; x -= 8) tear.lineTo(x, h - 5 + (x * x % 29) / 7)
  tear.closePath()
  paper(d, tear)
  d.brand(w / 2, 38, 'center')
  d.label(s('receipt'), 23, 71, w * .51, { family: MONO })
  d.text([m.date, m.time].filter(Boolean).join(' · '), w - 23, 71, w * .39, 13, { family: MONO, align: 'right' })
  d.line(22, 84, w - 22, 84, true)
  d.text(upper(heading(m), m.locale), 23, 117, w - 46, 33, { family: MONO, weight: 850 })
  d.line(22, 130, w - 22, 130, true)
  let y = 155
  const stats = m.selected.slice(0, 6)
  if (m.type === 'strength' && stats.length >= 2) {
    statColumns(d, stats.slice(0, 3), 23, 152, w - 38, { family: MONO })
    y = detailTable(d, stats.slice(3), 211, { inset: 23 })
  } else {
    y = detailTable(d, stats, y, { inset: 23 })
  }
  if (info.rows.length) {
    d.line(22, y - 8, w - 22, y - 8, true)
    y = detailTable(d, info.rows, y + 13, {
      inset: 23,
      label: m.type === 'running' || info.rows[0].type === 'lap' ? s('lap') : t('Exercise'),
      valueLabel: info.rows[0].type === 'lap' ? t('Duration') : t('Sets'),
    })
    d.text(info.remaining ? '+ ' + m.number(info.remaining) : '', 23, y, w - 46, 15, { family: MONO })
  }
  d.line(22, h - 61, w - 22, h - 61, true)
  // Decorative barcode without an encoded identifier.
  ctx.fillStyle = d.ink
  for (let x = 52; x < w - 52; x += 6 + (x % 5)) ctx.fillRect(x, h - 47, 1 + x % 4, 28)
}

function chart(d, series, x, y, w, h, model) {
  const { ctx } = d
  const values = series.values
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const flat = hi === lo
  const min = flat ? lo * .9 : lo
  const max = flat ? hi * 1.1 : hi
  const plotX = x + 64
  const plotW = w - 65
  const step = plotW / (values.length - 1)
  d.label(s(series.id === 'laps' ? 'laps' : 'load') + ' (' + series.unit + ')', x, y - 14, w * .5)
  d.text(series.name, x + w, y - 14, w * .45, 14, { align: 'right' })
  for (const [n, yy] of [[max, y], [(min + max) / 2, y + h / 2], [min, y + h]]) {
    d.text(series.format(n), plotX - 7, yy + 4, 57, 12, { family: MONO, align: 'right' })
    d.line(plotX, yy, x + w)
  }
  ctx.beginPath()
  values.forEach((v, i) => {
    const xx = plotX + step * i
    const yy = y + h - (v - min) * h / (max - min)
    if (i === 0) ctx.moveTo(xx, yy)
    else ctx.lineTo(xx, yy)
  })
  ctx.strokeStyle = d.ink !== WHITE ? '#476434' : '#c2d489'
  ctx.lineWidth = 2
  ctx.stroke()
  d.text(model.number(1), plotX, y + h + 19, w / 8, 12, { family: MONO })
  d.text(model.number(values.length), x + w, y + h + 19, w / 8, 12, { family: MONO, align: 'right' })
  d.text(s(series.id === 'laps' ? 'lap' : 'set'), plotX + plotW / 2, y + h + 19, w / 2, 12, { align: 'center' })
}

function performance(d, m, o, info) {
  const { w, h } = d
  if (o.variant === 'solid') {
    d.rect(0, 0, w, h, 9, d.grad(h, '#1b1c1c', '#0b0d0d'), '#eeeeee48')
    d.line(13, 13, 33)
    d.line(13, 13, 13, 33)
    d.line(w - 13, h - 13, w - 33)
    d.line(w - 13, h - 13, w - 13, h - 33)
  }
  const x = 22
  d.brand(x, 29)
  d.line(88, 24, w * .65)
  d.text(m.date, w - x, 28, w * .31, 13, { family: MONO, align: 'right' })
  d.text(upper(s('performance'), m.locale), x, 76, w - x * 2, 46, { weight: 850 })
  d.label(heading(m), x, 101, w - x * 2)
  d.line(x, 116, w - x)
  let y = 142
  for (let i = 0; i < Math.min(6, m.selected.length); i += 3) {
    statColumns(d, m.selected.slice(i, Math.min(i + 3, 6)), x, y, w - x * 2)
    y += 65
  }
  if (info.series) {
    d.line(x, y - 12, w - x)
    chart(d, info.series, x, y + 32, w - x * 2, 84, m)
    y += 155
  }
  if (info.rows.length) {
    d.line(x, y - 12, w - x)
    y = detailTable(d, info.rows, y + 12, {
      inset: x, label: info.rows[0].type === 'lap' ? s('lap') : t('Exercise'),
      valueLabel: info.rows[0].type === 'lap' ? t('Duration') : t('Sets'),
    })
    d.text(info.remaining ? '+ ' + m.number(info.remaining) : '', x, y, w - x * 2, 15)
  }
}

function personalBest(d, m) {
  const { w, h } = d
  const r = m.record
  d.rect(0, 0, w, h, 29, d.grad(h, '#fffbf0', '#efe5d4'))
  d.brand(w / 2, 32, 'center')
  d.rect(w / 2 - 66, 46, 132, 31, 15, '#ffffff00', '#8b7b68')
  d.label(s('pb'), w / 2, 66, 116, { family: SERIF, align: 'center' })
  d.text(upper(r.name, m.locale), w / 2, 119, w - 66, 34, { family: SERIF, align: 'center', weight: 700 })
  d.line(35, 142, w - 35)
  d.text(upper(r.value, m.locale), w / 2, 252, w - 70, 110, { family: SERIF, align: 'center', weight: 700 })
  d.text(s('personalBest'), w / 2, 290, w - 78, 26, { family: SERIF, align: 'center', italic: true })
  d.line(35, 317, w - 35)
  statColumns(d, [
    { label: t('Previous'), value: r.previous },
    { label: s('gain'), value: r.improvement },
    ...(m.date ? [{ label: t('Date'), value: m.date }] : []),
  ], 36, 347, w - 60, { family: SERIF })
}

function drawPhoto(ctx, photo, x, y, w, h, pan) {
  const crop = photoRect(photo.width, photo.height, w, h, pan)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(photo.image, x + crop.x, y + crop.y, crop.w, crop.h)
  ctx.restore()
}

function polaroid(d, m, o) {
  const { w, h, ctx } = d
  const frameW = w - 44
  const frameH = h - 43
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.rotate(-.045)
  ctx.translate(-frameW / 2, -frameH / 2 + 5)
  const frame = drawing(ctx, frameW, frameH, DARK, m.locale, d.artwork)
  const edge = new Path2D()
  edge.rect(0, 0, frameW, frameH)
  paper(frame, edge)
  const photoH = frameW - 28
  frame.rect(14, 18, photoH, photoH, 0, '#d6d1c7')
  drawPhoto(ctx, o.photo, 14, 18, photoH, photoH, o.pan)
  frame.rect(frameW / 2 - 67, -11, 134, 31, 2, '#e9e0cbd9')
  frame.brand(frameW / 2, 10, 'center')
  const y = photoH + 53
  frame.text(t('Training'), 16, y, frameW * .52, 32, { family: HAND, italic: true })
  frame.text(m.date, frameW - 14, y, frameW * .42, 16, { family: HAND, align: 'right' })
  frame.line(15, y + 9, frameW - 15)
  statColumns(frame, m.selected.slice(0, 3), 19, y + 29, frameW - 26, { family: HAND, italic: true })
  const noteY = y + (m.selected.length ? 87 : 44)
  frame.text(o.note?.trim(), 19, noteY, frameW - (m.record ? 88 : 38), 21, { family: HAND, italic: true })
  if (m.record) {
    frame.rect(frameW - 69, noteY - 17, 51, 23, 11, '#ffffff00', DARK)
    frame.label(s('pb'), frameW - 43, noteY - 1, 44, { align: 'center', family: HAND })
  }
  ctx.restore()
}

const HIGHLIGHT_FACE = { weight: 600 }
const BADGE_FACE = { weight: 750 }
const BADGE_SIZE = 49
const badgeText = model => model.metrics.find(metric => metric.id === 'energy')?.display || ''
const SPRINT_FACE = { family: SPORT, italic: true, weight: 950 }
const highlightValue = model => model.selected.map(metric => metric.compact || metric.value).join(', ')

function highlight(d, m) {
  const { w } = d
  const yellow = '#ffbc00'
  d.brand(w / 2, 15, 'center')
  d.rect(18, 44, w - 36, 50, 2, d.ink === WHITE ? '#ffbd0042' : '#ffbd006b')
  for (const [x, y] of [[18, 34], [w - 18, 104]]) {
    d.rect(x - 2, 44, 4, 50, 2, yellow)
    d.rect(x - 11, y - 11, 22, 22, 11, yellow)
  }
  d.text(highlightValue(m), w / 2, 79, w - 52, 33, { ...HIGHLIGHT_FACE, align: 'center' })
}

function badge(d, m) {
  const { ctx, w, h } = d
  const markX = w - 29
  const markY = h / 2
  d.text(badgeText(m), 4, markY + 17, w - 72, BADGE_SIZE, BADGE_FACE)

  // Round lobes echo the reference, with a broad check centered on the blue seal.
  ctx.beginPath()
  const points = 160
  for (let i = 0; i < points; i++) {
    const angle = -Math.PI / 2 + i * 2 * Math.PI / points
    const radius = 25.4 + 1.8 * Math.cos(10 * (angle + Math.PI / 2))
    const x = markX + radius * Math.cos(angle)
    const y = markY + radius * Math.sin(angle)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fillStyle = '#0086ff'
  ctx.fill()

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(markX - 10, markY + 1)
  ctx.lineTo(markX - 3, markY + 8)
  ctx.lineTo(markX + 11, markY - 6)
  ctx.strokeStyle = WHITE
  ctx.lineWidth = 5.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.restore()
}

function lapList(d, m, o, { laps, remaining, fastest }) {
  const { w } = d
  d.brand(4, 17)
  laps.forEach((row, index) => {
    const y = 65 + index * 48
    d.text(upper(s('lap'), m.locale) + ' ' + row.label, 4, y, w * .48, 25, { family: MONO, weight: 650 })
    d.text(row.compact, w - 3, y + 1, w * .46, 33, {
      family: MONO, weight: 750, align: 'right', color: row === fastest ? d.ink === WHITE ? '#ff4566' : '#c10030' : d.ink,
    })
  })
  if (remaining) d.text('+ ' + m.number(remaining), w - 3, d.h - 9, w * .46, 17, { align: 'right' })
}

function distancePace(d, m) {
  const { w } = d
  d.brand(w - 3, 15, 'right')
  d.text(upper(m.selected[0]?.value || '', m.locale), 4, 101, w - 10, 86, SPRINT_FACE)
  d.text(upper(m.selected[1]?.value || '', m.locale), 4, 167, w - 10, 66, SPRINT_FACE)
}

function compactSport(d, m) {
  const { w } = d
  d.brand(w - 3, 15, 'right')
  const [primary, ...rest] = m.selected
  d.text(upper(primary?.value || '', m.locale), 4, 104, w - 10, 96, SPRINT_FACE)
  rest.forEach((metric, index) => {
    const column = w / rest.length
    const display = metric.compact || metric.value
    d.text(upper(display, m.locale), column * (index + .5), 149, column - 12, 31, { ...SPRINT_FACE, align: 'center' })
  })
}

const paint = { '01': message, '02': notification, '03': like, '04': live, '05': sport, '06': editorial,
  '07': receipt, '08': performance, '09': personalBest, '10': polaroid, '11': highlight, '12': badge, '13': lapList, '14': distancePace, '15': compactSport }

function layout(id, model, options, measure) {
  const m = model
  const selected = m.selected.length
  const rows = m.rows.slice(0, options.details ? 36 : id === '08' ? 6 : 9)
  const remaining = m.rows.length - rows.length
  const series = m.series.find(series => series.values.length > 1)
  const secondary = selected > 1
  const primary = m.selected[0]?.inline || m.selected[0]?.value || s('done')
  switch (id) {
    case '01': {
      const headline = measure(s('completed') + (selected ? ' ' + primary : ''), 23)
      return { w: Math.min(574, Math.max(260, headline + 44)), h: secondary ? 114 : 88 }
    }
    case '02': return { w: 428, h: selected ? 94 : 70 }
    case '03': return { w: Math.min(440, Math.max(128, measure(primary, 39, LIKE_FACE) + 78)), h: secondary ? 143 : 114 }
    case '04': return { w: 455, h: secondary ? 192 : 133 }
    case '05': return { w: 480, h: secondary ? 216 : 150 }
    case '06': {
      const title = upper(options.headline?.trim() || s(options.variant === 'stronger' ? 'stronger' : 'purpose'), m.locale).replace(/\s+/g, ' ')
      const words = title.split(' ')
      let headlineSize = 54
      let headline = [title]
      if (words.length > 1) {
        const serif = { family: SERIF, italic: true }
        for (; headlineSize > 24; headlineSize -= 6) {
          headline = wrapText(title, 418, value => measure(value, headlineSize, serif), 3)
          if (headline.join(' ') === title) break
        }
        if (headline.join(' ') !== title) {
          const middle = Math.ceil(words.length / 2)
          headline = [words.slice(0, middle).join(' '), words.slice(middle).join(' ')]
        } else if (headline.length === 1) {
          headline = [words.slice(0, -1).join(' '), words.at(-1)]
        }
      }
      const ruleY = 42 + headline.length * headlineSize
      return { w: 440, h: ruleY + (secondary ? 151 : selected ? 90 : 2), headline, headlineSize, ruleY }
    }
    case '07': {
      const summary = m.type === 'strength' && selected >= 2 ? 56 + Math.max(0, selected - 3) * 21 : selected * 21
      return { w: 400, h: 225 + summary + (rows.length ? 46 + rows.length * 21 : 0), rows, remaining }
    }
    case '08': return { w: 506, h: 150 + Math.ceil(selected / 3) * 65 + (series ? 155 : 0)
      + (rows.length ? 49 + rows.length * 21 : 0), rows, remaining, series }
    case '09': return { w: 450, h: 402 }
    case '10': return { w: 424, h: 564 - (!selected ? 43 : 0) - (!options.note?.trim() && !m.record ? 23 : 0) }
    case '11': return { w: Math.min(550, Math.max(175, measure(highlightValue(m), 33, HIGHLIGHT_FACE) + 58)), h: 117 }
    case '12': return { w: Math.min(550, Math.ceil(measure(badgeText(m), BADGE_SIZE, BADGE_FACE) + 76)), h: 69 }
    case '13': {
      const available = m.rows.filter(row => row.type === 'lap')
      const laps = available.slice(0, 10)
      const remaining = available.length - laps.length
      const fastest = available.reduce((best, row) => row.seconds < best.seconds ? row : best)
      return { w: 290, h: 36 + laps.length * 48 + (remaining ? 24 : 0), laps, remaining, fastest }
    }
    case '14': return { w: 460, h: secondary ? 181 : 112 }
    case '15': return { w: 460, h: secondary ? 160 : 112 }
    default: throw new Error('template')
  }
}

/** Paints a single composition. The returned canvas includes a clear border in sticker mode. */
export async function renderWorkoutCanvas(id, model, options = {}) {
  if (shareAvailability(id, model, options)) return null
  const artwork = await loadVantArtwork()
  // A small separate context keeps measurements independent of export scale and canvas resizing.
  const probe = makeCanvas(1, 1, SANS)
  if (!probe) return null
  const { measure } = drawing(probe.ctx, 1, 1)
  const size = layout(id, model, options, measure)
  const { w, h } = size
  const composition = id === '06' && options.composition && options.photo
  const scale = Math.min(4, (h > 585 ? 1920 : 1200) / (Math.max(w, h) + 2 * PAD))
  const surface = makeCanvas(composition ? 1080 : Math.ceil((w + 2 * PAD) * scale),
    composition ? 1920 : Math.ceil((h + 2 * PAD) * scale), SANS)
  if (!surface) return null
  const { ctx, canvas } = surface
  const paper = ['07', '09', '10'].includes(id)
  const black = options.ink === 'black' && !(id === '08' && options.variant === 'solid')
  const ink = paper ? DARK : black ? '#000' : WHITE
  if (composition) {
    ctx.fillStyle = '#eae1d4'
    ctx.fillRect(0, 0, 1080, 1920)
    drawPhoto(ctx, options.photo, 0, 0, 1080, 1920, options.pan)
    ctx.fillStyle = ink !== WHITE ? '#fff4e8bd' : '#08080ab3'
    ctx.fillRect(0, 1920 - (h + 52) * 2, 1080, (h + 52) * 2)
    ctx.translate((1080 - w * 2) / 2, 1920 - (h + 26) * 2)
    ctx.scale(2, 2)
  } else {
    ctx.scale(scale, scale)
    ctx.translate(PAD, PAD)
  }
  paint[id](drawing(ctx, w, h, ink, model.locale, artwork), model, options, size)
  return canvas
}

export async function renderWorkoutPng(id, model, options) {
  const canvas = await renderWorkoutCanvas(id, model, options)
  if (!canvas) return null
  const blob = await toPng(canvas)
  const result = blob ? { blob, width: canvas.width, height: canvas.height } : null
  canvas.width = 0
  canvas.height = 0
  return result
}
