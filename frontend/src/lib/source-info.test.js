import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import {
  VANT_REPO,
  OPENGYM_REPO,
  normalizeCommitSha,
  sourceTreeUrl,
  noticeFileUrl,
  resolveSourceCommit,
  buildSourceInfo,
} from './source-info.js'

const SHA_A = 'a2aa30ba4875f443ab2c8afc1a6eae5c1947c974'
const SHA_B = 'b8227bde503cc8d476d7bad36bea5545888f8c20'

describe('source-info', () => {
  it('accepts only full 40-hex commit SHAs and lowercases them', () => {
    assert.equal(normalizeCommitSha(SHA_A.toUpperCase()), SHA_A)
    assert.equal(normalizeCommitSha(`  ${SHA_A}  `), SHA_A)
    assert.equal(normalizeCommitSha('a2aa30b'), null)
    assert.equal(normalizeCommitSha('main'), null)
    assert.equal(normalizeCommitSha('dev'), null)
    assert.equal(normalizeCommitSha(''), null)
    assert.equal(normalizeCommitSha(null), null)
    assert.equal(normalizeCommitSha(undefined), null)
    assert.equal(normalizeCommitSha('g'.repeat(40)), null)
  })

  it('builds a single link when web and API share the same full SHA', () => {
    const info = buildSourceInfo({ webCommit: SHA_A.toUpperCase(), apiCommit: SHA_A })
    assert.equal(info.state, 'same')
    assert.deepEqual(info.missing, [])
    assert.equal(info.links.length, 1)
    assert.equal(info.links[0].key, 'web-and-api')
    assert.equal(info.links[0].label, 'Source code (web & API · a2aa30b)')
    assert.equal(info.links[0].url, `${VANT_REPO}/tree/${SHA_A}`)
    assert.equal(info.noticeUrl, `${VANT_REPO}/blob/${SHA_A}/NOTICE.md`)
    assert.equal(info.upstreamUrl, OPENGYM_REPO)
  })

  it('builds separate labeled links when web and API SHAs differ', () => {
    const info = buildSourceInfo({ webCommit: SHA_A, apiCommit: SHA_B })
    assert.equal(info.state, 'different')
    assert.deepEqual(info.missing, [])
    assert.equal(info.links.length, 2)
    assert.deepEqual(info.links.map(l => [l.key, l.label, l.url]), [
      ['web', 'Source code (web · a2aa30b)', `${VANT_REPO}/tree/${SHA_A}`],
      ['api', 'Source code (API · b8227bd)', `${VANT_REPO}/tree/${SHA_B}`],
    ])
    assert.equal(info.noticeUrl, `${VANT_REPO}/blob/${SHA_A}/NOTICE.md`)
  })

  it('never falls back to a moving branch or upstream when SHAs are missing or invalid', () => {
    for (const [webCommit, apiCommit] of [
      ['', ''],
      [null, undefined],
      ['main', 'dev'],
      ['a2aa30b', 'b8227bd'],
    ]) {
      const info = buildSourceInfo({ webCommit, apiCommit })
      assert.equal(info.state, 'missing')
      assert.deepEqual(info.missing, ['web', 'api'])
      assert.deepEqual(info.links, [])
      assert.equal(info.noticeUrl, null)
      assert.equal(info.upstreamUrl, OPENGYM_REPO)
    }
  })

  it('reports only the known surface when one SHA is missing', () => {
    const webOnly = buildSourceInfo({ webCommit: SHA_A, apiCommit: 'dev' })
    assert.equal(webOnly.state, 'web-only')
    assert.deepEqual(webOnly.missing, ['api'])
    assert.equal(webOnly.links.length, 1)
    assert.equal(webOnly.links[0].key, 'web')
    assert.equal(webOnly.links[0].url, `${VANT_REPO}/tree/${SHA_A}`)

    const apiOnly = buildSourceInfo({ webCommit: '', apiCommit: SHA_B })
    assert.equal(apiOnly.state, 'api-only')
    assert.deepEqual(apiOnly.missing, ['web'])
    assert.equal(apiOnly.links.length, 1)
    assert.equal(apiOnly.links[0].key, 'api')
    assert.equal(apiOnly.links[0].url, `${VANT_REPO}/tree/${SHA_B}`)
    assert.equal(apiOnly.noticeUrl, `${VANT_REPO}/blob/${SHA_B}/NOTICE.md`)
  })

  it('resolves commit SHA from build/deploy env vars in priority order', () => {
    assert.equal(resolveSourceCommit({ VCS_REF: 'dev', RAILWAY_GIT_COMMIT_SHA: SHA_B }), SHA_B)
    assert.equal(resolveSourceCommit({ VANT_SOURCE_COMMIT: SHA_A, RAILWAY_GIT_COMMIT_SHA: SHA_B }), SHA_A)
    assert.equal(resolveSourceCommit({ SOURCE_COMMIT: SHA_A }), SHA_A)
    assert.equal(resolveSourceCommit({ VCS_REF: SHA_B }), SHA_B)
    assert.equal(resolveSourceCommit({ RAILWAY_GIT_COMMIT_SHA: 'main', VCS_REF: 'dev' }), null)
  })

  it('builds exact commit URLs only for valid SHAs', () => {
    assert.equal(sourceTreeUrl('main'), null)
    assert.equal(noticeFileUrl('main'), null)
    assert.equal(sourceTreeUrl(SHA_A), `${VANT_REPO}/tree/${SHA_A}`)
    assert.equal(noticeFileUrl(SHA_A), `${VANT_REPO}/blob/${SHA_A}/NOTICE.md`)
  })
})
