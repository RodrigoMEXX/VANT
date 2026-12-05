import { describe, expect, it } from 'vitest'
import { healthSyncFreshness, isHealthSyncIPhone, HEALTHYSYNC_STORE_URL } from './healthsync-freshness.js'
const now = new Date(2026, 11, 5, 10).getTime()
const hour = 3600000
const sample = (overrides = {}) => ({ data: { connected: true, verifiedAt: now - hour, lastSync: now - hour, lastData: now - hour, scopes: ['workouts','recovery'], daily: [{d:'2026-12-04',sleep:25200}], ...overrides } })
describe('HealthySync freshness notice', () => {
  it('shows the fallback for old uploads, including the exact boundary', () => {
    expect(healthSyncFreshness(sample({lastSync:now-18*hour}),now)?.reason).toBe('old-upload')
    expect(healthSyncFreshness(sample({lastSync:now-24*hour}),now)?.reason).toBe('old-upload')
  })
  it('offers a morning reminder only when established sleep is missing and the upload predates 06:00', () => {
    expect(healthSyncFreshness(sample({lastSync:now-5*hour}),now)?.reason).toBe('morning-sleep')
    expect(healthSyncFreshness(sample({lastSync:now-5*hour,daily:[]}),now)).toBeNull()
    expect(healthSyncFreshness(sample({lastSync:now-5*hour,daily:[{d:'2026-12-04',sleep:25000},{d:'2026-12-05',sleep:27000}]}),now)).toBeNull()
    expect(healthSyncFreshness(sample({lastSync:now-5*hour,scopes:['workouts']}),now)).toBeNull()
  })
  it('disappears after a morning upload without pretending that missing metrics arrived', () => {
    expect(healthSyncFreshness(sample(),now)).toBeNull()
    expect(healthSyncFreshness(sample({lastData:now-72*hour}),now)).toBeNull()
  })
  it('does not infer a sync failure from an empty workout list', () => {
    expect(healthSyncFreshness(sample({scopes:['workouts'],workoutCount:0}),now)).toBeNull()
  })
  it('does not interrupt onboarding, disconnected users, or invalid/error responses', () => {
    for (const state of [null,{error:true,...sample()},sample({connected:false}),sample({disconnected:true}),sample({verifiedAt:null}),sample({lastSync:null}),sample({lastData:null}),sample({scopes:[]}),sample({lastSync:now+1})]) expect(healthSyncFreshness(state,now)).toBeNull()
  })
  it('uses the official store page and gates the CTA to iPhone', () => {
    expect(HEALTHYSYNC_STORE_URL).toBe('https://apps.apple.com/mx/app/healthysync/id6776575569')
    expect(isHealthSyncIPhone({userAgent:'Mozilla iPhone'})).toBe(true)
    expect(isHealthSyncIPhone({userAgent:'Android'})).toBe(false)
  })
})
