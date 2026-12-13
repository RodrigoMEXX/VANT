import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { fmtDate, fmtNum } from '../lib/format.js'
import { readinessText as t } from '../lib/readiness-copy.js'
import { dateLocale } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

const replies = { better: 'I feel better', same: 'Matches how I feel', worse: 'I feel worse' }
const sourceLabels = {
  predictive: 'Estimated from training',
  hybrid: 'Training + wearable',
  physiological: 'Based on physiological data',
}
const levels = {
  optimal: 'Estimated recovery is high.',
  favorable: 'Estimated recovery is favorable.',
  moderate: 'Estimated recovery is moderate.',
  low: 'Estimated recovery is low.',
}
const flags = {
  hrv_low: 'HRV below your usual range',
  hrv_high_context: 'HRV above your usual range',
  rhr_high: 'Resting heart rate above your usual range',
  sleep_low: 'Estimated rest is low',
}
const requestPath = (zone, endpoint = '') => '/api/readiness' + endpoint + '?timezone=' + encodeURIComponent(zone)
const post = (path, method, data) => api(path, { method, body: JSON.stringify(data) })
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

function latestSnapshot(current, received) {
  if (current?.local_date !== received?.local_date || !current) return received
  return (current.revision ?? 0) > (received.revision ?? 0) ||
    (current.feedback_revision ?? 0) > (received.feedback_revision ?? 0) ? current : received
}

export function readinessPeriod(now, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const part = name => parts.find(p => p.type === name).value
  const hour = Number(part('hour'))
  return [part('year'), part('month'), part('day'), hour < 6 ? 'early' : hour < 12 ? 'morning' : 'late'].join('-')
}

function sourceOf(row) {
  if (row.mode === 'hybrid' && row.sources?.sleep?.source === 'manual'
    && row.components.hrv === null && row.components.rhr === null) return 'Training + logged sleep'
  return sourceLabels[row.mode]
}

