import { useEffect, useRef, useState } from 'react'
import { PreviewSession } from '../../components/StartSheets.jsx'
import { WorkoutCard } from '../../components/TrainerMember.jsx'
import AdherenceRing from './AdherenceRing.jsx'
import { CoverageBar } from '../dashboard/CoachMetricVisuals.jsx'
import { Button } from '../../components/ui.jsx'
import { fmtDate, fmtNum } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { getMemberOccurrence, setOccurrenceDecision, trainerError } from '../../lib/trainer-api.js'

const outcomes = {
  pending: 'Session pending', 'in-progress': 'In progress', completed: 'Session completed',
  partial: 'Partial', missed: 'Session not performed', excused: 'Session excused',
  rescheduled: 'Session rescheduled', unknown: 'Link unverified',
}
const doseMetrics = {
  sets: ['Work sets', ''], reps: ['Recorded repetitions', ''],
  volume: ['Strength volume', 'kg·rep'], duration: ['Work duration', 's'], distance: ['Distance', 'm'],
}
const n = value => value == null ? '–' : fmtNum(value, 2)
const stateText = value => t(outcomes[value] || outcomes.unknown)

function Doses({ values }) {
  const keys = Object.keys(doseMetrics).filter(key => values?.[key])
  if (!keys.length) return <p className="muted small">{t('No comparable prescribed and executed dose.')}</p>
  return <dl className="tr-dose-values">{keys.map(key => {
    const value = values[key]
    const [label, unit] = doseMetrics[key]
    const comparable = Number.isFinite(value.planned) && Number.isFinite(value.executed) && value.planned >= 0 && value.executed >= 0
    const maximum = comparable ? Math.max(value.planned, value.executed) : 0
    return <div key={key}>
      <dt>{t(label)}{unit && ` · ${unit}`}</dt>
      <dd data-dose-chart><span>{t('Prescribed')} <strong>{n(value.planned)}</strong></span>
        {comparable && <CoverageBar numerator={value.planned} denominator={maximum} label={t(label) + ' · ' + t('Prescribed')} tone="duration" />}
        <span>{t('Executed')} <strong>{n(value.executed)}</strong></span>
        {comparable && <CoverageBar numerator={value.executed} denominator={maximum} label={t(label) + ' · ' + t('Executed')} tone="activity" />}</dd>
      <small>{t('{0} comparable exercise rows', n(value.samples))}{value.percent == null ? '' : ` · ${n(value.percent)} %`}</small>
    </div>
  })}</dl>
}

function OccurrenceDetail({ athleteId, row, onClose, onChanged }) {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const requestRef = useRef(null)
  useEffect(() => {
    const request = new AbortController()
    requestRef.current = request
    getMemberOccurrence(athleteId, row.id, request.signal).then(result => {
      if (!request.signal.aborted && result.athleteId === athleteId && result.occurrence.id === row.id) setView(result)
    }).catch(error => { if (!request.signal.aborted) setError(trainerError(error)) })
    return () => request.abort()
  }, [athleteId, row.id, attempt])
  const change = async decision => {
    const signal = requestRef.current?.signal
    setBusy(true)
    setError(null)
    try {
      await setOccurrenceDecision(athleteId, row.id, decision)
      if (!signal?.aborted) { onClose(); onChanged() }
    } catch (error) {
      if (!signal?.aborted) { setView(null); setError(trainerError(error)) }
    } finally {
      if (!signal?.aborted) { setConfirm(null); setBusy(false) }
    }
  }
  const occurrence = view?.occurrence
  return <section className="tr-occurrence-detail" aria-label={row.name}>
    <div className="tr-performance-section-head"><h4>{row.name}</h4>
      <Button size="sm" onClick={onClose}>{t('Close')}</Button></div>
    {error && <div><p role="alert">{error}</p>
      <Button size="sm" onClick={() => { setError(null); setAttempt(value => value + 1) }}>{t('Retry')}</Button></div>}
    {!view && !error && <p role="status">{t('Loading…')}</p>}
    {occurrence && <>
      <p>{[occurrence.program, t('Week {0}', occurrence.week), t('Version {0}', occurrence.version), stateText(occurrence.state)].filter(Boolean).join(' · ')}</p>
      {occurrence.originalDate !== occurrence.date && <p>{t('Moved from {0}', fmtDate(occurrence.originalDate, true))}</p>}
      <p className="muted small">{t('Deadline: {0}', fmtDate(occurrence.deadline, true))} · {occurrence.zone}</p>
      <h4>{t('Preserved prescription')}</h4>
      <PreviewSession st={{ ...view.prescription, workouts: [] }} ids={[view.prescription.routines[0].id]}
        date={occurrence.prescriptionDate} supervised readOnly prescriptionOnly />
      {view.result && <>
        <h4>{t('Training log')}</h4>
        <WorkoutCard w={view.result.record} d={view.result} comments={[]} initialOpen />
        <h4>{t('Prescribed and executed dose')}</h4>
        <Doses values={view.dose} />
        {!!view.exerciseDoses.length && <ul className="tr-performance-values">{view.exerciseDoses.map((line, index) =>
          <li key={`${line.exerciseId}:${index}`}><strong>{line.name || line.exerciseId}</strong>
            <span>{t('Prescribed')} {n(line.load.planned)} kg · {t('Executed')} {n(line.load.executed)} kg</span></li>)}</ul>}
      </>}
      {!view.result && view.editable && occurrence.state !== 'in-progress' && <div className="tr-occurrence-actions">
        {confirm ? <>
          <span>{t('Confirm decision: {0}', confirm === 'clear' ? t('Clear decision') : stateText(confirm))}</span>
          <Button size="sm" variant="tinted" disabled={busy} onClick={() => change(confirm)}>{t('Confirm')}</Button>
          <Button size="sm" disabled={busy} onClick={() => setConfirm(null)}>{t('Cancel')}</Button>
        </> : <>
          {view.decision !== 'excused' && <Button size="sm" onClick={() => setConfirm('excused')}>{t('Excuse session')}</Button>}
          {occurrence.closed && view.decision !== 'missed' && <Button size="sm" onClick={() => setConfirm('missed')}>{t('Mark not performed')}</Button>}
          {view.decision && <Button size="sm" onClick={() => setConfirm('clear')}>{t('Clear decision')}</Button>}
        </>}
      </div>}
    </>}
  </section>
}

