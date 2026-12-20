// Builds immutable AGPL-3.0 corresponding-source links for the exact web/API commit SHAs
// served by VANT. Never substitutes a moving branch (e.g. main) or upstream openGym when a
// commit SHA is missing or invalid.
export const VANT_REPO = 'https://github.com/RodrigoMEXX/VANT'
export const OPENGYM_REPO = 'https://github.com/DuarteSantos8/openGym'

const FULL_SHA = /^[0-9a-f]{40}$/i

export function normalizeCommitSha(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return FULL_SHA.test(trimmed) ? trimmed.toLowerCase() : null
}

export function sourceTreeUrl(sha) {
  const full = normalizeCommitSha(sha)
  return full ? `${VANT_REPO}/tree/${full}` : null
}

export function noticeFileUrl(sha) {
  const full = normalizeCommitSha(sha)
  return full ? `${VANT_REPO}/blob/${full}/NOTICE.md` : null
}

export function resolveSourceCommit(env = {}) {
  for (const key of ['VANT_SOURCE_COMMIT', 'RAILWAY_GIT_COMMIT_SHA', 'SOURCE_COMMIT', 'VCS_REF']) {
    const valid = normalizeCommitSha(env[key])
    if (valid) return valid
  }
  return null
}

export function buildSourceInfo({ webCommit, apiCommit } = {}) {
  const web = normalizeCommitSha(webCommit)
  const api = normalizeCommitSha(apiCommit)

  if (web && api && web === api) {
    return {
      state: 'same',
      webCommit: web,
      apiCommit: api,
      missing: [],
      noticeUrl: noticeFileUrl(web),
      upstreamUrl: OPENGYM_REPO,
      links: [{
        key: 'web-and-api',
        label: `Source code (web & API · ${web.slice(0, 7)})`,
        sha: web,
        shortSha: web.slice(0, 7),
        url: sourceTreeUrl(web),
      }],
    }
  }

  const links = []
  const missing = []

  if (web) {
    links.push({
      key: 'web',
      label: `Source code (web · ${web.slice(0, 7)})`,
      sha: web,
      shortSha: web.slice(0, 7),
      url: sourceTreeUrl(web),
    })
  } else {
    missing.push('web')
  }

  if (api) {
    links.push({
      key: 'api',
      label: `Source code (API · ${api.slice(0, 7)})`,
      sha: api,
      shortSha: api.slice(0, 7),
      url: sourceTreeUrl(api),
    })
  } else {
    missing.push('api')
  }

  const state = web && api ? 'different' : web ? 'web-only' : api ? 'api-only' : 'missing'
  return {
    state,
    webCommit: web,
    apiCommit: api,
    missing,
    noticeUrl: web ? noticeFileUrl(web) : api ? noticeFileUrl(api) : null,
    upstreamUrl: OPENGYM_REPO,
    links,
  }
}
