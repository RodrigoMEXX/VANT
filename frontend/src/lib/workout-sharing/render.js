import { renderReceipt } from './receipt/receipt.mjs'
import { roundRect } from '../card-draw.js'
import { photoRect } from '../share-card.js'
import { makeCanvas, toPng } from '../share-image.js'
import { drawIcon, wrapText } from '../workout-card.js'
import { t } from '../i18n-core.js'
import { drawVantWordmark, loadVantArtwork } from './brand.js'
import { shareAvailability } from './model.js'
import { sharingText as s, upper } from './strings.js'
import { creativeColor, studioFace, studioFont, previewInk, studioDesign } from './creative.js'
import './creative-fonts.css'
import { MESSAGE_FONT, messageContent, messageLines, messageTypeface } from './message.js'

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

function drawing(ctx, w, h, ink, locale, artwork, face = null, color = '') {
  const fittedFont = (size, style) => face && size >= 16 ? studioFont(face, size) : font(size, style)
  const measure = (value, size, style) => {
    ctx.font = fittedFont(size, style)
    return ctx.measureText(value).width
  }
  const text = (value, x, y, width, size, style = {}) => {
    if (!value) return
    const measured = measure(value, size, style)
    // Keep italic overhang inside each column. Abbreviate long labels before they become illegible.
    const available = Math.max(1, width - (style.italic ? size * 0.12 : 0))
    const minimum = Math.min(size, size >= 50 ? 24 : 11)
    const fitted = Math.min(size, size * available / (measured || 1))
    ctx.font = face && size >= 16 ? studioFont(face, Math.max(minimum, fitted)) : font(Math.max(minimum, fitted), style)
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
    ctx.fillStyle = style.color || color || ink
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
    ctx.strokeStyle = color || ink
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
  return { ctx, w, h, ink, text, label, line, rect, brand, grad, measure, icon, artwork, face, color }
}

const shortLabel = (metric, locale) => metric.id === 'pace' && metric.label === s('elapsedPace')
  ? (locale.startsWith('es') ? 'Ritmo total' : 'Elapsed pace') : metric.label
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

function signature(d, m) {
  const { w } = d
  const primary = m.selected[0]
  const center = w / 2
  d.text(primary?.value || s('done'), center, 96, w - 12, 106, { family: '"VANT Hind", sans-serif', weight: 700, align: 'center' })
  d.label(primary?.label || heading(m), center, 124, w - 16, { align: 'center' })
}

function message(d, m, options, size) {
  const { w, ctx } = d
  const { headline, summary: secondary, original } = messageContent(m, options)
  const type = { family: MESSAGE_FONT, weight: 400 }
  if (!original) {
    const { lines, bubbleHeight } = size
    d.rect(0, 0, w - 8, bubbleHeight, 25, '#007AFF')
    ctx.fillStyle = '#007AFF'
    ctx.beginPath()
    ctx.moveTo(w - 38, bubbleHeight - 13)
    ctx.quadraticCurveTo(w - 30, bubbleHeight + 1, w, bubbleHeight)
    ctx.quadraticCurveTo(w - 12, bubbleHeight - 4, w - 10, bubbleHeight - 19)
    ctx.fill()
    lines.forEach((line, i) => d.text(line, (w - 8) / 2, 30 + i * 28, w - 42, 23, { ...type, align: 'center', color: WHITE }))
    d.text(secondary, w - 18, bubbleHeight + 24, w - 20, 17, { ...type, align: 'right' })
    return
  }
  d.ctx.save()
  d.ctx.translate(0, -22)
  d.rect(0, 28, w - 8, 56, 28, d.grad(85, '#1599f9', '#0076df'))
  ctx.fillStyle = '#0076df'
  ctx.beginPath()
  ctx.moveTo(w - 38, 71)
  ctx.quadraticCurveTo(w - 30, 85, w, 84)
  ctx.quadraticCurveTo(w - 12, 80, w - 10, 65)
  ctx.fill()
  d.text(headline, (w - 8) / 2, 63, w - 42, 23, { ...type, align: 'center', color: WHITE })
  d.text(secondary, w - 23, 108, w - 24, 18, { ...type, align: 'right' })
  d.ctx.restore()
}

function instagramDm(d, m, options, size) {
  const { w } = d
  const content = messageContent(m, options)
  const { headline, summary: secondary } = content
  // Keep the historical gradient, tail-free design and paired metric bubble.
  if (!content.original) {
    const { lines, bubbleHeight } = size
    d.rect(0, 0, w, bubbleHeight, 25, d.grad(bubbleHeight, '#a044e8', '#6349eb'))
    lines.forEach((line, i) => d.text(line, w / 2, 30 + 28 * i, w - 32, 23, { align: 'center', color: WHITE, weight: 500 }))
    if (secondary) {
      const bubbleWidth = Math.min(w, Math.max(100, d.measure(secondary, 19, { weight: 500 }) + 32))
      d.rect(w - bubbleWidth, bubbleHeight + 7, bubbleWidth, 42, 21, d.grad(bubbleHeight + 49, '#6740e8', '#435be6'))
      d.text(secondary, w - bubbleWidth / 2, bubbleHeight + 34, bubbleWidth - 28, 19, { align: 'center', color: WHITE, weight: 500 })
    }
    return
  }
  // Tail-free, grouped outgoing chat bubbles. No external icon, art or network asset.
  d.ctx.save()
  d.ctx.translate(0, -22)
  d.rect(0, 28, w, 57, 28, d.grad(88, '#a044e8', '#6349eb'))
  d.text(headline, w / 2, 64, w - 38, 23, { align: 'center', color: WHITE, weight: 500 })
  if (secondary) {
    const bubbleWidth = Math.min(w, Math.max(100, d.measure(secondary, 22, { weight: 500 }) + 42))
    d.rect(w - bubbleWidth, 91, bubbleWidth, 46, 23, d.grad(137, '#6740e8', '#435be6'))
    d.text(secondary, w - bubbleWidth / 2, 121, bubbleWidth - 34, 22, { align: 'center', color: WHITE, weight: 500 })
  }
  d.ctx.restore()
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
  d.ctx.save()
  d.ctx.translate(0, -22)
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
  d.ctx.restore()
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
  const [primary, ...rest] = m.selected
  const athletic = { family: '"VANT Studio condensed", sans-serif', weight: 700 }
  d.label(heading(m), 4, 19, w - 82)
  d.brand(w - 4, 18, 'right')
  d.text(upper(primary?.value || s('done'), m.locale), 3, 139, w - 10, 125, athletic)
  d.label(primary?.label || '', 5, 161, w - 10)
  if (rest.length) {
    d.line(5, 183, w - 5)
    const col = w / rest.length
    rest.forEach((metric, i) => {
      const x = i * col + 5
      d.text(metric.value, x, 227, col - 24, 38, athletic)
      d.label(shortLabel(metric, m.locale), x, 247, col - 24)
    })
  }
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
    const col = w / rest.length
    rest.forEach((metric, i) => {
      const x = i * col
      d.label(shortLabel(metric, m.locale), x, y + 108, col - 17)
      d.text(metric.value, x, y + 139, col - 17, 30, serif)
    })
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
  const frame = drawing(ctx, frameW, frameH, DARK, m.locale, d.artwork, d.face)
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
  d.ctx.save()
  d.ctx.translate(0, -23)
  d.rect(18, 44, w - 36, 50, 2, d.ink === WHITE ? '#ffbd0042' : '#ffbd006b')
  for (const [x, y] of [[18, 34], [w - 18, 104]]) {
    d.rect(x - 2, 44, 4, 50, 2, yellow)
    d.rect(x - 11, y - 11, 22, 22, 11, yellow)
  }
  d.text(highlightValue(m), w / 2, 79, w - 52, 33, { ...HIGHLIGHT_FACE, align: 'center' })
  d.ctx.restore()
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
  laps.forEach((row, index) => {
    const y = 36 + index * 48
    d.text(upper(s('lap'), m.locale) + ' ' + row.label, 4, y, w * .48, 25, { family: MONO, weight: 650 })
    d.text(row.compact, w - 3, y + 1, w * .46, 33, {
      family: MONO, weight: 750, align: 'right', color: row === fastest ? d.ink === WHITE ? '#ff4566' : '#c10030' : d.ink,
    })
  })
  if (remaining) d.text('+ ' + m.number(remaining), w - 3, d.h - 9, w * .46, 17, { align: 'right' })
}

function distancePace(d, m) {
  const { w } = d
  d.text(upper(m.selected[0]?.value || '', m.locale), 4, 81, w - 10, 86, SPRINT_FACE)
  d.text(upper(m.selected[1]?.value || '', m.locale), 4, 147, w - 10, 66, SPRINT_FACE)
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

const CONDENSED = { family: '"VANT Studio condensed", sans-serif', weight: 700 }
const DIGITAL = { family: '"VANT Studio mono", monospace', weight: 600 }

// Free-floating stickers: use a tight typographic column rather than
// dashboard-style labels anchored at the opposite edge.
function compactStat(metric, locale) {
  const type = metric.id.split(':')[0]
  const contextual = metric.id.includes(':') || ['maxHr', 'minHr', 'rpe', 'volume'].includes(type)
  const label = type === 'volume' ? 'Vol.' : metric.label
  return upper(contextual ? label + ' ' + metric.value : metric.inline || metric.value, locale)
}

function trainingDay(d, m) {
  const { w } = d
  d.label(m.date, 3, 18, w - 6)
  d.text(upper(m.weekday, m.locale), 2, 82, w - 4, 72, CONDENSED)
  m.selected.forEach((metric, i) => {
    d.text(compactStat(metric, m.locale), 3, 140 + i * 45, w - 6, i === 0 ? 52 : 42, CONDENSED)
  })
}

function stack(d, m) {
  const { w } = d
  d.label(heading(m), 3, 18, w - 6)
  m.selected.forEach((metric, i) => {
    d.text(compactStat(metric, m.locale), 2, 72 + i * 51, w - 4, 54, CONDENSED)
  })
}

function tally(d, m) {
  const { w, ctx, ink } = d
  const metric = m.metrics.find(x => x.id === 'distance')
  const magnitude = m.distanceMagnitude
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(step => magnitude / step <= 20) || Math.ceil(magnitude / 20)
  const amount = magnitude / step
  const count = Math.floor(amount)
  const rem = amount - count
  const groups = Math.ceil((count + (rem > .001 ? 1 : 0)) / 5)
  const width = Math.min(w - 30, groups * 98)
  const left = (w - width) / 2
  const groupW = width / Math.max(1, groups)
  ctx.save()
  ctx.strokeStyle = d.color || ink
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  for(let i = 0; i < count + (rem > .001 ? 1 : 0); i++) {
    const group = Math.floor(i / 5), index = i % 5
    const x = left + group * groupW + 12
    const ratio = i < count ? 1 : rem
    const gap = (groupW - 28) / 4
    ctx.beginPath()
    if (index === 4) {
      ctx.moveTo(x - 5, 82); ctx.lineTo(x - 5 + (gap * 3 + 10) * ratio, 82 - 43 * ratio)
    } else {
      ctx.moveTo(x + gap * index, 85); ctx.lineTo(x + gap * index + 3 * ratio, 85 - 60 * ratio)
    }
    ctx.stroke()
  }
  ctx.restore()
  d.text(metric?.value, w / 2, 145, w - 12, 54, { weight: 750, align: 'center' })
  d.label('1 ' + s('mark') + ' = ' + m.number(step) + ' ' + m.distanceUnit, w / 2, 166, w - 14, { align: 'center' })
}

function profileChart(d, m) {
  const { w, ctx, ink } = d
  const series = m.series.find(x => x.values.length > 1 && x.values.every(Number.isFinite))
  if (!series) return
  const v = series.values
  const min = Math.min(...v), max = Math.max(...v)
  const span = max - min || Math.max(1, max * .08)
  const low = min - span * .1, high = max + span * .1
  const x0 = 7, x1 = w - 7, yTop = 92, yBottom = 230
  const point = (value, i) => [x0 + (x1 - x0) * i / (v.length - 1), yBottom - (value - low) / (high - low || 1) * (yBottom - yTop)]
  const color = d.color || (ink === WHITE ? '#c4f061' : '#4c711a')
  d.label((series.id === 'laps' ? s('laps') : series.name || s('load')) + ' · ' + series.unit, x0, 20, w - 14)
  const primary = m.selected[0]
  if (primary) {
    d.text(compactStat(primary, m.locale), x0, 68, w - 14, 48, { weight: 750 })
  }
  ctx.save()
  const area = ctx.createLinearGradient(0, yTop, 0, yBottom)
  area.addColorStop(0, color + '80');area.addColorStop(1, color + '00')
  ctx.beginPath()
  v.forEach((value,i) => { const [x,y]=point(value,i);i?ctx.lineTo(x,y):ctx.moveTo(x,y) })
  ctx.lineTo(x1,yBottom);ctx.lineTo(x0,yBottom);ctx.closePath();ctx.fillStyle=area;ctx.fill()
  ctx.beginPath()
  v.forEach((value,i) => { const [x,y]=point(value,i);i?ctx.lineTo(x,y):ctx.moveTo(x,y) })
  ctx.strokeStyle=color;ctx.lineWidth=4;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke()
  ctx.restore()
  const lapTime = n => m.rows.find(row => row.type === 'lap' && row.seconds === n)?.compact || series.format(n) + ' s'
  const range = series.id === 'laps' ? lapTime(min) + '–' + lapTime(max) : series.format(min) + '–' + series.format(max) + ' ' + series.unit
  d.text(range + ' · ' + m.number(v.length) + ' ' + s(series.id === 'laps' ? 'lapsCount' : 'setsCount'), x0, 252, w - 14, 17, DIGITAL)
}

function startClock(d, m) {
  const { w } = d
  d.label(s('startTime'), 4, 18, w - 8)
  d.text(m.time, 2, 98, w - 4, 88, DIGITAL)
  d.label(m.date || heading(m), 4, 125, w - 8)
  const primary = m.selected[0]
  if (primary) d.text(compactStat(primary, m.locale), 3, 163, w - 6, 31, DIGITAL)
}

// Compact alternate layouts preserve the exact selected data and original art.
function alternateLayout(id, model, options) {
  const design = studioDesign(id, options.design)
  if (design === 'original' && !['23', '24'].includes(id)) return null
  if (id === '13') return { w: 226, h: design==='fastest'?154:225, design }
  if (id === '05') return { w: 240, h: 144 + Math.max(0, model.selected.length - 1) * 31, design }
  if (id === '21') return { w: 300, h: 242, design }
  if (id === '20') return { w: 224, h: 176, design }
  if (id === '19' && design === 'grid') return { w: 268, h: 35 + Math.ceil(Math.max(1, model.selected.length) / 2) * 72, design }
  if (id === '18' || id === '22') return { w: 216, h: 158 + (model.selected.length ? 40 + (model.selected.length - 1) * 29 : 0), design }
  if (id === '23' || id === '24') return { w: 216, h: 160, design }
  return { w: 248, h: 122 + Math.max(0, model.selected.length - 1) * 41, design }
}

function outline(d, radius = 15) {
  const { ctx, w, h, ink, color } = d
  ctx.save();ctx.strokeStyle = color || ink;ctx.lineWidth = 2.5
  roundRect(ctx, 2, 2, w - 4, h - 4, radius);ctx.stroke();ctx.restore()
}

function alternateDistance(d, m, design) {
  const {ctx,w,ink,color} = d
  const distance = m.distanceMagnitude
  const step = [1,2,5,10,20,50,100,200,500].find(s => distance/s <= 20) || Math.ceil(distance/20)
  const amount = distance/step
  const count = Math.ceil(amount)
  ctx.save();ctx.fillStyle = color || ink
  for(let i=0;i<count;i++){
    const ratio = Math.min(1, amount-i)
    const x = 12+(i%5)*42, y = 12+Math.floor(i/5)*15
    if(design==='dots') {
      ctx.beginPath();ctx.arc(x+8,y+7,5.5,0,Math.PI*2*ratio);ctx.lineTo(x+8,y+7);ctx.fill()
    }else {
      d.rect(x,y,32*ratio,9,4,color||ink)
    }
  }
  ctx.restore()
  d.text(m.metrics.find(x=>x.id==='distance')?.value,w/2,130,w-12,51,{weight:760,align:'center'})
  d.label('1 '+s(design==='dots'?'dotUnit':'segmentUnit')+' = '+m.number(step)+' '+m.distanceUnit,w/2,161,w-14,{align:'center'})
}

function alternateSeries(d,m,design) {
  const {ctx,w,ink,color} = d
  const series = m.series.find(x=>x.values.length>1 && x.values.every(Number.isFinite))
  if (!series) return
  const v=series.values
  const min=Math.min(...v), max=Math.max(...v)
  const top=84,bottom=193, left=15, width=w-30
  const accent=color||(ink===WHITE?'#c4f061':'#4c711a')
  // Bars use zero baseline; dots have an explicitly labeled value range.
  const y=value=>design==='bars'?bottom-(bottom-top)*Math.max(0,value)/(max||1)
    : bottom-(bottom-top)*(value-min)/(max-min||1)
  d.label((series.id==='laps'?s('laps'):series.name||s('load'))+' · '+series.unit,5,17,w-10)
  if(m.selected[0])d.text(compactStat(m.selected[0],m.locale),4,63,w-8,46,{weight:750})
  d.line(left,bottom,w-15)
  ctx.save();ctx.fillStyle=accent;ctx.strokeStyle=accent
  const step=width/v.length
  v.forEach((value,i)=>{
    const x=left+step*(i+.5)
    if(design==='bars')d.rect(x-step*.34,y(value),Math.max(1,step*.68),Math.max(1,bottom-y(value)),Math.min(3,step*.25),accent)
    else {ctx.beginPath();ctx.arc(x,y(value),Math.min(4,step*.35),0,Math.PI*2);ctx.fill()}
  })
  ctx.restore()
  d.text(series.format(min)+'–'+series.format(max)+' '+series.unit,5,219,w-10,19,DIGITAL)
  d.label(m.number(v.length)+' '+s(series.id==='laps'?'lapsCount':'setsCount')+' · '+s(design==='bars'?'zeroBaseline':'localRange'),5,239,w-10)
}

function alternateSticker(d,m,id,design) {
  const {w,h,ctx,ink,color}=d
  if(id==='13'){
    const laps=m.rows.filter(row=>row.type==='lap')
    const best=laps.reduce((a,b)=>a.seconds<=b.seconds?a:b)
    const slow=laps.reduce((a,b)=>a.seconds>=b.seconds?a:b)
    const accent=color||ink
    if(design==='fastest'){
      d.icon(SPORT_ICONS.flag,4,2,31,false,accent)
      d.label(s('fastest')+' · '+s('lap')+' '+best.label,42,24,w-46)
      d.text(best.compact,3,109,w-6,79,{weight:800})
      d.label(m.number(laps.length)+' '+s('lapsCount'),5,140,w-10)
    }else{
      d.label(s('splitRange'),5,18,w-10)
      d.text(best.compact,4,80,w-8,61,CONDENSED)
      d.label(s('fastest')+' · '+s('lap')+' '+best.label,5,103,w-10)
      d.line(5,119,w-5)
      d.text(slow.compact,4,181,w-8,61,CONDENSED)
      d.label(s('slowest')+' · '+s('lap')+' '+slow.label,5,204,w-10)
    }
    return
  }
  if(id==='20') return alternateDistance(d,m,design)
  if(id==='21') return alternateSeries(d,m,design)
  const frame=design==='frame'
  if(frame)outline(d)
  if(id==='19'&&design==='grid'){
    d.label(heading(m),8,20,w-16)
    m.selected.forEach((metric,i)=>{
      const x=8+(i%2)*134,y=40+Math.floor(i/2)*72
      d.label(shortLabel(metric,m.locale),x,y,120)
      d.text(metric.value,x,y+40,120,34,{weight:760})
      if(i%2===0 && i+1<m.selected.length)d.line(x+124,y-12,x+124,y+44)
    })
    return
  }
  if(id==='18'||id==='22'){
    const day=id==='18'?upper(m.weekday,m.locale):m.time
    const sub=id==='18'?m.date:s('startTime')
    if(design==='seal'){
      ctx.save();ctx.strokeStyle=color||ink;ctx.lineWidth=2;ctx.beginPath();ctx.arc(w/2,73,61,0,Math.PI*2);ctx.stroke();ctx.restore()
      d.label(sub,w/2,57,104,{align:'center'})
      d.text(day,w/2,91,113,38,{weight:750,align:'center'})
    }else {
      d.label(sub,15,28,w-30)
      d.text(day,14,101,w-28,id==='22'?70:62,CONDENSED)
      d.line(15,118,w-15)
    }
    d.label(id==='22' ? m.date || heading(m):heading(m),w/2,151,w-24,{align:'center'})
    m.selected.forEach((metric,i)=>d.text(compactStat(metric,m.locale),w/2,189+i*29,w-26,29,{weight:700,align:'center'}))
    return
  }
  const primary=m.selected[0]
  if(id==='05'){
    // Sport-led typography, distinct from the metric-led stack and hero cards.
    const inset=frame?14:4
    const icon=SPORT_ICONS[m.icon] || SPORT_ICONS[m.type==='running'?'figureRun':m.type==='strength'?'dumbbell':'flag']
    d.icon(icon,inset,8,26,false,color||ink)
    d.text(upper(heading(m),m.locale),inset,79,w-inset*2,53,CONDENSED)
    d.line(inset,91,w-inset)
    if(primary)d.text(compactStat(primary,m.locale),inset,132,w-inset*2,44,{weight:750})
    m.selected.slice(1).forEach((metric,i)=>d.text(compactStat(metric,m.locale),inset,163+i*31,w-inset*2,28,{weight:700}))
    return
  }
  if(id==='23'){
    const paths=['M9 2h6M12 2v3M19 6l2-2M12 8v6l4 2','M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18']
    d.icon(paths,w/2-17,12,34,false,color||ink)
    d.text(primary?.value,w/2,108,w-24,58,design==='mono'?{...DIGITAL,align:'center'}:{weight:750,align:'center'})
    d.label(primary?.label || s('elapsedClock'),w/2,141,w-24,{align:'center'})
    return
  }
  if(id==='24'&&design==='seal'){
    ctx.save();ctx.strokeStyle=color||ink;ctx.lineWidth=2;ctx.beginPath();ctx.arc(w/2,80,72,0,Math.PI*2);ctx.stroke();ctx.restore()
    d.label(primary?.label,w/2,56,124,{align:'center'})
    d.text(primary?.value,w/2,105,130,45,{weight:750,align:'center'})
    return
  }
  if(id==='16'&&design==='seal'){
    outline(d,44)
    d.text(primary?.value,w/2,69,w-34,54,{...CONDENSED,align:'center'})
    d.label(heading(m),w/2,100,w-30,{align:'center'})
    return
  }
  const x=frame?14:4
  d.label(primary?.label || heading(m),x,24,w-x*2)
  d.text(primary?.value || s('done'),x,91,w-x*2,64,design==='script'?{family:HAND,italic:true,weight:700}:CONDENSED)
  if(id==='24')d.label(heading(m),x,139,w-x*2)
  else d.line(x,108,w-x)
  m.selected.slice(1).forEach((metric,i)=>d.text(compactStat(metric,m.locale),x,151+i*41,w-x*2,35,{weight:710}))
}

const paint = { '01': message, '02': notification, '03': like, '04': live, '05': sport, '06': editorial,
  '08': performance, '09': personalBest, '10': polaroid, '11': highlight, '12': badge, '13': lapList, '14': distancePace, '15': compactSport, '16': signature, '17': instagramDm, '18': trainingDay, '19': stack, '20': tally, '21': profileChart, '22': startClock }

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
      const content = messageContent(m, options)
      const nativeMeasure = text => measure(text, 23, { family: MESSAGE_FONT, weight: 400 })
      if (content.original) return { w: Math.min(574, Math.max(260, nativeMeasure(content.headline) + 44)), h: secondary ? 92 : 66 }
      const w = Math.min(420, Math.max(170, nativeMeasure(content.headline) + 50, measure(content.summary, 17, { family: MESSAGE_FONT, weight: 400 }) + 24))
      const lines = messageLines(content.headline, nativeMeasure, w - 46)
      const bubbleHeight = 48 + (lines.length - 1) * 28
      return { w, h: bubbleHeight + (content.summary ? 30 : 0), lines, bubbleHeight }
    }
    case '16': return { w: 440, h: 134 }
    case '18': return { w: Math.min(250, Math.max(160, measure(upper(m.weekday, m.locale), 72, CONDENSED) + 8, ...m.selected.map((metric, i) => measure(compactStat(metric, m.locale), i === 0 ? 52 : 42, CONDENSED) + 8))), h: selected ? 149 + (selected - 1) * 45 : 90 }
    case '19': return { w: Math.min(245, Math.max(140, ...m.selected.map(metric => measure(compactStat(metric, m.locale), 54, CONDENSED) + 8))), h: 30 + Math.max(1, selected) * 51 }
    case '20': return { w: 400, h: 177 }
    case '21': return { w: 350, h: 263 }
    case '22': return { w: Math.min(240, Math.max(150, measure(m.time, 88, DIGITAL) + 8, selected ? measure(compactStat(m.selected[0], m.locale), 31, DIGITAL) + 8 : 0)), h: selected ? 174 : 135 }
    case '17': {
      const content = messageContent(m, options)
      const dmMeasure = text => measure(text, 23, { weight: 500 })
      if (content.original) return { w: Math.min(574, Math.max(260, dmMeasure(content.headline) + 44)), h: secondary ? 118 : 66 }
      const w = Math.min(420, Math.max(170, dmMeasure(content.headline) + 40, measure(content.summary, 19, { weight: 500 }) + 32))
      const lines = messageLines(content.headline, dmMeasure, w - 36)
      const bubbleHeight = 48 + (lines.length - 1) * 28
      return { w, h: bubbleHeight + (content.summary ? 49 : 0), lines, bubbleHeight }
    }
    case '02': return { w: 428, h: selected ? 94 : 70 }
    case '03': return { w: Math.min(440, Math.max(128, measure(primary, 39, LIKE_FACE) + 78)), h: secondary ? 121 : 92 }
    case '04': return { w: 455, h: secondary ? 192 : 133 }
    case '05': return { w: 480, h: secondary ? 258 : 174 }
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
    case '11': return { w: Math.min(550, Math.max(175, measure(highlightValue(m), 33, HIGHLIGHT_FACE) + 58)), h: 94 }
    case '12': return { w: Math.min(550, Math.ceil(measure(badgeText(m), BADGE_SIZE, BADGE_FACE) + 76)), h: 69 }
    case '13': {
      const available = m.rows.filter(row => row.type === 'lap')
      const laps = available.slice(0, 10)
      const remaining = available.length - laps.length
      const fastest = available.reduce((best, row) => row.seconds < best.seconds ? row : best)
      return { w: 290, h: 7 + laps.length * 48 + (remaining ? 24 : 0), laps, remaining, fastest }
    }
    case '14': return { w: 460, h: secondary ? 161 : 92 }
    case '15': return { w: 460, h: secondary ? 160 : 112 }
    default: throw new Error('template')
  }
}

