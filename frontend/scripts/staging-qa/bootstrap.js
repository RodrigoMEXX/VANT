(() => {
  const host = 'vant-stg-web-vant-002-staging.up.railway.app'
  if (![host, 'localhost', '127.0.0.1'].includes(location.hostname) || !location.pathname.startsWith('/vant-qa/')) return

  const prefix = 'vant-qa:'
  const proto = Storage.prototype
  const get = proto.getItem
  const set = proto.setItem
  const remove = proto.removeItem
  const local = localStorage
  const mode = () => get.call(local, prefix + 'fault') || 'normal'
  const fail = () => { throw new DOMException('Fallo simulado en Staging', 'QuotaExceededError') }

  proto.getItem = function (key) {
    return get.call(this, this === local ? prefix + key : key)
  }
  proto.setItem = function (key, value) {
    if (this !== local) return set.call(this, key, value)
    if (mode() !== 'normal' && key === 'gym_state_v1') fail()
    if (mode() === 'total' && key.startsWith('gym_workout_recovery:')) fail()
    return set.call(this, prefix + key, value)
  }
  proto.removeItem = function (key) {
    return remove.call(this, this === local ? prefix + key : key)
  }
  // No diagnostic action may erase the shared origin's real profile.
  proto.clear = function () { throw new Error('Clear disabled in the synthetic profile') }

  const open = IDBFactory.prototype.open
  IDBFactory.prototype.open = function (name, ...args) {
    if (mode() === 'total' && name === 'vant-workout-recovery') fail()
    return open.call(this, prefix + name, ...args)
  }
  const deleteDatabase = IDBFactory.prototype.deleteDatabase
  IDBFactory.prototype.deleteDatabase = function (name) {
    return deleteDatabase.call(this, prefix + name)
  }

  const flags = { mode, select: value => set.call(local, prefix + 'fault', value) }
  window.vantStagingDiagnostic = flags
  const app = document.createElement('script')
  app.type = 'module'
  app.src = document.currentScript.dataset.entry
  document.addEventListener('DOMContentLoaded', () => document.head.append(app), { once: true })
})()
