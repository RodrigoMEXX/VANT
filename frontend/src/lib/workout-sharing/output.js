import { MOBILE, shareExportBlob } from '../mobile.js'

export const WORKOUT_PNG_NAME = 'vant-workout.png'

export async function copyWorkoutPng(blob, host = globalThis) {
  const clipboard = host.navigator?.clipboard
  const Item = host.ClipboardItem
  if (!host.isSecureContext || typeof clipboard?.write !== 'function' || typeof Item !== 'function'
    || (typeof Item.supports === 'function' && !Item.supports('image/png'))) throw new Error('clipboard')
  if (blob?.type !== 'image/png' || !blob.size) throw new Error('png')
  // This call stays in the trusted click, including on Safari.
  return clipboard.write([new Item({ 'image/png': blob })])
}

export function workoutShareFile(blob) {
  return new File([blob], WORKOUT_PNG_NAME, { type: 'image/png' })
}

export function canShareWorkoutPng(file, nav = globalThis.navigator) {
  try {
    return !!file && (MOBILE || (typeof nav?.share === 'function' && !!nav.canShare?.({ files: [file] })))
  } catch {
    return false
  }
}

export async function shareWorkoutPng(file, nav = globalThis.navigator) {
  if (!canShareWorkoutPng(file, nav)) throw new Error('share')
  try {
    if (MOBILE) await shareExportBlob(file, file.name)
    else await nav.share({ files: [file] })
    return true
  } catch (error) {
    if (error?.name === 'AbortError' || error?.message === 'Share canceled') return false
    throw error
  }
}
