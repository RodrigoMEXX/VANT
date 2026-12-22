import { describe, expect, it } from 'vitest'
import { isOwnerAccount, showAccountDeletion, showLocalReset, showRegistration, supportMailto } from './account-surfaces.js'

describe('account surfaces', () => {
  it('does not mistake a coach for the Owner', () => {
    expect(isOwnerAccount({ admin: true, managedAccess: { role: 'coach' } })).toBe(false)
    expect(showAccountDeletion({ user: { managedAccess: { role: 'coach' } } })).toBe(true)
    expect(showAccountDeletion({ user: { owner: true } })).toBe(false)
    expect(showAccountDeletion({ user: { managedAccess: { role: 'owner' } } })).toBe(false)
  })
  it('keeps local reset only for an unowned local copy', () => {
    expect(showLocalReset({})).toBe(true)
    for (const ctx of [{ user: {} }, { localAccountCopy: true }, { demo: true }, { supervised: true }]) {
      expect(showLocalReset(ctx)).toBe(false)
    }
  })
  it('honors explicit registration closure and retains legacy configuration', () => {
    expect(showRegistration({ registrationOpen: false })).toBe(false)
    expect(showRegistration({ registrationOpen: true })).toBe(true)
    expect(showRegistration({ registrationOpen: true, oidcOnly: true })).toBe(false)
    expect(showRegistration({})).toBe(true)
  })
  it('uses only one configured mailbox, never a mail header or URI', () => {
    expect(supportMailto(' QA+privacy@example.test ')).toBe('mailto:QA%2Bprivacy@example.test')
    expect(supportMailto("o'neil@example.test")).toBe('mailto:o%27neil@example.test')
    for (const input of [null, '', 'mailto:qa@example.test', 'a@example.test?bcc=b@example.test', 'a@example.test\r\nBCC:b@example.test', 'a@example.test,b@example.test', 'a@example-.test', 'a@-example.test', 'a@example..test', '.a@example.test']) {
      expect(supportMailto(input)).toBeNull()
    }
  })
})
