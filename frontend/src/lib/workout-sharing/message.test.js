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
