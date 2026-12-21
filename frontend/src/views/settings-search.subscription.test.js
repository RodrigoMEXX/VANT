import { describe, expect, it } from 'vitest'
import { searchSettings } from './settings-pages.js'

describe('functional cleanup A1 search', () => {
  it('does not advertise legacy AI, but keeps API tokens and Calendar feed discoverable', () => {
    for (const mobile of [false, true]) {
      const ctx = { mobile, user: { id: 'owner', admin: true }, apiTokens: true }
      for (const q of ['AI Coach', 'Use your subscription', 'MCP server', 'OpenRouter', 'ChatGPT']) {
        expect(searchSettings(q, ctx)).toEqual([])
      }
      expect(searchSettings('api token', ctx).map(h => h.title)).toContain('API tokens')
      expect(searchSettings('calendar feed', ctx).map(h => h.title)).toContain('Calendar feed')
    }
  })
})
