export const TYPEFACES = Object.freeze([
  { id: 'original', family: '', weight: 700 },
  { id: 'hind', family: '"VANT Hind", sans-serif', weight: 700 },
  { id: 'condensed', family: '"VANT Studio condensed", sans-serif', weight: 700 },
  { id: 'editorialFace', family: '"VANT Studio editorial", serif', weight: 700, italic: true },
  { id: 'mono', family: '"VANT Studio mono", monospace', weight: 600 },
  { id: 'handwritten', family: '"VANT Studio handwritten", cursive', weight: 700 },
])
export const STUDIO_PALETTE = Object.freeze([
  { id: 'citrus', value: '#D9F45C' },
  { id: 'ocean', value: '#54D9CF' },
  { id: 'azure', value: '#5CA7FF' },
  { id: 'coral', value: '#FF8A78' },
  { id: 'rose', value: '#F0A9D4' },
  { id: 'sand', value: '#DBC39E' },
])
// Native notification/message/like, paper and solid report retain their own contrast rules.
export const supportsCreativeColor = (id, variant) =>
  ['05', '06', '08', '12', '13', '14', '15', '16', '18', '19', '20', '21', '22', '23', '24'].includes(id) && variant !== 'solid'
export function normalizeCreativeColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : ''
}
export function creativeColor(id, options = {}) {
  return supportsCreativeColor(id, options.variant) ? normalizeCreativeColor(options.color) : ''
}
export function studioFace(id) {
  return TYPEFACES.find(face => face.id === id && face.family) || null
}
export function studioFont(face, size) {
  return `${face.italic ? 'italic ' : ''}${face.weight} ${size}px ${face.family}`
}
export function previewInk(color, fallback = 'white') {
  const hex = normalizeCreativeColor(color)
  if (!hex) return fallback
  const values = [1,3,5].map(i => parseInt(hex.slice(i, i + 2),16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v+.055)/1.055) ** 2.4)
  const l = .2126*values[0]+.7152*values[1]+.0722*values[2]
  // Choose the contrasting neutral stage and brand wordmark.
  return l < .23 ? 'black' : 'white'
}

// Design choice is separate from the historical editorial/report option.
const designs = Object.freeze({
  '05': ['original', 'hero', 'frame'],
  '13': ['original', 'fastest', 'splitRange'],
  '14': ['original', 'stacked', 'frame'],
  '16': ['original', 'script', 'seal'],
  '18': ['original', 'seal', 'frame'],
  '19': ['original', 'hero', 'grid'],
  '20': ['original', 'dots', 'segments'],
  '21': ['original', 'bars', 'dots'],
  '22': ['original', 'seal', 'frame'],
  '23': ['original', 'frame', 'mono'],
  '24': ['original', 'frame', 'seal'],
})
export const studioDesigns = id => designs[id] || ['original']
export const studioDesign = (id, choice) => studioDesigns(id).includes(choice) ? choice : 'original'
