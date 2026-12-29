#!/usr/bin/env node
// Launch-only language gate. English is the source text; verify Spanish across the
// actual t() literals and the pack union (dynamic keys). Other locale packs remain
// untouched and check-locales.mjs is still the global translation backlog gate.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')
const locales = join(src, 'locales')
const files = readdirSync(locales).filter(f => f.endsWith('.js'))
// The global gate explicitly reserves these messages for Italian-only; no artificial
// translations are made merely to satisfy locale parity.
const italianOnlyKeys = [
  'Some required information is missing.',
  'Could not find that passkey.',
  'This instance is configured with a single shared account. Ask your admin to enable per-profile sign-in.',
  'The server is running out of disk space.',
  'Too many uploads. Try again later.',
  'Too many attempts. Try again later.',
  'The passkey could not be verified. Check that you’re using the right passkey, then try again.',
  'Your training data on the server could not be read. Contact the instance admin.'
]
const esFile = join(locales, 'es.js')
const { default: es } = await import(pathToFileURL(esFile).href)
const keys = new Set()
for (const f of files) {
  const { default: pack } = await import(pathToFileURL(join(locales, f)).href)
  for (const k of Object.keys(pack)) if (!italianOnlyKeys.includes(k)) keys.add(k)
}
// Source literals also capture keys not yet present in any pack.
const sourceKeys = new Set()
const CALL = /(^|[^A-Za-z0-9_$.])t\(\s*(['"])((?:\\.|(?!\2)[^\\])*)\2/g
function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) {
      if (p !== locales && n !== 'instr' && n !== 'node_modules') walk(p)
    } else if (/\.(js|jsx)$/.test(n) && !/\.test\.(js|jsx)$/.test(n)) {
      for (const m of readFileSync(p, 'utf8').matchAll(CALL)) {
        const k = m[3].replace(/\\(['"\\])/g, '$1')
        if (k) sourceKeys.add(k)
      }
    }
  }
}
walk(src)
for (const k of sourceKeys) keys.add(k)
const topLevelKeys = src => {
  const keys = []
  let depth = 0, line = 1
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '\n') line++
    else if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i + 1] !== '\n') i++ }
    else if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); line += src.slice(i, end).split('\n').length - 1; i = end + 1 }
    else if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1
      const literal = src.slice(i, j + 1)
      if (depth === 1 && /^\s*:/.test(src.slice(j + 1, j + 40))) keys.push([Function(`return ${literal}`)(), line])
      line += literal.split('\n').length - 1
      i = j
    }
  }
  return keys
}
const errors = []
const seen = new Set()
for (const [k] of topLevelKeys(readFileSync(esFile, 'utf8'))) {
  if (seen.has(k)) errors.push(`duplicate Spanish key: ${JSON.stringify(k)}`)
  seen.add(k)
}
const marks = s => [...String(s).matchAll(/\{\d+\}/g)].map(m => m[0]).sort().join(' ')
for (const k of keys) if (!Object.hasOwn(es, k)) errors.push(`missing Spanish: ${JSON.stringify(k)}`)
for (const [k, v] of Object.entries(es)) {
  const forms = v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v) : [v]
  if (!forms.length || forms.some(f => typeof f !== 'string' || !f.trim())) errors.push(`blank or invalid Spanish: ${JSON.stringify(k)}`)
  else if (forms.some(f => marks(f) !== marks(k))) errors.push(`Spanish placeholders differ: ${JSON.stringify(k)}`)
}
if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`Managed VANT web ES/EN: ${keys.size} Spanish keys validated, ${sourceKeys.size} source literals covered; English uses the original source strings. Other locales are outside this release gate.`)
