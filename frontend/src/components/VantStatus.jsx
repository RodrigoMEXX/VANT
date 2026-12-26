import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getLang, useLang } from '../lib/i18n.js'
import { mount, update } from './vant-status.js'
import './VantStatus.css'

export default function VantStatus({ metrics, children, singleReadiness = false, className }) {
  useLang()
  const locale = getLang()
  const container = useRef(null)
  const mountedLocale = useRef(null)
  const [card, setCard] = useState(null)

  useLayoutEffect(() => {
    const element = container.current
    const key = locale + (singleReadiness ? ":readiness" : ":all")
    if (mountedLocale.current === key) update(element, metrics)
    else {
      setCard(mount(element, { locale, metrics, singleReadiness }))
      mountedLocale.current = key
    }
  }, [locale, metrics, singleReadiness])

  return <><div ref={container} className={className} />{card && children && createPortal(children, card)}</>
}
