// The profile can exceed localStorage's per-origin capacity even when its active draft fits.
// A completed IndexedDB transaction is the fallback when a separate small key also fails.
export const draftKey = owner => 'gym_workout_recovery:' + (owner ?? 'guest')

export function draftDatabase(key, operation, { idb = globalThis.indexedDB, timeout = 1500 } = {}) {
  if (!idb) return Promise.reject(new Error('IndexedDB unavailable'))
  return new Promise((resolve, reject) => {
    let db, transaction, settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      db?.close()
      if (error) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(() => {
      try { transaction?.abort() } catch { /* already finished */ }
      finish(new Error('IndexedDB timeout'))
    }, timeout)
    try {
      const open = idb.open('vant-workout-recovery', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('drafts')
      open.onerror = () => finish(open.error)
      open.onblocked = () => finish(new Error('IndexedDB blocked'))
      open.onsuccess = () => {
        db = open.result
        if (settled) { db.close(); return }
        try {
          const mode = operation ? 'readwrite' : 'readonly'
          try { transaction = db.transaction('drafts', mode, { durability: 'strict' }) }
          catch { transaction = db.transaction('drafts', mode) }
          const store = transaction.objectStore('drafts')
          const request = store.get(key)
          let value
          request.onsuccess = () => {
            value = request.result
            if (!operation) return
            try {
              const next = operation(value)
              if (next === null) store.delete(key)
              else if (next !== undefined) store.put(next, key)
              value = next
            } catch {
              transaction.abort()
            }
          }
          transaction.oncomplete = () => finish(null, value)
          transaction.onabort = () => finish(transaction.error || new Error('IndexedDB aborted'))
          transaction.onerror = () => finish(transaction.error || new Error('IndexedDB write failed'))
        } catch (error) { finish(error) }
      }
    } catch (error) { finish(error) }
  })
}
