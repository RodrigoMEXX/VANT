import { describe, it, expect } from 'vitest'
import { pilotAllowed, pilotKey, shortcutRunUrl, measuredWatch, nextPilotDelay, newRecentWorkout } from './connect-sync-pilot.js'
describe('isolated Connect pilot', () => {
  it('is visible on Staging only, on an iPhone with a signed-in account and HealthSync', () => {
    const good = { hostname: 'vant-stg-web-vant-002-staging.up.railway.app', owner: 'qa', healthsync: true, iphone: true }
    expect(pilotAllowed(good)).toBe(true)
    for (const x of [{ hostname: 'trainvant.com' },{owner:null},{healthsync:false},{iphone:false}]) expect(pilotAllowed({...good,...x})).toBe(false)
    expect(pilotKey('qa')).not.toBe(pilotKey('other'))
  })
  it('launches only the separately named shortcut and never mistakes missing or zero metrics for a result', () => {
    expect(shortcutRunUrl()).toBe('shortcuts://run-shortcut?name=PRUEBA%20VANT%20CONNECT')
    expect(measuredWatch({ kcal:0, avgHr:null })).toBe(false)
    expect(measuredWatch({ avgHr:120 })).toBe(true)
    expect(measuredWatch(undefined)).toBe(false)
  })
  it('does not count an unrelated upload or a previously present workout as a fresh receipt', () => {
    const now = 1_800_000_000_000
    expect(newRecentWorkout([{ id:'old', end:now-1000 }], ['old'], now, now)).toBe(false)
    expect(newRecentWorkout([{ id:'historical', end:now-86400000 }], [], now, now)).toBe(false)
    expect(newRecentWorkout([{ id:'new', end:now-1000 }], ['old'], now, now)).toBe(true)
  })
  it('stops foreground checks after the bounded observation period', () => {
    expect(nextPilotDelay(0)).toBe(3000)
    expect(nextPilotDelay(28_000)).toBe(2000)
    expect(nextPilotDelay(30_000)).toBe(null)
  })
})
