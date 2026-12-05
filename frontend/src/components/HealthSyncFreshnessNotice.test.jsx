// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import HealthSyncFreshnessNotice from './HealthSyncFreshnessNotice.jsx'
const mocks = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('../lib/i18n.js', () => ({ getLang: () => 'es' }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../lib/use-healthsync-workouts.js', () => ({ refreshHealthWorkouts: mocks.refresh }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, originalUA
const now = new Date(2026,11,5,10).getTime()
const stale = {data:{connected:true,verifiedAt:now-90000000,lastData:now-90000000,lastSync:now-90000000,scopes:['recovery'],daily:[]}}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now)
  originalUA = Object.getOwnPropertyDescriptor(navigator, 'userAgent')
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'iPhone'})
  mocks.refresh.mockClear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(() => { act(()=>root.unmount()); host.remove(); if(originalUA) Object.defineProperty(navigator,'userAgent',originalUA); else delete navigator.userAgent; vi.useRealTimers() })
const render = async health => { await act(async()=>root.render(<HealthSyncFreshnessNotice health={health}/>)) }
it('links to the App Store and disappears when a later upload is reflected in the hook', async () => {
  await render(stale)
  expect(host.textContent).toContain('Actualiza tu recuperación')
  const link = host.querySelector('a')
  expect(link.href).toBe('https://apps.apple.com/mx/app/healthysync/id6776575569')
  expect(link.target).toBe('_blank')
  await act(async()=>host.querySelector('button').click())
  expect(mocks.refresh).toHaveBeenCalledOnce()
  await render({data:{...stale.data,lastSync:now-1000,lastData:now-2000}})
  expect(host.querySelector('aside')).toBeNull()
})
it('does not show while disconnected or on Android', async () => {
  await render({data:{...stale.data,connected:false}})
  expect(host.querySelector('aside')).toBeNull()
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Android'})
  await render(stale)
  expect(host.querySelector('aside')).toBeNull()
})
