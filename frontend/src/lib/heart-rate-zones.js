// Zone numbers are shared by the live display and prescription. A target does not
// need a birth year or a sensor reading to be saved.
export const HEART_RATE_ZONES = [1, 2, 3, 4, 5]

export function hrZone(bpm, S, now = Date.now()) {
  const year = Math.round(Number(S?.birthYear))
  const age = new Date(now).getFullYear() - year
  if (!(bpm > 0) || !(age >= 10 && age <= 100)) return null
  const max = 208 - 0.7 * age
  const ratio = bpm / max
  return HEART_RATE_ZONES.filter(zone => ratio >= (zone + 4) / 10).at(-1) ?? null
}
