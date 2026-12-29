import {describe,it,expect,vi} from 'vitest'
import {createInstallVisit,installMode,installPlatform,readInstallOptOut,OFF_KEY,installOfferAllowed} from './install-guide.js'

const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
const env=(options={})=>({navigator:{userAgent:options.ua||'iPhone',platform:options.platform||'',maxTouchPoints:options.touch||0,standalone:options.standalone},matchMedia:query=>({matches:(options.modes||[]).some(mode=>query===`(display-mode: ${mode})`)})})
describe('install guide policy',()=>{
  it.each(['standalone','fullscreen','minimal-ui'])('detects actual %s launch, not a normal tab',mode=>{expect(installMode(env({modes:[mode]}))).toBe(true);expect(installMode(env())).toBe(false)})
  it('detects iOS installed launch and no assumption based on user agent',()=>{expect(installMode(env({standalone:true}))).toBe(true);expect(installMode(env({ua:'iPhone'}))).toBe(false)})
  it('recognises mobile iOS, iPad desktop UA and Android only',()=>{
    expect(installPlatform(env({ua:'iPhone'}).navigator)).toBe('ios')
    expect(installPlatform(env({ua:'Macintosh',platform:'MacIntel',touch:5}).navigator)).toBe('ios')
    expect(installPlatform(env({ua:'Android'}).navigator)).toBe('android')
    expect(installPlatform(env({ua:'Macintosh',platform:'MacIntel',touch:0}).navigator)).toBe(null)
  })
  it('uses local opt-out only for explicit never, session-only otherwise',()=>{
    const storage=memory(),visit=createInstallVisit(storage)
    expect(visit.canOffer()).toBe(true)
    visit.present();visit.dismiss()
    expect(visit.canOffer()).toBe(false);expect(storage.getItem(OFF_KEY)).toBe(null)
    const next=createInstallVisit(storage);expect(next.canOffer()).toBe(true)
    next.present();next.never()
    expect(readInstallOptOut(storage)).toBe(true)
    expect(createInstallVisit(storage).canOffer()).toBe(false)
  })
  it('does not persist success just because a tab was installed elsewhere',()=>{
    const storage=memory(),visit=createInstallVisit(storage);visit.detectInstall()
    expect(visit.canOffer()).toBe(false);expect(visit.installed()).toBe(true)
    expect(storage.getItem(OFF_KEY)).toBe(null);expect(createInstallVisit(storage).canOffer()).toBe(true)
  })
  it('storage denial cannot block navigation or throw',()=>{
    const storage={getItem:()=>{throw Error('blocked')},setItem:()=>{throw Error('blocked')}}
    const visit=createInstallVisit(storage);expect(visit.canOffer()).toBe(true);expect(()=>visit.never()).not.toThrow();expect(visit.canOffer()).toBe(false)
  })
  it('blocks native, installed, desktop, readiness, active and overlay paths',()=>{
    const base={ready:true,mobileNative:false,platform:'ios',installed:false,active:false,overlay:false,landing:true,visible:true,priority:false}
    expect(installOfferAllowed(base)).toBe(true)
    for(const delta of [{ready:false},{mobileNative:true},{platform:null},{installed:true},{active:true},{overlay:true},{landing:false},{visible:false},{priority:true}])expect(installOfferAllowed({...base,...delta})).toBe(false)
  })
})

import {watchInstallOffer} from './install-guide.js'
describe('idle offer',()=>{
  it('waits for setup priority/dialog and user activity, then asks only once',()=>{
    vi.useFakeTimers()
    try{
      const events=new EventTarget();let allowed=false;const present=vi.fn()
      const stop=watchInstallOffer({allowed:()=>allowed,present,events,delay:100,quiet:100})
      vi.advanceTimersByTime(200);expect(present).not.toHaveBeenCalled()
      allowed=true;events.dispatchEvent(new Event('pointerdown'))
      vi.advanceTimersByTime(100);expect(present).not.toHaveBeenCalled()
      events.dispatchEvent(new Event('pointerup'))
      vi.advanceTimersByTime(200);expect(present).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(1000);expect(present).toHaveBeenCalledTimes(1);stop()
    }finally{vi.useRealTimers()}
  })
  it('cancellation stops it without consuming a visit',()=>{
    vi.useFakeTimers()
    try{const present=vi.fn(),stop=watchInstallOffer({allowed:()=>true,present,events:new EventTarget(),delay:100,quiet:100});stop();vi.advanceTimersByTime(1000);expect(present).not.toHaveBeenCalled()}finally{vi.useRealTimers()}
  })
})
