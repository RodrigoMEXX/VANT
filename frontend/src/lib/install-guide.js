// Device/browser preference, intentionally not part of the synced account or S state.
// A dismissal only consumes the current JS document's offer. A normal reload/new visit may offer again.
export const OFF_KEY='vant.install-guide.never.v1'
export function installMode(env=globalThis) {
  if(env.navigator?.standalone===true)return true
  return ['standalone','fullscreen','minimal-ui'].some(mode=>{
    try{return !!env.matchMedia?.(`(display-mode: ${mode})`)?.matches}catch{return false}
  })
}
export function installPlatform(nav=globalThis.navigator) {
  const ua=nav?.userAgent||''
  if(/Android/i.test(ua))return 'android'
  if(/iPhone|iPad|iPod/i.test(ua)||(/Macintosh|MacIntel/i.test(ua+' '+(nav?.platform||''))&&nav?.maxTouchPoints>1))return 'ios'
  return null
}
function browserStorage(){try{return globalThis.localStorage}catch{return null}}
export function readInstallOptOut(storage=browserStorage()){
  try{return storage?.getItem(OFF_KEY)==='1'}catch{return false}
}
export function createInstallVisit(storage=browserStorage()){
  let offered=false,installed=false
  return {
    canOffer:()=>!offered&&!installed&&!readInstallOptOut(storage),
    present:()=>{offered=true},
    dismiss:()=>{offered=true},
    never:()=>{offered=true;try{storage?.setItem(OFF_KEY,'1')}catch{/* denied storage: only this visit */}},
    detectInstall:()=>{installed=true;offered=true},
    installed:()=>installed,
  }
}
export function installOfferAllowed({ready,mobileNative,platform,installed,active,overlay,landing,visible,priority}){
  return !!(ready&&!mobileNative&&platform&&!installed&&!active&&!overlay&&landing&&visible&&!priority)
}
const visit=createInstallVisit()
export const installVisit=visit
export const INSTALL_GUIDE_REQUEST='vant:install-guide:request'
export function requestInstallGuide(){globalThis.window?.dispatchEvent(new Event(INSTALL_GUIDE_REQUEST))}

const INTERACTION=['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','keydown','wheel','scroll','input','hashchange','popstate']
// Recheck the current route, higher-priority UI and focus every time. The watcher only
// presents once and never consumes the visit unless it actually presents.
export function watchInstallOffer({allowed,present,events=globalThis.window,delay=2600,quiet=1600}){
  const options={passive:true,capture:true}
  let last=Date.now(),down=false,timer=null,stopped=false
  const stamp=e=>{
    last=Date.now()
    if(e.type==='pointerdown'||e.type==='touchstart')down=true
    if(/(up|end|cancel)$/.test(e.type))down=false
  }
  const stop=()=>{stopped=true;clearTimeout(timer);INTERACTION.forEach(type=>events?.removeEventListener(type,stamp,options))}
  const check=()=>{
    if(stopped)return
    const elapsed=Date.now()-last
    if((down&&elapsed<5000)||elapsed<quiet){timer=setTimeout(check,Math.max(50,quiet-elapsed,quiet));return}
    if(!allowed()){timer=setTimeout(check,quiet);return}
    stop();present()
  }
  INTERACTION.forEach(type=>events?.addEventListener(type,stamp,options))
  timer=setTimeout(check,delay)
  return stop
}
