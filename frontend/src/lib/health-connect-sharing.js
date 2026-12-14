import { api, remoteAuth } from './api.js'
import { withTimeout } from './coach-secrets.js'
import { transferHealthPages } from './health-connect-transfer.js'

export const HEALTH_CONNECT_ROOT = '/api/health-connect'
const KEY = 'vant.healthConnect.sharing'
let running = null
let generation = 0

async function modules() {
  const [{ Capacitor, CapacitorHttp, registerPlugin }, { SecureStorage }] = await Promise.all([
    import('@capacitor/core'), import('@aparajita/capacitor-secure-storage'),
  ])
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') throw new Error('health-android-required')
  return { CapacitorHttp, secure: SecureStorage, native: registerPlugin('HealthConnect') }
}

const normalized = value => String(value || '').replace(/\/+$/, '')
const json = value => {
  try { return JSON.parse(value) } catch { return null }
}

function validBase(base) {
  const url = new URL(base)
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
}

export async function connectHealthSharing(userId, scopes, history) {
  const base = normalized(remoteAuth()?.base)
  if (!base || !validBase(base) || !userId || !scopes.length) throw new Error('health-https-required')
  const { secure, native } = await modules()
  const { types } = await native.requestExportPermissions({ scopes, history })
  if (!types.some(item => item.granted && scopes.includes(item.scope))) throw new Error('health-no-permissions')
  if (base !== normalized(remoteAuth()?.base)) throw new Error('health-profile-changed')
  await running?.catch(() => {})
  const previous = json(await withTimeout(secure.get(KEY)).catch(() => null))
  const deviceId = previous?.deviceId || globalThis.crypto.randomUUID()
  const connection = await api(HEALTH_CONNECT_ROOT + '/connect', {
    method: 'POST', body: JSON.stringify({ consent: true, deviceId, scopes }),
  })
  if (base !== normalized(connection.url) || !connection.token?.startsWith(userId + '.vhc1_')) {
    throw new Error('health-profile-changed')
  }
  const config = { userId, base, deviceId, token: connection.token, scopes, history,
    timezone: previous?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', cursors: {} }
  try { await withTimeout(secure.set(KEY, JSON.stringify(config))) } catch (error) {
    await api(HEALTH_CONNECT_ROOT + '/disconnect', { method: 'POST' }).catch(() => {})
    throw error
  }
}

export async function syncHealthSharing(userId, isCurrent = () => true) {
  if (running) return running
  const ticket = generation
  running = (async () => {
    const { secure, native, CapacitorHttp } = await modules()
    const config = json(await withTimeout(secure.get(KEY)))
    const active = () => ticket === generation && isCurrent() && !document.hidden &&
      config?.userId === userId && config.base === normalized(remoteAuth()?.base)
    if (!active() || !validBase(config.base) || !config.token) throw new Error('health-connection-required')
    return transferHealthPages({
      config, native, shouldContinue: active,
      store: current => withTimeout(secure.set(KEY, JSON.stringify(current))),
      upload: async body => {
        if (!active()) throw new Error('health-profile-changed')
        const response = await CapacitorHttp.request({
          url: config.base + HEALTH_CONNECT_ROOT + '/sync', method: 'POST', data: body,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.token,
            'X-Device-Id': config.deviceId },
          disableRedirects: true, connectTimeout: 10000, readTimeout: 20000,
        })
        if (response.status !== 200) throw new Error('health-upload-' + response.status)
        return typeof response.data === 'string' ? json(response.data) : response.data
      },
    })
  })().finally(() => { running = null })
  return running
}

export async function stopHealthSharing({ revoke = true, erase = false, owner } = {}) {
  generation++
  await running?.catch(() => {})
  const { secure } = await modules()
  const prior = json(await withTimeout(secure.get(KEY)).catch(() => null))
  if (owner && (prior?.userId !== owner || prior?.base !== normalized(remoteAuth()?.base))) return
  if (revoke) {
    await api(HEALTH_CONNECT_ROOT + (erase ? '' : '/disconnect'), { method: erase ? 'DELETE' : 'POST', timeout: 10000 })
  }
  if (prior?.deviceId) await withTimeout(secure.set(KEY, JSON.stringify({ deviceId: prior.deviceId })))
}
