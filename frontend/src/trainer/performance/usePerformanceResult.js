import { useEffect, useState } from 'react'
import { todayISO } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { getMemberPerformance, trainerError } from '../../lib/trainer-api.js'

export function usePerformanceDate() {
  const [today, setToday] = useState(todayISO)
  const [attempt, setAttempt] = useState(0)
  const retry = () => setAttempt(value => value + 1)
  useEffect(() => {
    const refresh = () => { setToday(todayISO()); setAttempt(value => value + 1) }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  return { today, attempt, retry }
}

export function usePerformanceResult(athleteId, range, today, attempt) {
  const from = range?.from
  const to = range?.to
  const [response, setResponse] = useState(null)
  const key = JSON.stringify([athleteId, today, from, to, attempt])
  useEffect(() => {
    if (!from || !to) return
    const controller = new AbortController()
    getMemberPerformance(athleteId, { from, to, today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted && data.athleteId === athleteId && data.range?.from === from && data.range?.to === to) {
          setResponse({ key, data })
        } else if (!controller.signal.aborted) setResponse({ key, error: t('Could not load performance.') })
      }).catch(error => {
        if (controller.signal.aborted) return
        const denied = [401, 403, 404].includes(error.status)
        setResponse({ key, denied, error: denied ? t('Performance data is no longer shared.') : trainerError(error) })
      })
    return () => controller.abort()
  }, [athleteId, from, to, today, key])
  return { key, current: response?.key === key ? response : null }
}
