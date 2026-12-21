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

describe('managed integration search', () => {
  const titles = (query, ctx) => searchSettings(query, { managed: true, ...ctx }).map(hit => hit.title)

  it('does not index Calendar feed for supervised EDA, but keeps it for independent accounts with calendar enabled', () => {
    const ctx = { user: { id: 'athlete' }, apiTokens: true, tokenPage: false }
    expect(titles('calendar feed', { ...ctx, supervised: true })).not.toContain('Calendar feed')
    expect(titles('calendar feed', ctx)).toContain('Calendar feed')
    expect(titles('calendar feed', { ...ctx, apiTokens: false })).not.toContain('Calendar feed')
  })

  it('indexes Webhooks for an independent Owner only when the provider is offered', () => {
    const ctx = { user: { id: 'owner', admin: true, owner: true } }
    expect(titles('webhooks', { ...ctx, integrations: [] })).toEqual([])
    expect(titles('home assistant', { ...ctx, integrations: [] })).toEqual([])
    expect(titles('webhooks', { ...ctx, integrations: ['webhook'] })).toContain('Webhooks')
    expect(titles('webhooks', { ...ctx, supervised: true, integrations: ['webhook'] })).not.toContain('Webhooks')
  })

  it('keeps Webhooks discoverable for accounts that can manage their own historical connections', () => {
    const ctx = { user: { id: 'athlete' }, legacyWebhooks: true }
    expect(titles('webhooks', ctx)).toContain('Webhooks')
    expect(titles('webhooks', { ...ctx, supervised: true })).toContain('Webhooks')
    expect(titles('webhooks', { ...ctx, legacyWebhooks: false, integrations: ['webhook'] })).not.toContain('Webhooks')
  })
})
