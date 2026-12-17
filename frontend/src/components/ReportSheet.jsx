// "Performance report (PDF)": pick a stretch of days, get everything it adds up to on paper
// (lib/report-print.js). Opened from Stats, History and Settings > Data.
import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { advancedOf } from '../lib/supervised.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { reportRange, inRange } from '../lib/report.js'
import { reportSessions } from '../lib/report-sessions.js'
import { dayOffset, useHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { api } from '../lib/api.js'
import { printReport } from '../lib/report-print.js'
import { useNutritionLink } from './SisterApps.jsx'
import { daysIn } from '../lib/sister-nutrition.js'
import { Button, Segmented, Row } from './ui.jsx'
import DateField from './DateField.jsx'

export function ReportSheet({ close }) {
  const S = useStore(s => s.S)
  const today = todayISO()
  const [range, setRange] = useState('4w')
  const [from, setFrom] = useState(() => reportRange('4w', { today }).from)
  const [to, setTo] = useState(today)
  const r = reportRange(range, { from, to, today })
  const healthOwner = useStore(s => s.config?.healthsync ? s.user?.id : null)
  const healthEnabled = !!healthOwner
  const [includeRecovery, setIncludeRecovery] = useState(false)
  const [recoveryResult, setRecoveryResult] = useState(null)
  const recoveryKey = includeRecovery && healthOwner ? JSON.stringify([healthOwner, r.from, r.to]) : null
  useEffect(() => {
    if (!recoveryKey) return
    const controller = new AbortController()
    const query = new URLSearchParams({ from: r.from, through: r.to })
    api('/api/healthsync/recovery?' + query, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setRecoveryResult({ key: recoveryKey, data }) })
      .catch(() => { if (!controller.signal.aborted) setRecoveryResult({ key: recoveryKey, data: { error: true } }) })
    return () => controller.abort()
  }, [recoveryKey, r.from, r.to])
  const recovery = recoveryKey && recoveryResult?.key === recoveryKey ? recoveryResult.data : null
  const recoveryLoading = !!recoveryKey && !recovery
  // A linked workout can be dated a day apart on the phone and in VANT.
  const health = useHealthWorkouts({ from: dayOffset(r.from, -2), through: dayOffset(r.to, 2) })
  const healthStatus = !healthEnabled ? 'off' : !health ? 'loading' : health.error ? 'error' : 'ready'
  const healthRows = health?.workouts || []
  const count = reportSessions(S, inRange(S, r), healthRows, r).sessions.length
  // openNutrition, when this device is linked and the report is allowed to show it: the days are
  // fetched while the sheet is open (printing has to start from the tap, it cannot wait on the network).
  const food = useNutritionLink({ from: r.from, to: r.to })
  const withFood = !!food && food.show.report !== false
  const advanced = useStore(advancedOf)
  const make = () => {
    if (!advancedOf(useStore.getState())) return
    const owner = useStore.getState().user?.name || ''
    close()
    printReport(S, { range, from: r.from, to: r.to, owner, healthRows, healthStatus, recovery, nutrition: withFood ? daysIn(food, r.from, r.to) : null })
  }
  if (!advanced) return <p role="status">{t('Premium access required')}</p>
  return <>
    <h3>{t('Performance report')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {t('Your training on paper: totals, charts, new bests and every set. Frame it, print it or send it to your coach.')}
    </div>
    <Segmented value={range} onChange={setRange} options={[
      { value: '7d', label: t('7 days') },
      { value: '4w', label: t('4 weeks') },
      { value: '3m', label: t('3 months') },
      { value: 'custom', label: t('Custom') },
    ]} />
    {range === 'custom' && <div style={{ marginTop: 10 }}>
      <Row icon="calendar" title={t('From')}>
        <DateField compact value={from} max={to || today} onChange={setFrom} label={t('From')} /></Row>
      <Row icon="calendar" title={t('To')}>
        <DateField compact value={to} min={from} max={today} onChange={setTo} label={t('To')} /></Row>
    </div>}
    <div className="small dim" style={{ margin: '10px 2px 14px' }} data-report-summary>
      {(r.from === r.to ? fmtDate(r.from, true, true) : fmtDate(r.from, false, true) + ' – ' + fmtDate(r.to, false, true)) + ' · ' + tn('{0} workout', '{0} workouts', count)}
      {withFood && <><br />{t('With your nutrition from openNutrition.')}</>}
    </div>
    {healthStatus === 'loading' && <p className="small muted" role="status">{t('Loading Apple Health workouts…')}</p>}
    {healthStatus === 'error' && <p className="small muted" role="status">{t('Apple Health workouts could not be refreshed. The report may be incomplete.')}</p>}
    {healthEnabled && <label className="row small" style={{ gap: 8, marginBottom: 12 }}>
      <input type="checkbox" checked={includeRecovery} onChange={event => {
        setRecoveryResult(null)
        setIncludeRecovery(event.target.checked)
      }} />
      {t('Include sleep and recovery in the PDF')}
    </label>}
    {recoveryLoading && <p className="small muted" role="status">{t('Loading sleep and recovery…')}</p>}
    {recovery?.error && <p className="small muted" role="status">{t('Sleep and recovery data could not be loaded.')}</p>}
    <Button variant="primary" icon="note" disabled={healthStatus === 'loading' || recoveryLoading} onClick={make}>{t('Create PDF')}</Button>
  </>
}

export const reportSheet = () => {
  if (!advancedOf(useStore.getState())) return
  useUI.getState().openSheet(close => <ReportSheet close={close} />)
}
