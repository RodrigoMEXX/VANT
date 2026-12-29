import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-release-locales.mjs')
function run(es, source = "t('Save')") {
  const dir = mkdtempSync(join(tmpdir(), 'release-locales-'))
  try {
    mkdirSync(join(dir, 'scripts'))
    mkdirSync(join(dir, 'src', 'locales'), { recursive: true })
    copyFileSync(script, join(dir, 'scripts', 'check-release-locales.mjs'))
    writeFileSync(join(dir, 'src', 'app.js'), source)
    writeFileSync(join(dir, 'src', 'locales', 'es.js'), `export default ${typeof es === 'string' ? es : JSON.stringify(es)}`)
    writeFileSync(join(dir, 'src', 'locales', 'fr.js'), `export default { 'Save': 'Enregistrer' }`)
    const r = spawnSync(process.execPath, [join(dir, 'scripts', 'check-release-locales.mjs')], { encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

describe('ES/EN release locale gate', () => {
  it('permits other packs to be incomplete but not Spanish', () => {
    expect(run({ Save: 'Guardar', 'Continue': 'Continuar' }, "t('Continue')").code).toBe(0)
    const missing = run({ Save: 'Guardar' }, "t('Continue')")
    expect(missing.code).toBe(1)
    expect(missing.out).toContain('missing Spanish: "Continue"')
  })
  it('rejects blank, placeholder loss, and duplicate Spanish strings', () => {
    const bad = run("{ 'Save': '', 'Next {0}': 'Siguiente', 'Save': '' }")
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('duplicate Spanish key')
    expect(bad.out).toContain('blank or invalid Spanish')
    expect(bad.out).toContain('Spanish placeholders differ')
  })
  it('passes the actual ES/EN release packs and source', () => {
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8' })
    expect(r.stdout + r.stderr).toContain('Managed VANT web ES/EN')
    expect(r.status).toBe(0)
  }, 60000)
})
