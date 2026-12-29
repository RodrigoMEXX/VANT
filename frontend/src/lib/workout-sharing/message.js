// Native system typography is available locally on Apple devices; no SF font files are redistributed.
export const MESSAGE_FONT = '-apple-system, system-ui, sans-serif'
export const messageTypeface = (id, face) => id === '01' ? 'original' : face
export const MESSAGE_PRESETS = Object.freeze([
  { id: 'original', en: 'Workout completed.', es: 'Entrenamiento completado.' },
  { id: 'lockIn', en: 'pov: locked in', es: 'pov: modo enfoque' },
  { id: 'noReply', en: 'pov: left on read', es: 'pov: me dejó en visto' },
  { id: 'partner', en: 'send this to your gym bestie', es: 'envíaselo a tu gym bestie' },
  { id: 'balance', en: 'it’s called balance', es: 'se llama equilibrio' },
  { id: 'therapy', en: 'my kind of therapy', es: 'mi tipo de terapia' },
  { id: 'plans', en: 'sorry, I have plans', es: 'perdón, tengo planes' },
  { id: 'offline', en: 'out of office', es: 'fuera de oficina' },
  { id: 'ritual', en: 'non-negotiable', es: 'no negociable' },
  { id: 'morning', en: 'before the world wakes up', es: 'antes de que despierte el mundo' },
  { id: 'routine', en: 'same time tomorrow?', es: '¿mañana a la misma hora?' },
  { id: 'peace', en: 'do not disturb', es: 'no molestar' },
  { id: 'energy', en: 'charged up', es: 'recargando energía' },
  { id: 'smallWin', en: 'another small win', es: 'otra pequeña victoria' },
  { id: 'showUp', en: 'showed up anyway', es: 'aquí estamos, como sea' },
  { id: 'forMe', en: 'did it for me', es: 'lo hice por mí' },
])
export const normalizeMessage = (value) => typeof value === 'string'
  ? Array.from(value.replace(/\s+/gu, ' ').trim()).slice(0,80).join('') : ''
export function messageContent(model, options = {}) {
  const es = model.locale?.toLowerCase().startsWith('es')
  const preset = MESSAGE_PRESETS.find(p => p.id === options.messagePrompt) || MESSAGE_PRESETS[0]
  const selected = model.selected || []
  const values = list => list.map(m => m.inline || m.value).join(' · ')
  const custom = options.messagePrompt === 'custom' ? normalizeMessage(options.messageText) : ''
  if (!custom && preset.id === 'original') {
    return { headline: MESSAGE_PRESETS[0][es ? 'es' : 'en'] + (selected.length ? ' ' + values(selected.slice(0,1)) : ''), summary: values(selected.slice(1,3)), original: true }
  }
  return { headline: custom || preset[es ? 'es' : 'en'], summary: values(selected.slice(0,3)), original: false }
}
export function messageLines(headline, measure, maxWidth) {
  const lines = []
  let line = ''
  for (const word of headline.split(' ')) {
    if (line && measure(line + ' ' + word) <= maxWidth) { line += ' ' + word; continue }
    if (line) { lines.push(line); line = '' }
    for (const char of Array.from(word)) {
      if (line && measure(line + char) > maxWidth) { lines.push(line); line = '' }
      line += char
    }
  }
  if (line) lines.push(line)
  return lines
}

// Wrap first, then use the actual widest line instead of the container limit.
export function fitWrappedMessage(text, measure, maxTextWidth, padding = 0) {
  const lines = messageLines(text, measure, Math.max(1, maxTextWidth))
  const widest = Math.max(0, ...lines.map(measure))
  return { lines, width: Math.min(Math.ceil(maxTextWidth + padding), Math.ceil(widest + padding)) }
}

// Each outgoing bubble hugs its own content, anchored to the same right edge.
export function instagramMessageLayout(content, measure) {
  const { lines, width: headlineWidth } = fitWrappedMessage(content.headline, text => measure(text, 23), 310, 32)
  const summaryWidth = content.summary ? Math.min(420, Math.ceil(measure(content.summary, 19) + 32)) : 0
  const w = Math.max(headlineWidth, summaryWidth)
  const bubbleHeight = 48 + (Math.max(1, lines.length) - 1) * 28
  return { w, h: bubbleHeight + (summaryWidth ? 49 : 0), lines, bubbleHeight,
    headlineWidth, headlineX: w - headlineWidth, summaryWidth, summaryX: w - summaryWidth,
    textLeft: w - headlineWidth + 16, summaryLeft: w - summaryWidth + 16 }
}

// One closed silhouette at both sizes: a short outgoing curve replaces only
// the bottom-right corner. Fill the whole path once, including the tail, so
// even the gradient of the original PNG cannot form a visible join.
export function iMessageBubblePath(x, y, width, height, scale = 1) {
  const r = Math.min(25 * scale, width / 2, height / 2)
  const neck = Math.min(20 * scale, r)
  const right = x + width, bottom = y + height
  return [
    `M ${x + r} ${y}`,
    `H ${right - r} A ${r} ${r} 0 0 1 ${right} ${y + r}`,
    `V ${bottom - neck}`,
    `C ${right} ${bottom - 7 * scale} ${right + 2 * scale} ${bottom - 2 * scale} ${right + 8 * scale} ${bottom}`,
    `Q ${right - 3 * scale} ${bottom} ${right - 9 * scale} ${bottom - 4 * scale}`,
    `Q ${right - 15 * scale} ${bottom} ${right - neck} ${bottom}`,
    `H ${x + r} A ${r} ${r} 0 0 1 ${x} ${bottom - r}`,
    `V ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`,
  ].join(' ')
}
export function iMessageLayout(content, measure) {
  const bodyMax = content.original ? 566 : 412
  const { lines, width: headlineWidth } = fitWrappedMessage(content.headline, text => measure(text, 23), bodyMax - 32, 32)
  const w = Math.min(bodyMax + 8, Math.max(headlineWidth + 8, content.summary ? Math.ceil(measure(content.summary, 17) + 40) : 0))
  const bubbleHeight = (content.original ? 56 : 48) + (Math.max(1, lines.length) - 1) * 28
  return { w, h: bubbleHeight + (content.summary ? 30 : 0), headlineWidth, headlineX: w - 8 - headlineWidth,
    textRight: w - 24, summaryRight: w - 24, lines, bubbleHeight }
}
