import { useLayoutEffect, useRef } from 'react'
import { getLang, useLang } from '../lib/i18n.js'
import { mount, update } from './vant-status.js'
import './VantStatus.css'

export default function VantStatus({ metrics }) {
  useLang()
  const locale = getLang()
  const container = useRef(null)
  const mountedLocale = useRef(null)

  useLayoutEffect(() => {
    const element = container.current
    if (mountedLocale.current === locale) update(element, metrics)
    else {
      mount(element, { locale, metrics })
      mountedLocale.current = locale
    }
  }, [locale, metrics])

  return <div ref={container} />
}
