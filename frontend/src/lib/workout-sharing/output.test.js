import { expect, it, vi } from 'vitest'
import { copyWorkoutPng, shareWorkoutPng, workoutShareFile } from './output.js'

const png = new Blob(['png'], { type: 'image/png' })

it('writes exactly the prepared PNG during the click and propagates permission failure', async () => {
  const write = vi.fn().mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'))
  class Item {
    constructor(payload) { this.payload = payload }
    static supports(type) { return type === 'image/png' }
  }
  const operation = copyWorkoutPng(png, { isSecureContext: true, navigator: { clipboard: { write } }, ClipboardItem: Item })
  expect(write).toHaveBeenCalledWith([expect.objectContaining({ payload: { 'image/png': png } })])
  await expect(operation).rejects.toMatchObject({ name: 'NotAllowedError' })
})

it('rejects unsecured or unsupported image clipboard without substituting text', async () => {
  await expect(copyWorkoutPng(png, { isSecureContext: false })).rejects.toThrow()
  await expect(copyWorkoutPng(png, { isSecureContext: true, navigator: {} })).rejects.toThrow()
})

it('shares a neutral PNG filename and treats explicit cancellation separately', async () => {
  const share = vi.fn().mockRejectedValue(new DOMException('Canceled', 'AbortError'))
  const file = workoutShareFile(png)
  expect(file.name).toBe('vant-workout.png')
  expect(file.type).toBe('image/png')
  await expect(shareWorkoutPng(file, { canShare: () => true, share })).resolves.toBe(false)
  expect(share).toHaveBeenCalledWith({ files: [file] })
})
