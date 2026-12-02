import { makeCanvas } from './share-image.js'
import { shadeFor } from './share-card.js'
import { CARD_FONT } from './workout-card.js'

const MAX_EDGE = 2400
// A file or blob as something a canvas can paint, its long edge cut to MAX_EDGE (a 48 MP photo
// would otherwise sit in memory at full size), turned upright by its EXIF on the way in.
export async function decodePhoto(blob) {
  let bmp = null
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }) } catch (e) { bmp = null }
  if (!bmp) {
    bmp = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob)
      const img = new Image()
      img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')) }
      img.src = url
    })
  }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight
  if (!w || !h) throw new Error('decode')
  const s = Math.min(1, MAX_EDGE / Math.max(w, h))
  let image = bmp, width = w, height = h
  if (s < 1) {
    width = Math.max(1, Math.round(w * s)); height = Math.max(1, Math.round(h * s))
    const c = makeCanvas(width, height, CARD_FONT)
    if (c) { c.ctx.drawImage(bmp, 0, 0, width, height); image = c.canvas; bmp.close?.() }
  }
  // How dark the lower half is decides how much the shade under the type darkens it.
  let shade = 0.7
  const probe = makeCanvas(24, 24, CARD_FONT)
  if (probe) {
    try {
      probe.ctx.drawImage(image, 0, height * 0.5, width, height * 0.5, 0, 0, 24, 24)
      shade = shadeFor(probe.ctx.getImageData(0, 0, 24, 24).data)
    } catch (e) { /* a tainted canvas cannot happen with a local blob, but never fail on it */ }
  }
  return { image, width, height, shade }
}