export default function ReadinessCard({ blocked = false, renderStatus }) {
  const localZone = deviceZone()
  const preferredZone = useStore(s => s.S.reminder?.tz || s.S.checkinReminder?.tz)
  const lastSynced = useStore(s => s.sync?.lastSynced)
  const active = useStore(s => !!s.S.active || s.tourSandbox || s.sync?.held)
  const sheetsOpen = useUI(s => s.sheets.length > 0)
  const [data, setData] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [period, setPeriod] = useState('')
  const [presented, setPresented] = useState(null)
  const [detail, setDetail] = useState(false)
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const mounted = useRef(false)
  const attempted = useRef(null)
  const prompt = useRef(null)
  const detailsButton = useRef(null)
  const snapshot = data?.current
  const today = !!snapshot && snapshot.local_date === data?.local_date && snapshot.local_date === period.slice(0, 10)
  const score = snapshot?.final_readiness
  const hasScore = score != null
  const zone = data?.timezone || preferredZone || localZone
  const auto = !blocked && !active && !sheetsOpen && today && hasScore && !snapshot?.feedback &&
    presented === snapshot?.local_date && period.endsWith('-morning')

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const check = () => {
      try { setPeriod(readinessPeriod(Date.now(), zone)) }
      catch { setPeriod(readinessPeriod(Date.now(), localZone)) }
    }
    const foreground = () => {
      if (document.visibilityState === 'hidden') return
      check()
      setRefresh(n => n + 1)
    }
    check()
    const timer = setInterval(check, 15_000)
    document.addEventListener('visibilitychange', foreground)
    window.addEventListener('focus', foreground)
    window.addEventListener('online', foreground)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', foreground)
      window.removeEventListener('focus', foreground)
      window.removeEventListener('online', foreground)
    }
  }, [zone, localZone])

  useEffect(() => {
    if (!period || document.visibilityState === 'hidden') return
    let cancelled = false
    api(requestPath(localZone)).then(result => {
      if (cancelled) return
      setData(current => ({ ...result, current: latestSnapshot(current?.current, result.current) }))
      setError(previous => previous === 'Readiness is temporarily unavailable.' ? null : previous)
    }).catch(e => {
      if (!cancelled && e.status !== 404) setError('Readiness is temporarily unavailable.')
    })
    return () => { cancelled = true }
  }, [localZone, period, refresh, lastSynced, active])

  useEffect(() => {
    if (!data?.can_claim || blocked || active || sheetsOpen || !period.endsWith('-morning') || attempted.current === data.local_date) return
    const date = data.local_date
    const claim = () => {
      if (attempted.current === date || document.visibilityState === 'hidden' ||
        document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return
      attempted.current = date
      post(requestPath(localZone, '/claim'), 'POST', { date }).then(result => {
        if (!mounted.current || !result.claimed) return
        setData(current => current?.local_date === date ? { ...current, current: latestSnapshot(current.current, result.snapshot), can_claim: false } : current)
        setPresented(date)
      }).catch(() => {})
    }
    claim()
    const timer = setInterval(() => {
      if (attempted.current === date) clearInterval(timer)
      else claim()
    }, 1000)
    return () => clearInterval(timer)
  }, [data?.can_claim, data?.local_date, blocked, active, sheetsOpen, localZone, period])

  function dismiss() {
    if (prompt.current?.contains(document.activeElement)) detailsButton.current?.focus()
    setPresented(null)
  }

  async function respond(feedback) {
    if (busy || !today || !hasScore) return
    setBusy(true)
    setError(null)
    try {
      const result = await post(requestPath(localZone, '/feedback'), 'PUT', {
        date: snapshot.local_date, feedback, revision: snapshot.revision, feedback_revision: snapshot.feedback_revision ?? 0,
      })
      if (!mounted.current) return
      setData(current => current?.local_date === result.snapshot.local_date
        ? { ...current, current: latestSnapshot(current.current, result.snapshot), can_claim: false } : current)
      setHistory(null)
      dismiss()
    } catch (e) {
      if (mounted.current) {
        setError(e.status === 409
          ? 'Readiness changed. Review the current score and try again.'
          : 'Your response could not be confirmed. Try again.')
        if (e.status === 409) setRefresh(n => n + 1)
      }
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  async function loadHistory() {
    setHistoryError(false)
    try {
      const result = await api(requestPath(localZone, '/history'))
      if (mounted.current) setHistory(result)
    } catch {
      if (mounted.current) setHistoryError(true)
    }
  }

  const metric = today && hasScore
    ? { value: score, band: { optimal: 'high', favorable: 'high', moderate: 'moderate', low: 'low' }[snapshot.classification], unit: '%' }
    : { status: error ? 'error' : !data ? 'loading' : 'missing' };
  const status = renderStatus?.(metric)
  if (!data && !error) return status ?? null
  const last = data?.previous || (!today && hasScore ? snapshot : null)
  const replyButtons = <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
    {Object.entries(replies).map(([key, label]) =>
      <Button type="button" key={key} size="sm" disabled={busy} aria-pressed={snapshot?.feedback === key}
        onClick={() => respond(key)}>{t(label)}</Button>)}
  </div>

  return <>
    {status}
    <section className="card" aria-label={t('Readiness')}>
    <div className="row between">
      <h2 className="tt">{t('Readiness')}</h2>
      {today && hasScore && !renderStatus && <strong aria-live="polite">{fmtNum(score)} / 100</strong>}
    </div>
    {today && hasScore ? <>
      <p className="small">{t(sourceOf(snapshot))}
        {snapshot.confidence === 'low' || (snapshot.mode === 'predictive' && snapshot.training_estimated) ? ' · ' + t('Limited data') : ''}</p>
      <p className="small">{t(levels[snapshot.classification])}</p>
    </> : data && <p className="small">{t(period.endsWith('-early')
      ? 'Today’s estimate is available from 06:00.'
      : snapshot?.status === 'stale' ? 'Recent records are insufficient to estimate readiness.' : 'Building your readiness estimate.')}</p>}
    {last && <p className="small dim">{t('Last estimate: {0} / 100 on {1}', fmtNum(last.final_readiness), fmtDate(last.local_date, true))}</p>}
    {today && snapshot?.flags.map(flag => flags[flag] && <p className="small" key={flag}>{t(flags[flag])}</p>)}
    {today && snapshot.feedback && <p className="small" role="status">{t(snapshot.feedback === 'same'
      ? 'Matches how you feel' : 'Adjusted to how you feel')}</p>}
    {today && snapshot.feedback && snapshot.feedback_seen_base !== snapshot.fused_readiness && snapshot.fused_readiness !== null &&
      <p className="small">{t('Updated with synced data')}</p>}
    {auto && <div ref={prompt} role="group" aria-label={t('Does this match how you feel?')} style={{ marginBlock: 12 }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); dismiss() } }}>
      <div className="row between">
        <p className="tt" role="status">{t('Your readiness today is {0}.', fmtNum(snapshot.fused_readiness))} {t('Does this match how you feel?')}</p>
        <button type="button" className="iconbtn" aria-label={t('Close')} onClick={dismiss}><Icon name="xmark" /></button>
      </div>
      {replyButtons}
      <Button type="button" variant="ghost" size="sm" onClick={dismiss}>{t('Not now')}</Button>
    </div>}
    {error && <p className="small" role="status">{t(error)}{' '}
      <Button type="button" size="sm" onClick={() => setRefresh(n => n + 1)}>{t('Refresh')}</Button></p>}
    <button type="button" ref={detailsButton} className="btn plain sm" aria-expanded={detail}
      onClick={() => setDetail(v => !v)}>{t('Readiness details')}</button>
    {detail && <>
      {snapshot && <p className="small dim">{fmtDate(snapshot.local_date, true)} · {t('{0} of 7 training days resolved', fmtNum(snapshot.resolved_days_7))}</p>}
      {snapshot?.computed_at && <p className="small dim">{t('Updated {0}', new Intl.DateTimeFormat(dateLocale(), {
        dateStyle: 'short', timeStyle: 'short', timeZone: snapshot.timezone,
      }).format(new Date(snapshot.computed_at)))}</p>}
      {snapshot?.sources && Object.entries(snapshot.sources).map(([metric, source]) => <p className="small" key={metric}>
        {t({ hrv: 'HRV', rhr: 'Resting heart rate', sleep: 'Sleep' }[metric])}: {source.provider}{source.method && ' · ' + source.method}
        {metric === 'sleep' && source.source === 'estimated' && ' · ' + t('Estimate from sleep duration')}
        {metric === 'hrv' && source.protocol === 'apple-health-daily-context' && ' · ' + t('Provisional daily reference')}
      </p>)}
      {snapshot?.missing.filter(metric => metric !== 'predictive').length > 0 && <p className="small dim">{t('Unavailable for this estimate: {0}',
        snapshot.missing.filter(metric => metric !== 'predictive').map(metric => t({ hrv: 'HRV', rhr: 'Resting heart rate', sleep: 'Sleep' }[metric])).join(', '))}</p>}
      {today && hasScore && !auto && <div style={{ marginBlock: 8 }}>
        <p className="small">{t('Does this match how you feel?')} · {fmtNum(snapshot.fused_readiness)} / 100</p>
        {replyButtons}
      </div>}
      <Button type="button" size="sm" onClick={loadHistory}>{t('Last 7 days')}</Button>
      {historyError && <p className="small" role="status">{t('Readiness history is temporarily unavailable.')}</p>}
      {history && <>
        <p className="small">{t('{0} of {1} days with a score', fmtNum(history.summary.valid_days), fmtNum(history.summary.days))}
          {history.summary.average !== null && ' · ' + t('Average {0}', fmtNum(Math.round(history.summary.average * 10) / 10))}</p>
        <ul className="small">
          {history.snapshots.map(row => <li key={row.local_date}>
            {fmtDate(row.local_date, true)} · {row.final_readiness === null ? t('No score') : `${fmtNum(row.final_readiness)} / 100 · ${t(sourceOf(row))}`}
          </li>)}
        </ul>
      </>}
    </>}
    </section>
  </>
}
