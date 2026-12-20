import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const directory = (root, uid) => path.join(root, 'greetings', crypto.createHash('sha256').update(uid).digest('hex'))
const catalogDir = (root, uid, version) => version === 2 ? path.join(directory(root, uid), 'v2') : directory(root, uid)
export function greetingHistory(root, uid, version = 1) {
  const dir = catalogDir(root, uid, version)
  let files
  try { files = fs.readdirSync(dir) } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  return files.filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
}
export function assignGreeting(root, uid, day, id, version = 1) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[A-Z]{3}-\d{3}$/.test(id)) throw new Error('invalid greeting')
  if (version === 2 && !/^WEL-(?:00[1-9]|0[1-9][0-9]|100)$/.test(id)) throw new Error('invalid greeting')
  const dir = catalogDir(root, uid, version)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const dest = path.join(dir, day + '.json')
  const tmp = path.join(dir, '.' + crypto.randomUUID())
  try {
    fs.writeFileSync(tmp, JSON.stringify({ day, id }), { mode: 0o600, flag: 'wx' })
    try { fs.linkSync(tmp, dest) } catch (e) { if (e.code !== 'EEXIST') throw e }
    return JSON.parse(fs.readFileSync(dest, 'utf8'))
  } finally { try { fs.unlinkSync(tmp) } catch {} }
}

export function removeGreetings(root, uid) { fs.rmSync(directory(root, uid), { recursive: true, force: true }) }
