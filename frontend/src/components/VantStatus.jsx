import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getLang, useLang } from '../lib/i18n.js'
import { mount, update } from './vant-status.js'
import './VantStatus.css'

export default function VantStatus({ metrics, children }) {
  useLang()
  const locale = getLang()
  const container = useRef(null)
  const mountedLocale = useRef(null)
  const [card, setCard] = useState(null)

  useLayoutEffect(() => {
    const element = container.current
    if (mountedLocale.current === locale) update(element, metrics)
    else {
      setCard(mount(element, { locale, metrics }))
      mountedLocale.current = locale
    }
  }, [locale, metrics])

  return <><div ref={container} />{card && children && createPortal(children, card)}</>
}
