import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

// Run against a production web build: npm run build -- --manifest
// Override the build directory with VANT_STARTUP_DIST for isolated builds.
const dist = process.env.VANT_STARTUP_DIST || 'dist'
const read = file => readFileSync(join(dist, file), 'utf8')
const routeEntries = ['src/views/Plan.jsx', 'src/views/Workout.jsx',
  'src/views/Settings.jsx', 'src/views/Library.jsx', 'src/trainer/TrainerShell.jsx']

test('heavy views load on navigation and remain in the offline cache manifest', () => {
  const manifest = JSON.parse(read('.vite/manifest.json'))
  const eager = new Set()
  const walk = key => {
    if (eager.has(key)) return
    eager.add(key)
    for (const dep of manifest[key]?.imports || []) walk(dep)
  }
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) walk(key)
  const html = read('index.html')
  const worker = read('sw.js')
  assert.ok(eager.size > 0, 'missing web entry')
  for (const key of routeEntries) {
    assert.ok(manifest[key]?.isDynamicEntry, `${key} is not deferred`)
    assert.ok(!eager.has(key), `${key} is reachable from startup imports`)
    const { file } = manifest[key]
    assert.ok(!html.includes(file), `${key} is included in the initial document`)
    assert.ok(worker.includes(file), `${key} is missing from the offline cache list`)
  }
})
