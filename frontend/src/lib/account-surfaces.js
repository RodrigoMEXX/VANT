// Presentation only: server authorization remains authoritative.
export const isOwnerAccount = user => !!(user?.owner || user?.managedAccess?.role === 'owner')
export const showAccountDeletion = c => !!c.user && !c.demo && !isOwnerAccount(c.user)
export const showLocalReset = c => !c.user && !c.demo && !c.supervised && !c.localAccountCopy
export const registrationAvailable = config => !!config && config.registration_open !== false && !config.oidc?.only
export const showRegistration = c => !c.mobile && !c.demo && !c.user && c.registrationOpen !== false && !c.oidcOnly
export const hasLocalAccountCopy = () => {
  try { return !!(localStorage.getItem('gym_owner') || localStorage.getItem('gym_user')) } catch { return true }
}

// No provisional contact address or mail headers derived from config.
export function supportMailto(value) {
  const address = typeof value === 'string' ? value.trim() : ''
  const [local, domain, extra] = address.split('@')
  if (extra !== undefined || !domain || !local || address.length > 254 || local.length > 64 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null
  const labels = domain.split('.')
  if (labels.length < 2 || labels.at(-1).length < 2 ||
      !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null
  return 'mailto:' + encodeURIComponent(local).replace(/'/g, '%27') + '@' + domain
}
