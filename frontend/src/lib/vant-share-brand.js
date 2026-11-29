// Official monochrome VANT symbol (vant-symbol-black.svg and vant-symbol-white.svg).
const SYMBOL = 'M 26.24 62 H 72.24 L 110.3 127.91 L 87.3 167.75 Z M 187.61 38 H 233.61 L 132 214 H 114 L 100 189.75 Z'
const WIDTH = 207.37
const HEIGHT = 176

export function vantShareSymbolBox({ x, y, size }) {
  const h = size * 1.2
  return { x, y: y - size * 0.36 - h / 2, w: h * WIDTH / HEIGHT, h }
}

export function drawVantShareBrand(ctx, box, ink) {
  const scale = box.h / HEIGHT
  ctx.save()
  ctx.translate(box.x, box.y)
  ctx.scale(scale, scale)
  ctx.translate(-26.24, -38)
  ctx.fillStyle = ink
  ctx.fill(new Path2D(SYMBOL))
  ctx.restore()
}
