// Positions are ordinal, not evenly spaced RIR values.
export const QUICK_RIR_LEVELS = [4, 3, 2, 1, 0.5, 0]
export const DEFAULT_POSITION = 2 // Preview only. Never persist on open.
export function positionFor(value) {
  if (value == null || !Number.isFinite(value)) return DEFAULT_POSITION
  return QUICK_RIR_LEVELS.reduce((best, n, i) =>
    Math.abs(n - value) < Math.abs(QUICK_RIR_LEVELS[best] - value) ? i : best, 0)
}
export function positionAt(clientX, left, width, last = QUICK_RIR_LEVELS.length - 1) {
  if (!Number.isFinite(clientX) || !Number.isFinite(left) || !(width > 0)) return null
  return Math.max(0, Math.min(last, Math.round((clientX - left) / width * last)))
}
export function rirAt(position) { return QUICK_RIR_LEVELS[position] }
