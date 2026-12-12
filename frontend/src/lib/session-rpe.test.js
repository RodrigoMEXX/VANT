import { expect, it } from 'vitest'
import { latestSessionRpe, reportSessionRpe } from './session-rpe.js'
import { latestSessionRpe as serverOrdering } from '../../../api/trainers/session-rpe.js'
import { mergeStates } from './sync-merge.js'

it('preserves an offline rating through an old player edit, conflict resolutions, and replays', () => {
  const occurrence = { id: 'id', revision: 'r1' }
  const original = { id: 'w', start: 100, end: 300, d: '2026-12-11', entries: [], occurrence }
  const first = { ...original }
  expect(reportSessionRpe(first, 0, 500)).toBe(true)
  expect(reportSessionRpe(first, 11, 501)).toBe(false)
  expect(reportSessionRpe(first, 0, 502)).toBe(false)
  const other = { ...original, note: 'Offline note', _ts: 800 }
  const merged = mergeStates({ workouts: [first] }, { workouts: [other] })
  expect(merged.workouts).toEqual([expect.objectContaining({ occurrence, note: 'Offline note', sessionRpe: first.sessionRpe })])
  const correction = { ...merged.workouts[0] }
  expect(reportSessionRpe(correction, 6, 490)).toBe(true)
  expect(correction.sessionRpe).toMatchObject({ value: 6, recordedAt: 490, revision: 501 })
  const replay = mergeStates(merged, { workouts: [correction] })
  expect(mergeStates(replay, merged).workouts).toEqual(replay.workouts)
  expect(replay.workouts[0].sessionRpe).toEqual(correction.sessionRpe)
})

it('resolves simultaneous corrections identically in either order, in browser and server', () => {
  const report = (value, recordedAt) => ({ value, recordedAt, revision: 100, source: 'athlete' })
  const a = report(4, 30), b = report(9, 60), c = report(5, 60)
  for (const [left, right] of [[a, b], [b, a], [b, c], [c, b]]) {
    expect(latestSessionRpe(left, right)).toEqual(b)
    expect(serverOrdering(left, right)).toEqual(b)
  }
})
