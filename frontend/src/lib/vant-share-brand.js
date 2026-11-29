import { roundRect } from './card-draw.js'

// Official horizontal lockup for dark surfaces, from the VANT brand kit.
const SYMBOL_WHITE = 'M 29.71 63.5 H 72.24 L 108.57 126.41 L 87.3 163.25 Z'
const SYMBOL_TURQUOISE = 'M 187.61 39.5 H 230.15 L 130.27 212.5 H 115.73 L 101.73 188.25 Z'
const WORDMARK = 'M 256 70 H 276.71 L 298.28 150.52 L 319.86 70 H 340.56 L 309.48 186 H 287.08 Z M 380.65 70 H 403.05 L 434.13 186 H 413.42 L 406.12 158.76 H 377.57 L 370.27 186 H 349.56 Z M 391.85 105.48 L 382.39 140.76 H 401.3 Z M 456.13 70 H 476.13 L 521.62 148.8 V 70 H 541.62 V 186 H 521.62 L 476.13 107.2 V 186 H 456.13 Z M 552.62 70 H 636.14 V 88 H 604.38 V 186 H 584.38 V 88 H 552.62 Z'
// The artwork's bounds within the source SVG, excluding its clear space.
const LEFT = 46.28
const TOP = 61.625
const WIDTH = 589.86
const HEIGHT = 129.75

export function vantShareBadgeBox(x, y, size) {
  const h = size * 1.07
  return {
    x,
    y: y - size * 0.36 - h / 2 - size * 0.28,
    w: h * WIDTH / HEIGHT + size,
    h: h + size * 0.56,
  }
}

export function drawVantShareBrand(ctx, { x, y, size }) {
  const box = vantShareBadgeBox(x, y, size)
  const scale = size * 1.07 / HEIGHT
  ctx.save()
  ctx.fillStyle = '#0E0F12'
  roundRect(ctx, box.x, box.y, box.w, box.h, box.h / 2)
  ctx.fill()
  ctx.translate(x + size / 2, box.y + size * 0.28)
  ctx.scale(scale, scale)
  ctx.translate(-LEFT, -TOP)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill(new Path2D(WORDMARK), 'evenodd')
  ctx.translate(24, 32)
  ctx.scale(0.75, 0.75)
  ctx.fill(new Path2D(SYMBOL_WHITE))
  ctx.fillStyle = '#1FD1C2'
  ctx.fill(new Path2D(SYMBOL_TURQUOISE))
  ctx.restore()
}
