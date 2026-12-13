import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../components/ui.jsx'
import { todayISO } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { getGym, getMemberPerformance, trainerError } from '../../lib/trainer-api.js'
import { printDocument, printOptions } from '../../lib/print-doc.js'
import { periodOptions, presetRange, validRange } from './performance-range.js'
import { coachReportHTML, defaultSections, reportFilename, reportSections, reportTypes } from './report-document.js'

export default function TrainerReport({ athlete, athletes = [], gymId, period: initialPeriod, range: initialRange, onClose }) {
  const panel = useRef(null)
  const request = useRef(null)
  const titleId = useId()
  const [gymAthletes, setGymAthletes] = useState([])
  const [athleteId, setAthleteId] = useState(athlete.id)
  const [period, setPeriod] = useState(initialPeriod)
  const [range, setRange] = useState(initialRange || presetRange(todayISO(), '28'))
  const [type, setType] = useState('executive')
  const [sections, setSections] = useState(defaultSections.executive)
  const [notes, setNotes] = useState('')
  const [compare, setCompare] = useState(true)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [permissionLost, setPermissionLost] = useState(false)
  const roster = new Map([athlete, ...athletes, ...gymAthletes].map(person => [person.id, person.name]))
  const today = todayISO()
  const currentRange = range

  useEffect(() => {
    const dialog = panel.current
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => request.current?.abort()
  }, [])
  useEffect(() => {
    if (!gymId) return
    const controller = new AbortController()
    getGym(gymId, controller.signal).then(data => {
      if (!controller.signal.aborted) setGymAthletes(data.members.filter(row => row.sharesWithLead &&
        row.levels?.workouts && row.levels.workouts !== 'off' && row.levels?.metrics && row.levels.metrics !== 'off')
        .map(row => row.member))
    }).catch(() => {})
    return () => controller.abort()
  }, [gymId])
  useEffect(() => {
    const invalidate = () => {
      if (document.visibilityState === 'hidden') return
      request.current?.abort()
      setBusy(false)
      setPreview(null)
    }
    window.addEventListener('focus', invalidate)
    document.addEventListener('visibilitychange', invalidate)
    return () => {
      window.removeEventListener('focus', invalidate)
      document.removeEventListener('visibilitychange', invalidate)
    }
  }, [])

  function change(action) {
    request.current?.abort()
    setPreview(null)
    setBusy(false)
    setError('')
    setPermissionLost(false)
    action()
  }

  async function generate(exporting) {
    if (!validRange(currentRange, today)) {
      setError(t('Choose up to 366 days, ending today or earlier.'))
      return
    }
    if (!sections.length || (sections.length === 1 && sections[0] === 'notes' && !notes.trim())) {
      setError(t('Select at least one section with content.'))
      return
    }
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setPreview(null)
    setError('')
    setPermissionLost(false)
    try {
      // Export always re-reads the server grants and renders from that fresh snapshot.
      const model = await getMemberPerformance(athleteId, {
        ...currentRange, today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }, controller.signal)
      if (controller.signal.aborted) return
      if (model.athleteId !== athleteId || model.range?.from !== currentRange.from || model.range?.to !== currentRange.to) {
        throw new Error(t('The report no longer matches the selected athlete and period.'))
      }
      const options = { athlete: roster.get(athleteId), type, sections, compare, notes }
      const html = coachReportHTML(model, options)
      setPreview(html)
      if (exporting) {
        await printDocument(html, reportFilename({ ...options, range: model.range }),
          { ...printOptions(), paper: 'a4', footer: { left: 'VANT', page: t('Page {0} of {1}') } })
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      setPreview(null)
      setPermissionLost([401, 403, 404].includes(failure.status))
      setError(trainerError(failure))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <dialog ref={panel} className="tr-report" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="tr-report-head">
      <h2 id={titleId}>{t('Generate report')}</h2>
      <Button size="sm" onClick={onClose}>{t('Close')}</Button>
    </header>
    <div className="tr-report-layout">
      <form className="tr-report-options" onSubmit={event => { event.preventDefault(); generate(false) }}>
        <label>{t('Athlete')}<select value={athleteId} onChange={event => change(() => {
          setAthleteId(event.target.value)
          setNotes('')
        })}>
          {[...roster].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>{t('Period')}<select value={period} onChange={event => change(() => {
          if (event.target.value !== 'custom') setRange(presetRange(today, event.target.value))
          setPeriod(event.target.value)
        })}>
          {periodOptions.map(item => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
        </select></label>
        {period === 'custom' && <div className="tr-report-dates">
          <label>{t('From date')}<input type="date" value={range.from} max={today} required
            onChange={event => change(() => setRange({ ...range, from: event.target.value }))} /></label>
          <label>{t('To date')}<input type="date" value={range.to} max={today} required
            onChange={event => change(() => setRange({ ...range, to: event.target.value }))} /></label>
        </div>}
        <label>{t('Report type')}<select value={type} onChange={event => change(() => {
          setType(event.target.value)
          setSections(defaultSections[event.target.value])
        })}>
          {Object.entries(reportTypes).map(([id, title]) => <option key={id} value={id}>{t(title)}</option>)}
        </select></label>
        <fieldset><legend>{t('Included sections')}</legend>
          {Object.entries(reportSections).map(([key, title]) => <label key={key} className="tr-report-check">
            <input type="checkbox" checked={sections.includes(key)} onChange={event => change(() =>
              setSections(event.target.checked ? [...sections, key] : sections.filter(id => id !== key)))} />{t(title)}
          </label>)}
        </fieldset>
        <label className="tr-report-check"><input type="checkbox" checked={compare}
          onChange={event => change(() => setCompare(event.target.checked))} />{t('Compare with the previous period')}</label>
        {sections.includes('notes') && <label>{t('Coach observations')}<textarea rows="3" maxLength="2000" value={notes}
          onChange={event => change(() => setNotes(event.target.value))} /></label>}
        <div className="tr-report-controls">
          <Button type="submit" variant="tinted" disabled={busy}>{t('Preview report')}</Button>
          <Button type="button" onClick={() => generate(true)} disabled={busy || permissionLost}>{t('Print / Save as PDF')}</Button>
        </div>
        <p className="muted small">{t('Save as PDF in the print dialog to keep a local copy.')}</p>
        {busy && <p role="status">{t('Preparing report…')}</p>}
        {error && <p role="alert">{permissionLost ? t('Performance data is no longer shared.') : error}</p>}
      </form>
      <section className="tr-report-preview" aria-label={t('Report preview')}>
        {preview ? <iframe title={t('Report preview')} sandbox="" srcDoc={preview} />
          : <p className="muted">{t('Generate a preview to review the report before exporting.')}</p>}
      </section>
    </div>
  </dialog>
}
