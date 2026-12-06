import { spawn } from 'node:child_process'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from '../../api/password.js'
import { createOrgStore } from '../../api/trainers/org-store.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const data = resolve(process.argv[2] || join(root, '.staging-local'))
const coachId = 'staging-coach'
const web = 'http://127.0.0.1:4174'
const api = 'http://127.0.0.1:4181'
const marker = join(data, '.vant-local-staging')
if (existsSync(data) && !existsSync(marker)) throw new Error('Use a new staging-only directory.')
mkdirSync(data, { recursive: true, mode: 0o700 })
writeFileSync(marker, '')
const userDb = join(data, 'db.json')
if (!existsSync(userDb)) {
  const created = new Date().toISOString()
  const coach = {
    id: coachId, name: 'Coach Staging', email: 'coach@example.test',
    created, pw: { h: await hashPassword('Vant-Staging-Coach-4174'), set: created },
    admin: true, owner: true,
  }
  const org = createOrgStore({ file: join(data, 'org.json'), leadMode: 'none' })
  org.setFreeTrainer(coachId, true, 'local-staging')
  writeFileSync(userDb, JSON.stringify({ users: [coach], creds: [], subs: [], invites: [] }), { mode: 0o600 })
}

// Explicit environment so this process cannot inherit production URLs, keys or integrations.
const backend = spawn(process.execPath, ['server.js'], {
  cwd: join(root, 'api'), stdio: 'inherit',
  env: {
    PORT: '4181', ORIGIN: web, RP_ID: '127.0.0.1', RP_NAME: 'VANT Staging', DATA_DIR: data,
    VANT_STAGING_LOCAL: '1', VANT_PILOT_COACH_REQUIRED: '1', VANT_PILOT_COACH_ID: coachId,
    API_TOKENS: '0', TRAINERS_LEAD_ACCESS: 'none',
  },
})
const frontend = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4174', '--strictPort',
], {
  cwd: join(root, 'frontend'), stdio: 'inherit',
  env: { PATH: process.env.PATH, API_TARGET: api, API_ORIGIN: web },
})
function stop(code = 0) {
  backend.kill()
  frontend.kill()
  process.exitCode = code
}
backend.once('exit', code => stop(code || 0))
frontend.once('exit', code => stop(code || 0))
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
