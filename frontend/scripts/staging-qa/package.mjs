import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
const file = name => join(dir, name)
const html = readFileSync(file('index.html'), 'utf8')
const entry = html.match(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/)
if (!entry) throw new Error('Missing diagnosis entry script')
writeFileSync(file('index.html'), html.replace(entry[0], '').replace('<head>',
  '<head>\n<script src="./qa-bootstrap.js" data-entry="' + entry[1] + '"></script>'))
copyFileSync(new URL('./bootstrap.js', import.meta.url), file('qa-bootstrap.js'))

const manifest = JSON.parse(readFileSync(file('manifest.json'), 'utf8'))
manifest.id = '/vant-qa/'
manifest.name = manifest.short_name = 'VANT Diagnóstico'
writeFileSync(file('manifest.json'), JSON.stringify(manifest))

const worker = readFileSync(file('sw.js'), 'utf8')
  .replace("'opengym-rt-", "'vant-qa-rt-")
  .replace("'opengym-media-v1'", "'vant-qa-media-v1'")
  .replace("'opengym-device'", "'vant-qa-device'")
  .replace("k => k !== CACHE && k !== MEDIA && k !== DEVICE_CACHE && !k.startsWith('vant-qa-')", "k => k.startsWith('vant-qa-rt-') && k !== CACHE")
if (!worker.includes("k.startsWith('vant-qa-rt-')")) throw new Error('Unable to isolate worker caches')
writeFileSync(file('sw.js'), worker)
writeFileSync(file('sw-update.js'), worker.replace(/(const CACHE = '[^']+)/, '$1-update'))
