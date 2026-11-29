import { cleanUrl, mediaOf } from './media-refs.js'

// Assigned trainer exercises can carry a catalogue filename in `gif` even though they are
// custom exercises on the athlete's account. An athlete's own media or link takes precedence.
export function trainerExerciseDemo(ex) {
  if (!/^tc_[A-Za-z0-9_-]{18}$/.test(ex?.id || '') || mediaOf(ex) || cleanUrl(ex.url) ||
      typeof ex.gif !== 'string') return null
  const match = /^(?:\/?exercise-media\/clip\/)?([A-Za-z0-9_-]{1,80})\.(mp4|webm|gif)$/i.exec(ex.gif)
  if (match) {
    const [, stem, extension] = match
    return { clip: { ...ex, gif: `${stem}.${extension.toLowerCase()}`, img: `${stem}.webp` } }
  }
  const url = cleanUrl(ex.gif)
  return url?.startsWith('https://') ? { url } : null
}
