import whiteWordmark from '../../assets/vant/vant-wordmark-white.svg?inline'
import darkWordmark from '../../assets/vant/vant-wordmark-obsidian.svg?inline'
import appIcon from '../../assets/vant/vant-symbol-app-icon.svg?inline'

let artwork
function load(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('VANT artwork'))
    image.src = src
  })
}

/** Decode the approved kit's embedded, same-origin-safe vectors once before rendering. */
export function loadVantArtwork() {
  artwork ||= Promise.all([load(whiteWordmark), load(darkWordmark), load(appIcon)])
    .catch(error => { artwork = null; throw error })
  return artwork
}

export function drawVantWordmark(ctx, image, x, baseline, align = 'left') {
  // The masters share the same 480×256 artboard. Crop to their actual wordmark without stretching.
  const height = 12
  const width = 419.11 / 128 * height
  const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x
  ctx.drawImage(image, 28, 64, 419.11, 128, left, baseline - height, width, height)
}