export default function TrainerAdherence({ athleteId, model, onChanged }) {
  const [active, setActive] = useState(null)
  if (!model) return null
  const { coverage, summary, rows } = model
  const messages = {
    'not-shared': 'Adherence requires a shared plan from this coach.',
    untracked: 'This period has no tracked prescriptions yet.',
    partial: 'Incomplete coverage. Adherence may remain unavailable until every eligible occurrence is verified.',
    empty: 'No tracked sessions in this period.',
  }
  const activeRow = rows?.find(row => row.id === active)
  return <section className="tr-performance-section tr-adherence">
    <div className="tr-performance-section-head"><h3>{t('Adherence and dose')}</h3>
      <p>{t('Planned training and recorded activity')}</p></div>
    {messages[coverage.status] && <p className="tr-performance-coverage">{t(messages[coverage.status])}</p>}
    {summary && <>
      <dl className="tr-performance-metrics tr-adherence-totals">
        <div className="coach-performance-adherence-stat"><dt>{t('Verifiable adherence')}</dt>
          {Number.isFinite(summary.adherence.percent) && summary.adherence.eligible > 0
            ? <dd><AdherenceRing ratio={summary.adherence} /></dd>
            : <><dd>–</dd><small>{t('{0} completed of {1} eligible', n(summary.adherence.completed), n(summary.adherence.eligible))}</small></>}</div>
        <div><dt>{t('Planned sessions')}</dt><dd>{n(summary.planned)}</dd><small>{t('{0} linked workouts', n(coverage.linkedWorkouts))}</small></div>
        <div><dt>{t('Additional workouts')}</dt><dd>{n(summary.additional)}</dd><small>{t('{0} workouts without a verified link', n(coverage.unlinkedWorkouts))}</small></div>
      </dl>
      {rows.length > 0 && <ul className="tr-adherence-states" aria-label={t('Occurrence states')}>
        {Object.keys(outcomes).filter(key => summary[key] > 0).map(key => <li key={key} data-state={key}>
          <strong>{n(summary[key])}</strong> {stateText(key)}</li>)}
      </ul>}
      {coverage.trackedFrom && <p className="muted small">{t('Tracking since {0}', fmtDate(coverage.trackedFrom, true))}</p>}
      {rows.length > 0 && <>
        <h4>{t('Prescribed and executed dose')}</h4>
        <p className="small muted">{t('Only comparable prescribed sessions with a linked execution are included.')}</p>
        <Doses values={model.dose} />
        <details className="tr-performance-disclosure">
          <summary>{t('Tracked sessions')} · {rows.length}</summary>
          <ul className="tr-performance-values tr-occurrence-list">{rows.map(row => <li key={row.id}>
            <button type="button" className="trainer-action" onClick={() => setActive(current => current === row.id ? null : row.id)}
              aria-expanded={active === row.id}>{row.name}</button>
            <span>{[fmtDate(row.date, true), row.program, stateText(row.state)].filter(Boolean).join(' · ')}</span>
          </li>)}</ul>
          {activeRow && <OccurrenceDetail key={activeRow.id} athleteId={athleteId} row={activeRow} onClose={() => setActive(null)} onChanged={onChanged} />}
        </details>
      </>}
    </>}
  </section>
}
