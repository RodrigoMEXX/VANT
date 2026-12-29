import { describe, expect, it } from 'vitest'
import { creativeColor, normalizeCreativeColor, previewInk, studioFace, studioFont, TYPEFACES } from './creative.js'
describe('workout sticker creative styles', () => {
  it('restricts custom ink to transparent compatible stickers', () => {
    expect(creativeColor('05', { color: '#ff3300' })).toBe('#FF3300')
    expect(creativeColor('08', { color: '#ff3300', variant: 'solid' })).toBe('')
    expect(creativeColor('02', { color: '#ff3300' })).toBe('')
    for (const id of ['01', '04', '11']) expect(creativeColor(id, { color: '#ff3300' })).toBe('')
    expect(creativeColor('16', { color: '#ff3300' })).toBe('#FF3300')
    expect(normalizeCreativeColor('rgb(0,0,0)')).toBe('')
    expect(normalizeCreativeColor('#12345678')).toBe('')
  })
  it('selects contrasting neutral previews by color luminance', () => {
    expect(previewInk('#121212')).toBe('black')
    expect(previewInk('#D9F45C')).toBe('white')
    expect(previewInk('', 'black')).toBe('black')
  })
  it('uses explicit local font family, size and weight while preserving original', () => {
    expect(TYPEFACES).toHaveLength(6)
    expect(studioFace('original')).toBeNull()
    expect(studioFace('unknown')).toBeNull()
    expect(studioFont(studioFace('editorialFace'), 52)).toBe('italic 700 52px "VANT Studio editorial", serif')
  })
})

it('keeps original social art and normalizes unknown design variants', async () => {
  const {studioDesign,studioDesigns} = await import('./creative.js')
  expect(studioDesigns('01')).toEqual(['original'])
  expect(studioDesigns('19')).toEqual(['original','hero','grid'])
  expect(studioDesign('19','grid')).toBe('grid')
  expect(studioDesign('19','bogus')).toBe('original')
})
