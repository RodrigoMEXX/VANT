// Presentation only: server authorization remains authoritative.
export const isOwnerAccount = user => !!(user?.owner || user?.managedAccess?.role === 'owner')
export const showAccountDeletion = c => !!c.user && !c.demo && !isOwnerAccount(c.user)
export const showLocalReset = c => !c.user && !c.demo && !c.supervised && !c.localAccountCopy
export const showRegistration = c => !c.mobile && !c.demo && !c.user && c.registrationOpen !== false
export const hasLocalAccountCopy = () => {
  try { return !!(localStorage.getItem('gym_owner') || localStorage.getItem('gym_user')) } catch { return true }
}

// No provisional contact address or mail headers derived from config.
export function supportMailto(value) {
  const address = typeof value === 'string' ? value.trim() : ''
  return /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address)
    ? 'mailto:' + encodeURIComponent(address).replace(/%40/g, '@') : null
}
