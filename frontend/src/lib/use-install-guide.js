import {useCallback,useEffect,useRef,useState} from 'react'
import {installMode,installPlatform,installOfferAllowed,installVisit,INSTALL_GUIDE_REQUEST,watchInstallOffer} from './install-guide.js'
import {useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {tourState} from './tour.js'

const priority=()=>!!document.querySelector('[data-vant-install-guide-priority]')
const otherModal=()=>!!document.querySelector('[aria-modal="true"]:not(.vant-install-guide),[role="alertdialog"],dialog[open]:not(.vant-install-guide)')
function focusedField(){const a=document.activeElement;return !!a&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName||'')||a.isContentEditable)}
function busy(){return !!useStore.getState().S?.active||!!useUI.getState().sheets.length||!!tourState()||otherModal()||focusedField()}

// Shell owns the lifetime of the optional modal; local visit state survives route and account
// remounts, but not a full reload. Native/app launches never automatically receive it.
export function useInstallGuide({ready,native=false,landing,route,manualReady}){
  const [open,setOpen]=useState(false),[detected,setDetected]=useState(false)
  const current=useRef({ready,native,landing,route,manualReady,open})
  current.current={ready,native,landing,route,manualReady,open}
  const close=useCallback((never=false)=>{
    if(never)installVisit.never();else installVisit.dismiss()
    setOpen(false)
  },[])
  const present=useCallback(()=>{
    installVisit.present()
    setDetected(installMode()||installVisit.installed())
    setOpen(true)
  },[])
  // Without a supported OS the help entry can still be used, but no automatic desktop modal.
  useEffect(()=>{
    if(native||!ready||!landing||open||!installVisit.canOffer()||!installPlatform()||installMode())return
    return watchInstallOffer({
      allowed:()=>{
        const c=current.current
        return installVisit.canOffer()&&installOfferAllowed({
          ready:c.ready,mobileNative:c.native,platform:installPlatform(),
          installed:installMode()||installVisit.installed(),active:!!useStore.getState().S?.active,
          overlay:busy(),landing:c.landing,visible:document.visibilityState!=='hidden',
          priority:priority(),
        })
      },present,
    })
  },[ready,native,landing,open,route,present])
  useEffect(()=>{
    if(native)return
    const requested=()=>{
      const c=current.current
      if(c.open||!c.manualReady||busy()||priority()||installMode())return
      present()
    }
    const installed=()=>{
      installVisit.detectInstall()
      if(current.current.open)setDetected(true)
    }
    const modeChanged=()=>{if(installMode())installed()}
    window.addEventListener(INSTALL_GUIDE_REQUEST,requested)
    window.addEventListener('appinstalled',installed)
    document.addEventListener('visibilitychange',modeChanged)
    const media=['standalone','fullscreen','minimal-ui'].map(mode=>{
      try{return window.matchMedia?.(`(display-mode: ${mode})`)}catch{return null}
    })
    for(const m of media){if(m?.addEventListener)m.addEventListener('change',modeChanged);else m?.addListener?.(modeChanged)}
    return()=>{
      window.removeEventListener(INSTALL_GUIDE_REQUEST,requested);window.removeEventListener('appinstalled',installed)
      document.removeEventListener('visibilitychange',modeChanged)
      for(const m of media){if(m?.removeEventListener)m.removeEventListener('change',modeChanged);else m?.removeListener?.(modeChanged)}
    }
  },[native,present])
  const previousRoute=useRef(route)
  useEffect(()=>{
    if(open&&(!manualReady||previousRoute.current!==route))close()
    previousRoute.current=route
  },[open,manualReady,route,close])
  return {open,detected,close}
}
