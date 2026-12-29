import { describe, expect, it } from 'vitest'
import { MESSAGE_PRESETS, messageContent, messageTypeface, MESSAGE_FONT, normalizeMessage } from './message.js'
const model = { locale: 'es-MX', selected: [{ id: 'distance', inline: '7,1 km', value: '7,1 km', label: 'Distancia' }, { id: 'pace', inline: '5:39/km', value: '5:39/km', label: 'Ritmo' }] }
describe('iMessage stickers', () => {
  it('offers localized distinct choices and retains the original message', () => {
    expect(MESSAGE_PRESETS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(MESSAGE_PRESETS.map(p => p.id)).size).toBe(MESSAGE_PRESETS.length)
    expect(messageContent(model, {}).headline).toContain('7,1 km')
    expect(messageContent(model, { messagePrompt: 'balance' }).headline).not.toContain('7,1 km')
    expect(messageContent(model, { messagePrompt: 'balance' }).summary).toContain('7,1 km')
    expect(messageContent({...model, locale:'en-US'}, {messagePrompt:'balance'}).headline).not.toBe(messageContent(model,{messagePrompt:'balance'}).headline)
  })
  it('preserves custom text, rejects blanks and normalizes long or multiline input', () => {
    expect(messageContent(model, { messagePrompt: 'custom', messageText: '  Hoy\n sí 😎 ' }).headline).toBe('Hoy sí 😎')
    expect(messageContent(model, { messagePrompt: 'custom', messageText: '  ' })).toEqual(messageContent(model, {}))
    expect(Array.from(normalizeMessage('😀'.repeat(150))).length).toBe(80)
    expect(messageContent(model, { messagePrompt: 'unknown' })).toEqual(messageContent(model, {}))
  })
  it('forces the native Apple system typeface only for iMessage', () => {
    expect(MESSAGE_FONT).toContain('-apple-system')
    expect(messageTypeface('01', 'mono')).toBe('original')
    expect(messageTypeface('17', 'mono')).toBe('mono')
  })
})

it('sizes both Instagram outgoing bubbles independently against the same right edge', async () => {
  const { instagramMessageLayout } = await import('./message.js')
  const measure=(text,size)=>Array.from(text).length*size*.55
  for(const [headline,summary] of [['Listo','7,11 km · 40:07 · 427 kcal'],['Hoy toca romper límites','7,11 km'],['A'.repeat(80),'7,11 km']]) {
    const layout=instagramMessageLayout({headline,summary},measure)
    expect(layout.headlineX+layout.headlineWidth).toBe(layout.w)
    expect(layout.summaryX+layout.summaryWidth).toBe(layout.w)
    expect(layout.headlineWidth).not.toBe(layout.summaryWidth)
    expect(layout.lines.every(line=>measure(line,23)<=layout.headlineWidth-32)).toBe(true)
  }
  const layout=instagramMessageLayout({headline:'Listo',summary:'7,11 km · 40:07 · 427 kcal'},measure)
  expect(layout.headlineX).toBeGreaterThan(0)
  expect(layout.summaryX).toBe(0)
})

it('anchors iMessage body and metrics at the right even when the metrics are wider than the message', async () => {
  const { iMessageLayout } = await import('./message.js')
  const measure=(text,size)=>Array.from(text).length*size*.55
  for (const content of [{headline:'Hola',summary:'15:00 · 480 kg · 2 sets'}, {headline:'A'.repeat(80),summary:'15:00'}, {headline:'Workout completed. 15:00',summary:'480 kg · 2 sets', original:true}]) {
    const l = iMessageLayout(content,measure)
    expect(l.headlineX+l.headlineWidth).toBe(l.w-8)
    expect(l.textRight).toBe(l.w-24)
    expect(l.summaryRight).toBe(l.textRight)
    expect(l.lines.every(line=>measure(line,23)<=l.headlineWidth-32)).toBe(true)
  }
  expect(iMessageLayout({headline:'Hola',summary:'15:00 · 480 kg · 2 sets'},measure).headlineX).toBeGreaterThan(0)
})
