import { describe, it, expect } from 'vitest'
import { pilotAllowed, pilotKey, shortcutRunUrl, measuredWatch, nextPilotDelay, newRecentWorkout, recentWorkoutReceipt, receiptTiming, shortcutCallbackUrl } from './connect-sync-pilot.js'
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

describe('pilot receipt measurement and experimental return', () => {
  it('uses the server receipt timestamp rather than the detection time', () => {
    const end=1800000000000, tap=end+5000, receivedAt=end+7300
    expect(receiptTiming({end,receivedAt},tap)).toEqual({endToServer:7.3,tapToServer:2.3})
    expect(receiptTiming({end,receivedAt:end+1000},tap)).toEqual({endToServer:1,tapToServer:null})
    expect(receiptTiming({end},tap)).toEqual({endToServer:null,tapToServer:null})
    expect(receiptTiming({end,receivedAt:end-1},tap)).toEqual({endToServer:null,tapToServer:null})
  })
  it('never attributes a timing to one of several new recent workouts', () => {
    const at=1800000000000, now=at+4000
    const fresh={id:'fresh',end:at-1000,receivedAt:at+1000}
    expect(recentWorkoutReceipt([fresh],[],at,now)).toEqual({found:true,record:fresh})
    expect(recentWorkoutReceipt([fresh,{id:'second',end:at}],[],at,now)).toEqual({found:true,record:null})
    expect(recentWorkoutReceipt([fresh],['fresh'],at,now)).toEqual({found:false,record:null})
  })
  it('uses the exact named shortcut and a fixed staging-only URL', () => {
    const url=new URL(shortcutCallbackUrl())
    expect(url.protocol).toBe('shortcuts:')
    expect(url.host).toBe('x-callback-url')
    expect(url.pathname).toBe('/run-shortcut')
    expect(url.searchParams.get('name')).toBe('PRUEBA VANT CONNECT')
    expect(url.searchParams.get('x-success')).toBe('https://vant-stg-web-vant-002-staging.up.railway.app/#/settings/integrations')
  })
})

it('bounds passive observation to five minutes with a lower polling frequency', () => {
  expect(nextPilotDelay(0,'passive')).toBe(5000)
  expect(nextPilotDelay(60_000,'passive')).toBe(15000)
  expect(nextPilotDelay(299_000,'passive')).toBe(1000)
  expect(nextPilotDelay(300_000,'passive')).toBe(null)
})
