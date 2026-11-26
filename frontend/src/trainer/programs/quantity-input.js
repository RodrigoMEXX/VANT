const quantity = raw => {
  const match = String(raw ?? '').trim().toLowerCase().replace(',', '.')
    .match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-záéíóú]*)$/i)
  if (!match) return null
  const value = Number(match[1])
  return Number.isFinite(value) ? { value, unit: match[2] } : null
}

const seconds = new Set(['s', 'sec', 'secs', 'seg', 'segs', 'segundo', 'segundos'])
const minutes = new Set(['m', 'min', 'mins', 'minuto', 'minutos'])
const metres = new Set(['m', 'metro', 'metros'])
const kilometres = new Set(['km', 'kilometro', 'kilometros', 'kilómetro', 'kilómetros'])

export function parseTimeQuantity(raw, fallbackUnit = 's') {
  const parsed = quantity(raw)
  if (!parsed) return null
  const displayUnit = !parsed.unit ? (fallbackUnit === 'min' ? 'min' : 's')
    : seconds.has(parsed.unit) ? 's'
      : minutes.has(parsed.unit) ? 'min' : null
  if (!displayUnit) return null
  return { valueSec: parsed.value * (displayUnit === 'min' ? 60 : 1), displayUnit }
}

export function parseDistanceQuantity(raw, fallbackUnit = 'm', fixedMetres = false) {
  const parsed = quantity(raw)
  if (!parsed) return null
  const unit = !parsed.unit ? (fallbackUnit === 'km' ? 'km' : 'm')
    : metres.has(parsed.unit) ? 'm'
      : kilometres.has(parsed.unit) ? 'km' : null
  if (!unit) return null
  if (fixedMetres) return { value: unit === 'km' ? parsed.value * 1000 : parsed.value, unit: 'm' }
  return { value: parsed.value, unit }
}
