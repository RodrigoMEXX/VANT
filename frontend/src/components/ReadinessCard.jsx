import { useEffect, useId, useRef, useState } from 'react'
import { create } from 'zustand'
import { api } from '../lib/api.js'
import { fmtDate, fmtNum } from '../lib/format.js'
import { readinessText as t } from '../lib/readiness-copy.js'
import { dateLocale, useLang } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import './ReadinessCard.css'
import { SmartSleepNotice } from './SmartSyncLegacy.jsx'
import { useSmartSyncDialogOpen } from './SmartSyncNotice.jsx'
import MorningCheckin from './MorningCheckin.jsx'
import { advancedOf } from '../lib/supervised.js'
import { HEALTHSYNC_UPDATED } from '../lib/use-healthsync-workouts.js'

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

function latestMorning(current, received) {
  if (!current || !received || current.local_date !== received.local_date) return received
  return current.input_revision > received.input_revision || current.readiness?.revision > received.readiness?.revision
    ? current : received
}
function mergeData(current,result) {
  return {...result,current:latestSnapshot(current?.current,result.current),
    ...(Object.hasOwn(result,'morning_v2')?{morning_v2:latestMorning(current?.morning_v2,result.morning_v2)}:{})}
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

// Ephemeral UI-only claim state for the current signed-in browser session, not stored health data.
// Home unmounts during a workout/navigation; a successful server claim must not be lost with it.
// Reset on every account/server transition, so a slow previous session cannot hand off a grant.
const useAdaptivePrompt = create(() => ({ entry: null }))
const promptEntry = () => useAdaptivePrompt.getState().entry
const setPromptEntry = entry => useAdaptivePrompt.setState({ entry })
const samePrompt = entry => promptEntry() === entry
useStore.subscribe?.((current, previous) => {
  if (current.user?.id !== previous.user?.id || current.sync?.server !== previous.sync?.server) setPromptEntry(null)
})

export default function ReadinessCard({ blocked = false, renderStatus }) {
  useLang()
  const localZone = deviceZone()
  const preferredZone = useStore(s => s.S.reminder?.tz || s.S.checkinReminder?.tz)
  const lastSynced = useStore(s => s.sync?.lastSynced)
  const active = useStore(s => !!s.S.active || s.tourSandbox || s.sync?.held)
  const sheetsOpen = useUI(s => s.sheets.length > 0)
  const [data, setData] = useState(null)
  const [initialFetched,setInitialFetched]=useState(false)
  const [claimInFlight,setClaimInFlight]=useState(false)
  const [refresh, setRefresh] = useState(0)
  const [period, setPeriod] = useState('')
  const [presented, setPresented] = useState(null)
  const adaptiveEntry = useAdaptivePrompt(s=>s.entry)
  const [manualDate, setManualDate] = useState(null)
  const [manualLoading,setManualLoading]=useState(false)
  const manualRequest=useRef(null)
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const mounted = useRef(false)
  const attempted = useRef(null)
  const prompt = useRef(null)
  const feedbackButton = useRef(null)
  const titleId = useId()
  const smartSyncOpen = useSmartSyncDialogOpen()
  const actualSleep = useStore(s => s.config?.actually_sleep_active === true)
  const contextualSync = useStore(s => s.config?.contextualSmartSync === true)
  const advanced = useStore(advancedOf)
  const adaptive = !!data && Object.hasOwn(data,'morning_v2')
  const morning = data?.morning_v2
  const adaptiveToday = !!morning && morning.local_date === period.slice(0,10) && morning.local_date === data?.local_date
  const readyToClaim = adaptive ? morning?.can_claim : data?.can_claim
  const snapshot = data?.current
  const today = !!snapshot && snapshot.local_date === data?.local_date && snapshot.local_date === period.slice(0, 10)
  const score = snapshot?.final_readiness
  const hasScore = score != null
  const zone = data?.timezone || preferredZone || localZone
  const canOpen = !blocked && !active && !sheetsOpen && !smartSyncOpen
  const auto = canOpen && presented === data?.local_date &&
    (adaptive ? adaptiveToday : period.endsWith('-morning') && today && hasScore && !snapshot?.feedback)
  const open = auto || (canOpen && (adaptive ? adaptiveToday : today && hasScore) && manualDate === data?.local_date)
  // Installation is optional: don't cover a pending/claimed morning assessment, even
  // while its API response is pending and before the native dialog is present in the DOM.
  const awaitingClaim=!!(readyToClaim&&data?.local_date&&attempted.current!==data.local_date&&
    (adaptive?adaptiveToday&&adaptiveEntry?.date!==data.local_date:period.endsWith('-morning')))
  const pendingAdaptive=adaptiveEntry?.date===data?.local_date&&['requested','granted','presented'].includes(adaptiveEntry?.phase)
  const installPriority=!initialFetched||claimInFlight||manualLoading||awaitingClaim||pendingAdaptive||open
  const installPriorityMarker=installPriority?<span hidden data-vant-install-guide-priority/>:null


  useEffect(() => {
    const dialog = prompt.current
    if (!open || !dialog) return
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.open = true
    dialog.querySelector('h2')?.focus()
    return () => {
      const returnFocus = dialog.contains(document.activeElement)
      if (typeof dialog.close === 'function') dialog.close()
      if (returnFocus) feedbackButton.current?.focus()
    }
  }, [open])


  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; manualRequest.current?.abort(); manualRequest.current=null }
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
    const lateSleep = actualSleep ? setInterval(() => { if (!active && document.visibilityState !== 'hidden') foreground() }, 60_000) : null
    document.addEventListener('visibilitychange', foreground)
    window.addEventListener('focus', foreground)
    window.addEventListener('online', foreground)
    window.addEventListener('pageshow', foreground)
    window.addEventListener(HEALTHSYNC_UPDATED, foreground)
    return () => {
      clearInterval(timer)
      if(lateSleep) clearInterval(lateSleep)
      document.removeEventListener('visibilitychange', foreground)
      window.removeEventListener('focus', foreground)
      window.removeEventListener('online', foreground)
      window.removeEventListener('pageshow', foreground)
      window.removeEventListener(HEALTHSYNC_UPDATED, foreground)
    }
  }, [zone, localZone, actualSleep, active])

  useEffect(() => {
    if (!period || document.visibilityState === 'hidden') return
    let cancelled = false
    api(requestPath(localZone)).then(result => {
      if (cancelled) return
      setData(current => mergeData(current,result))
      setError(previous => previous === 'Readiness is temporarily unavailable.' ? null : previous)
    }).catch(e => {
      if (!cancelled && e.status !== 404) setError('Readiness is temporarily unavailable.')
    }).finally(()=>{if(!cancelled)setInitialFetched(true)})
    return () => { cancelled = true }
  }, [localZone, period, refresh, lastSynced, active])

  useEffect(() => {
    if (!readyToClaim || !canOpen || (adaptive ? !adaptiveToday || adaptiveEntry?.date === data.local_date : !period.endsWith('-morning')) || attempted.current === data.local_date) return
    const date = data.local_date
    const claim = () => {
      if (attempted.current === date || (adaptive && promptEntry()?.date === date) || document.visibilityState === 'hidden' ||
        document.querySelector('[aria-modal="true"], [role="alertdialog"], dialog[open]')) return
      // Check live clock before claiming, not the time of the last 15-second render.
      if (adaptive && readinessPeriod(Date.now(), zone).slice(0,10) !== date) return
      attempted.current = date
      setClaimInFlight(true)
      const entry = adaptive ? {date,phase:'requested'} : null
      if (entry) setPromptEntry(entry)
      post(requestPath(localZone, adaptive ? '/morning/claim' : '/claim'), 'POST', { date }).then(result => {
        if (adaptive) {
          // A stale reply after account/server switch or a manual visit cannot restore a grant.
          if (!samePrompt(entry)) return
          if (!result.claimed) {setPromptEntry(null);return}
          setPromptEntry({...entry,phase:'granted'})
        } else if (!result.claimed) return
        if (!mounted.current) return
        setData(current => current?.local_date === date ? adaptive
          ? {...current,morning_v2:{...latestMorning(current.morning_v2,result.morning_v2),can_claim:false}}
          : { ...current, current: latestSnapshot(current.current, result.snapshot), can_claim: false } : current)
        if (!adaptive) setPresented(date)
      }).catch(() => {if(entry && samePrompt(entry))setPromptEntry(null)}).finally(()=>{if(mounted.current)setClaimInFlight(false)})
    }
    claim()
    const timer = setInterval(() => {
      if (attempted.current === date || (adaptive && promptEntry()?.date === date)) clearInterval(timer)
      else claim()
    }, 1000)
    return () => clearInterval(timer)
  }, [readyToClaim, data?.local_date, adaptive, adaptiveToday, adaptiveEntry, canOpen, localZone, period, zone])

  // A successful claim can arrive while Home is unmounted. A later Home only presents it
  // in the same session, after fresh same-date data and all modal guards allow it.
  useEffect(() => {
    const entry = adaptiveEntry
    if (entry?.phase !== 'granted' || !adaptiveToday || !canOpen) return
    const { date } = entry
    const present = () => {
      if (!samePrompt(entry)) return
      if (readinessPeriod(Date.now(),zone).slice(0,10) !== date) {setPromptEntry(null);return}
      if (data?.local_date !== date || !morning.pending_questions?.length) {setPromptEntry(null);return}
      if (document.visibilityState === 'hidden' ||
        document.querySelector('[aria-modal="true"], [role="alertdialog"], dialog[open]')) return
      setPromptEntry({...entry,phase:'presented'})
      setPresented(date)
    }
    present()
    const timer = setInterval(present, 1000)
    return () => clearInterval(timer)
  }, [adaptiveEntry, canOpen, adaptiveToday, data?.local_date, zone, morning?.pending_questions])

  useEffect(()=>{
    if(!canOpen && manualRequest.current){
      manualRequest.current.abort();manualRequest.current=null;setManualLoading(false)
    }
  },[canOpen])

  async function openAdaptiveManually(date) {
    if(manualRequest.current || !canOpen)return
    // Replace the request token so neither an old response nor an already granted prompt reopens.
    const entry={date,phase:'dismissed'}
    setPromptEntry(entry)
    setPresented(null)
    setError(null)
    // Sleep can arrive while Home is visible, just before the athlete opens the pencil.
    // Fetch today's effective assessment before deciding which question to show.
    const {user,sync}=useStore.getState()
    const request=new AbortController()
    manualRequest.current=request
    setManualLoading(true)
    const valid=()=>mounted.current && manualRequest.current===request &&
      samePrompt(entry) && useStore.getState().user?.id===user?.id && useStore.getState().sync?.server===sync?.server
    let timeout
    try {
      const fresh=await Promise.race([api(requestPath(localZone),{signal:request.signal}),new Promise((_,reject)=>{
        timeout=setTimeout(()=>{request.abort();reject(new Error('readiness timeout'))},8000)
      })])
      if(!valid()||request.signal.aborted)return
      setData(current=>mergeData(current,fresh))
      if(fresh.morning_v2?.local_date===date && fresh.local_date===date)setManualDate(date)
    } catch {
      if(valid())setError('Readiness is temporarily unavailable.')
    } finally {
      clearTimeout(timeout)
      if(manualRequest.current===request){manualRequest.current=null;if(mounted.current)setManualLoading(false)}
    }
  }

  function dismiss() {
    if (adaptive && morning?.local_date) setPromptEntry({date:morning.local_date,phase:'dismissed'})
    if (prompt.current?.open) prompt.current.close?.()
    feedbackButton.current?.focus()
    setPresented(null)
    setManualDate(null)
    setError(null)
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

  async function saveAdaptive(fields) {
    if (!adaptiveToday || !canOpen) throw new Error('assessment unavailable')
    try {
      const result=await post(requestPath(localZone,'/morning'),'PUT',{
        date:morning.local_date, revision:morning.input_revision, ...fields,
      })
      if(mounted.current) {
        setData(current=>current?.local_date===result.morning_v2.local_date
          ? {...current,morning_v2:latestMorning(current.morning_v2,result.morning_v2)} : current)
        setHistory(null)
      }
      return result
    } catch(e) {
      if(mounted.current && e.status===409)setRefresh(n=>n+1)
      throw e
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

  const unavailable = { status: error && !data ? 'error' : data ? 'missing' : 'loading' }
  const adaptiveReadiness=adaptiveToday?morning.readiness:null
  const adaptiveSleep=adaptiveToday?morning.sleep:null
  const adaptiveDemand=data?.demand_v2?.local_date===period.slice(0,10)?data.demand_v2:null
  const band = {optimal:'high',favorable:'high',moderate:'moderate',low:'low'}
  const adaptiveMetrics={
    readiness:Number.isFinite(adaptiveReadiness?.score)?{value:adaptiveReadiness.score,band:band[adaptiveReadiness.classification]}:unavailable,
    sleep:Number.isFinite(adaptiveSleep?.value)?{value:adaptiveSleep.value}:unavailable,
    demand:Number.isFinite(adaptiveDemand?.value)?adaptiveDemand:unavailable,
  }
  if (adaptive) {
    const edit=adaptiveToday&&<button type="button" ref={feedbackButton} className="vs-edit" aria-haspopup="dialog" disabled={!canOpen||manualLoading} aria-busy={manualLoading}
      aria-label={t(morning.input_revision>0?'Edit morning assessment':'Morning assessment')}
      onClick={()=>openAdaptiveManually(morning.local_date)}>
      <Icon name="pencil"/>
    </button>
    const notice=advanced && !contextualSync && !adaptiveSleep?.source &&
      <SmartSleepNotice day={adaptiveToday?morning.local_date:null} zone={data?.timezone} manual={adaptiveSleep?.source==='manual'}
        blocked={blocked||active||sheetsOpen||open||!!error}/>
    const status=renderStatus?.(adaptiveMetrics,<>{edit}{notice}</>)
    return <>
      {installPriorityMarker}
      {status}
      {!renderStatus&&<section className="card vs-fallback"><h2 className="tt">{t('Readiness')}</h2>{edit}
        <strong>{adaptiveReadiness?.score==null?'–':fmtNum(adaptiveReadiness.score)+' / 100'}</strong></section>}
      {manualLoading&&<p role="status" className="small muted">{t('Checking current readiness…')}</p>}
      {!open&&error&&<p role="status" className="small">{t(error)} <Button type="button" size="sm" onClick={()=>setRefresh(n=>n+1)}>{t('Refresh')}</Button></p>}
      {open&&adaptiveToday&&<MorningCheckin morning={morning} metrics={adaptiveMetrics} manual={manualDate===morning.local_date}
        onSave={saveAdaptive} onClose={dismiss}/>}
    </>
  }

  const metric = today && hasScore
    ? { value: score, band: { optimal: 'high', favorable: 'high', moderate: 'moderate', low: 'low' }[snapshot.classification], unit: '%' }
    : { status: error ? 'error' : !data ? 'loading' : 'missing' };
  const sleepScore = today ? snapshot.components?.sleep : null
  const demand = data?.local_date === period.slice(0, 10) ? data?.demand : null
  const status = renderStatus?.({
    readiness: metric,
    sleep: Number.isFinite(sleepScore) ? { value: sleepScore } : unavailable,
    demand: Number.isFinite(demand?.value) ? demand : unavailable,
  }, !contextualSync && <SmartSleepNotice day={data?.local_date === period.slice(0, 10) ? data.local_date : null}
    zone={data?.timezone} manual={today && snapshot?.sources?.sleep?.source === 'manual'}
    blocked={blocked || active || sheetsOpen || open || !!error} />)
  if (!data && !error) return <>{installPriorityMarker}{status}</>
  const last = data?.previous || (!today && hasScore ? snapshot : null)

  return <>
    {installPriorityMarker}
    {status}
    <div className="readiness-actions">
      {demand?.incomplete && <span className="small muted">{t('Some sessions are missing duration or effort.')}</span>}
      {today && hasScore && <button type="button" ref={feedbackButton} className="btn plain sm"
        aria-haspopup="dialog" disabled={blocked || active || sheetsOpen}
        onClick={() => { setError(null); setManualDate(snapshot.local_date) }}>
        {t(snapshot.feedback ? 'Edit response' : 'Give feedback')}
      </button>}
      {today && snapshot?.feedback && <span className="readiness-announcement" role="status">
        {t(snapshot.feedback === 'same' ? 'Response saved' : 'Adjusted to how you feel')}
      </span>}
    </div>
    {!renderStatus && <section className="card" aria-label={t('Readiness')}>
      <h2 className="tt">{t('Readiness')}</h2>
      {today && hasScore ? <strong aria-live="polite">{fmtNum(score)} / 100</strong>
        : data && <p className="small">{t(period.endsWith('-early')
          ? 'Today’s estimate is available from 06:00.'
          : snapshot?.status === 'stale' ? 'Recent records are insufficient to estimate readiness.' : 'Building your readiness estimate.')}</p>}
      {last && <p className="small dim">{t('Last estimate: {0} / 100 on {1}', fmtNum(last.final_readiness), fmtDate(last.local_date, true))}</p>}
    </section>}
    {!open && error && <p className="small" role="status">{t(error)}{' '}
      <Button type="button" size="sm" onClick={() => setRefresh(n => n + 1)}>{t('Refresh')}</Button></p>}
    {open && <dialog ref={prompt} className="readiness-dialog" aria-modal="true" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <header className="row between">
        <span className="small muted">VANT STATUS</span>
        <button type="button" className="iconbtn" aria-label={t('Close')} onClick={dismiss}><Icon name="xmark" /></button>
      </header>
      <p className="small muted">{t('Your readiness today is {0}.', fmtNum(snapshot.fused_readiness) + '%')}</p>
      <h2 id={titleId} tabIndex={-1}>{t('Does this match how you feel?')}</h2>
      <div className="readiness-replies">
        {Object.entries(replies).map(([key, label]) =>
          <Button type="button" key={key} variant={snapshot.feedback === key ? 'tinted' : 'plain'}
            disabled={busy} aria-pressed={snapshot.feedback === key} onClick={() => respond(key)}>{t(label)}</Button>)}
      </div>
      {error && <p className="small" role="alert">{t(error)}</p>}
      <Button type="button" variant="ghost" size="sm" onClick={dismiss}>{t('Not now')}</Button>
      <details className="readiness-details">
        <summary className="small muted">{t('Readiness details')}</summary>
        <p className="small">{t(sourceOf(snapshot))}
          {snapshot.confidence === 'low' || (snapshot.mode === 'predictive' && snapshot.training_estimated) ? ' · ' + t('Limited data') : ''}</p>
        <p className="small">{t(levels[snapshot.classification])}</p>
        {snapshot.flags.map(flag => flags[flag] && <p className="small" key={flag}>{t(flags[flag])}</p>)}
        {snapshot.feedback && snapshot.feedback_seen_base !== snapshot.fused_readiness && <p className="small">{t('Updated with synced data')}</p>}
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
      </details>
    </dialog>}
  </>
}
