// Same-tab recovery for browser history navigation. The cache is deliberately
// memory-only and scoped to the live account; it never holds a session cookie,
// a full athlete projection or a credential. An assigned draft cannot render
// until the editor has fetched and validated the current authorized plan.
import { useStore } from '../../store/useStore.js'

const drafts = new Map()
const liveOwner = () => useStore.getState().user?.id ?? null
let owner = liveOwner()
useStore.subscribe(state => {
  const next = state.user?.id ?? null
  if (next !== owner) { drafts.clear(); owner = next }
})
const key = (kind, id) => JSON.stringify([kind,id])
export const readScheduleDraft = (account, kind, id) =>
  account && account === liveOwner() ? drafts.get(key(kind,id)) ?? null : null
export function writeScheduleDraft(account, kind, id, entry) {
  if (account && account === liveOwner()) drafts.set(key(kind,id),entry)
}
export function discardScheduleDraft(account, kind, id, expectedBaseline) {
  if (!account || account !== liveOwner()) return
  const slot = key(kind,id)
  if (expectedBaseline === undefined || drafts.get(slot)?.baseline === expectedBaseline) drafts.delete(slot)
}