/** Paints a single composition. The returned canvas includes a clear border in sticker mode. */
export async function renderWorkoutCanvas(id, model, options = {}) {
  if (id === '07') return renderReceipt({ title: model.title, date: [model.date, model.time].filter(Boolean).join(' · '), metrics: model.selected, items: model.rows.filter(row => row.type !== 'lap').map(row => ({ name: row.label, value: row.value })) }, options.receiptVariant || 'classic')
  if (shareAvailability(id, model, options)) return null
  const face = studioFace(messageTypeface(id, options.typeface))
  const color = creativeColor(id, options)
  // Explicitly load the local typeface before measuring or painting so the
  // clipboard/export is the same artifact the user previewed.
  if (face && document.fonts?.load) {
    const loaded = await document.fonts.load(studioFont(face, 32), 'VANT ÁÉÍÓÚÑ Ü 0123456789')
    if (!loaded.length) throw new Error('sticker font unavailable')
  }
  if (!face && document.fonts?.load) {
    const defaultFace = id === '16' ? studioFace('hind') : ['05', '18', '19'].includes(id) ? studioFace('condensed') : ['21', '22'].includes(id) ? studioFace('mono') : null
    if (defaultFace) await document.fonts.load(studioFont(defaultFace, 32), 'VANT ÁÉÍÓÚÑ 0123456789')
  }
  const artwork = await loadVantArtwork()
  // A small separate context keeps measurements independent of export scale and canvas resizing.
  const probe = makeCanvas(1, 1, SANS)
  if (!probe) return null
  const { measure } = drawing(probe.ctx, 1, 1, WHITE, model.locale, artwork, face, color)
  const alternate = alternateLayout(id, model, options)
  const size = alternate || layout(id, model, options, measure)
  const { w, h } = size
  const composition = id === '06' && options.composition && options.photo
  const scale = Math.min(4, (h > 585 ? 1920 : 1200) / (Math.max(w, h) + 2 * PAD))
  const surface = makeCanvas(composition ? 1080 : Math.ceil((w + 2 * PAD) * scale),
    composition ? 1920 : Math.ceil((h + 2 * PAD) * scale), SANS)
  if (!surface) return null
  const { ctx, canvas } = surface
  const paper = ['07', '09', '10'].includes(id)
  const black = previewInk(color, options.ink) === 'black' && !(id === '08' && options.variant === 'solid')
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
  const painter = drawing(ctx, w, h, ink, model.locale, artwork, face, color)
  if (alternate) alternateSticker(painter, model, id, alternate.design)
  else paint[id](painter, model, options, size)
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
