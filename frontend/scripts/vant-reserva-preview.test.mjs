import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./vant-reserva-preview.py', import.meta.url))
let dir, server, base

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'vant-preview-test-'))
  await writeFile(join(dir, 'index.html'), '<title>VANT demo</title>')
  await writeFile(join(dir, 'asset.js'), 'export const demo = true;')
  server = spawn('python3', [script, '--dir', dir, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const address = await new Promise((resolve, reject) => {
    let output = ''
    server.stdout.on('data', data => {
      output += data
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/)
      if (match) resolve(match[1])
    })
    server.once('exit', code => reject(new Error('Preview server exited: ' + code)))
  })
  base = 'http://127.0.0.1:' + address
})

after(async () => {
  server?.kill()
  if (dir) await rm(dir, { recursive: true, force: true })
})

describe('VANT reservation preview', () => {
  it('serves all simultaneous application module requests', async () => {
    const responses = await Promise.all(Array.from({ length: 100 }, () => fetch(base + '/asset.js', { headers: { Connection: 'close' } })))
    assert.ok(responses.every(res => res.status === 200))
    const bodies = await Promise.all(responses.map(res => res.text()))
    assert.ok(bodies.every(body => body === 'export const demo = true;'))
  })

  it('serves a fresh HTML entry and JavaScript with the correct content type', async () => {
    const html = await fetch(base + '/')
    assert.equal(html.status, 200)
    assert.match(html.headers.get('cache-control'), /no-store/)
    const js = await fetch(base + '/asset.js', { method: 'HEAD' })
    assert.equal(js.status, 200)
    assert.match(js.headers.get('content-type'), /javascript/)
    assert.equal((await fetch(base + '/api/health')).status, 404)
  })
})
