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

function staticClosure(manifest, roots) {
  const visited = new Set()
  const walk = key => {
    if (visited.has(key)) return
    assert.ok(manifest[key], `missing manifest entry: ${key}`)
    visited.add(key)
    for (const dep of manifest[key].imports || []) walk(dep)
  }
  for (const key of roots) walk(key)
  return visited
}

const eagerEntries = manifest => staticClosure(manifest,
  Object.keys(manifest).filter(key => manifest[key].isEntry))

test('heavy views load on navigation and remain in the offline cache manifest', () => {
  const manifest = JSON.parse(read('.vite/manifest.json'))
  const eager = eagerEntries(manifest)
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

test('the Coach routines catalogue and its deferred dependencies are precached', () => {
  const manifest = JSON.parse(read('.vite/manifest.json'))
  const eager = eagerEntries(manifest)
  const html = read('index.html')
  const worker = read('sw.js')
  const lazyLine = worker.match(/^const LAZY = (.+)$/m)
  assert.ok(lazyLine, 'missing stamped precache list')
  const precache = new Set(JSON.parse(JSON.parse(lazyLine[1])))
  const key = 'src/lib/routine-library.js'
  assert.ok(manifest[key]?.isDynamicEntry, 'routines catalogue must remain a dynamic entry')
  const routineChunks = staticClosure(manifest, [key])
  assert.ok(!eager.has(key), 'routines catalogue entry is reachable from startup imports')
  for (const dep of routineChunks) {
    const { name, file, css = [] } = manifest[dep]
    // The core catalogue can be emitted separately or bundled with the validator.
    if (name === 'routine-library' || name === 'validate') {
      assert.ok(!eager.has(dep), `${dep} is reachable from startup imports`)
      assert.ok(!html.includes(file), `${dep} is included in the initial document`)
    }
    for (const asset of [file, ...css]) {
      if (!html.includes(`"./${asset}"`)) {
        assert.ok(precache.has(`./${asset}`), `${asset} is missing from the offline cache list`)
      }
    }
  }
})
