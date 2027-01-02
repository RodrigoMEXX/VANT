import { t, useLang } from '../../lib/i18n.js'
import { useState } from 'react'
import { todayISO } from '../../lib/format.js'
import { assignOutcome, assignProgram, trainerError } from '../../lib/trainer-api.js'
import { syncPublishedProgram } from './store.js'
import { assignmentSkippedReason } from './assignment-copy.js'

const preflightText = outcome => ({
  applied: t("Will be applied directly"),
  suggested: t("Will be sent as a suggestion"),
  skipped: t("No permission for plans"),
}[outcome])
const resultText = result => ({
  applied: t("Applied directly"),
  suggested: t("Suggestion sent"),
  skipped: t("Not assigned") + (result.reason ? ' · ' + assignmentSkippedReason(result.reason) : ''),
}[result.outcome])

export default function AssignProgramSheet({ program, members = [], close = () => {}, done }) {
  useLang()
  const [selected, setSelected] = useState(() => new Set())
  const [memberSearch, setMemberSearch] = useState('')
  const [chooseStart, setChooseStart] = useState(false)
  const [startDate, setStartDate] = useState(todayISO())
  const [initialWeek, setInitialWeek] = useState(1)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  const toggle = id => setSelected(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const submit = async (chosenDate = startDate, startMode) => {
    setBusy(true); setError('')
    try {
      await syncPublishedProgram()
      const response = await assignProgram({
        memberIds: members.map(member => member.member.id).filter(id => selected.has(id)),
        programId: program.id,
        version: program.version,
        startDate: chosenDate,
        initialWeek,
        ...(startMode ? { startMode } : {}),
        ...(message.trim() ? { message: message.trim() } : {}),
      })
      setResult(response)
      done?.(response)
    } catch (cause) {
      setError(trainerError(cause))
    } finally { setBusy(false) }
  }

  const startDay = new Date(`${startDate}T12:00:00Z`)
  const offset = (startDay.getUTCDay() + 6) % 7
  const monday = new Date(startDay)
  monday.setUTCDate(monday.getUTCDate() - offset)
  const alignedDate = Number.isFinite(+monday) ? monday.toISOString().slice(0, 10) : ''
  const beginAssignment = () => offset ? setChooseStart(true) : submit(startDate, 'calendar')
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const visibleMembers = members.filter(item => normalize(item.member.name || '').includes(normalize(memberSearch.trim())))

  if (result) return (
    <section className="tr-assign-program" aria-live="polite">
      <h2>{result.applied || result.suggested ? t("Programme assigned") : t("Could not assign programme")}</h2>
      <p>{t("Applied: {0} · Suggestions: {1} · Skipped: {2}", result.applied, result.suggested, result.skipped)}</p>
      <div className="tr-assignment-results">
        {(result.results || []).map(item => <div key={item.memberId} data-result={item.outcome}><strong>{item.name || item.memberId}</strong><span>{resultText(item)}</span></div>)}
      </div>
      <div className="tr-dialog-actions"><button type="button" className="primary" onClick={close}>{t("Done")}</button></div>
    </section>
  )

  return (
    <section className="tr-assign-program">
      <h2>{t("Assign “{0}”", program.name)}</h2>
      <p className="muted">{t("Each athlete keeps their chosen permission level.")}</p>
      <div className="tr-assignment-fields">
        <label>{t("Start date")}<input name="startDate" type="date" value={startDate} onInput={event => setStartDate(event.currentTarget.value)} /></label>
        <label>{t("Initial week")}<select name="initialWeek" value={initialWeek} onChange={event => setInitialWeek(Number(event.currentTarget.value))}>
          {program.weeks.map((week, index) => <option key={week.id} value={index + 1}>{t("Week {0}", index + 1)}</option>)}
        </select></label>
        <label className="wide">{t("Optional message")}<textarea name="message" rows="2" maxLength="300" value={message} onInput={event => setMessage(event.currentTarget.value)} /></label>
      </div>
      <label className="tr-assignment-search">{t("Search athlete by name")}<input name="memberSearch" type="search" value={memberSearch} onInput={event => setMemberSearch(event.currentTarget.value)} /></label>
      <div className="tr-assignment-members">
        {!visibleMembers.length && <p className="muted" role="status">{t("No matching athletes")}</p>}
        {visibleMembers.map(item => {
          const outcome = assignOutcome(item.levels)
          const disabled = outcome === 'skipped'
          return <label key={item.member.id} data-member-id={item.member.id} className={disabled ? 'disabled' : ''}>
            <input type="checkbox" checked={!disabled && selected.has(item.member.id)} disabled={disabled || busy} onChange={() => toggle(item.member.id)} />
            <span><strong>{item.member.name}</strong><small>{preflightText(outcome)}</small></span>
          </label>
        })}
      </div>
      {chooseStart && <div role="dialog" aria-label={t("Choose programme start")} className="tr-circuit-detail">
        <p>{t("Align the programme Monday with this week’s Monday ({0})?", alignedDate)}</p>
        <button type="button" data-start-choice="align" disabled={busy} onClick={() => { setChooseStart(false); void submit(alignedDate, 'calendar') }}>{t("Yes, start on Monday {0}", alignedDate)}</button>
        <button type="button" data-start-choice="exact" disabled={busy} onClick={() => { setChooseStart(false); void submit(startDate, 'exact') }}>{t("No, start the first session on {0}", startDate)}</button>
        <button type="button" disabled={busy} onClick={() => setChooseStart(false)}>{t("Back")}</button>
      </div>}
      {error && <p className="tr-assignment-error" role="alert">{error}</p>}
      <div className="tr-dialog-actions">
        <button type="button" onClick={close} disabled={busy}>{t("Cancel")}</button>
        <button type="button" className="primary" data-action="assign-program" disabled={busy || chooseStart || !selected.size || !startDate} onClick={beginAssignment}>
          {busy ? t("Assigning…") : t("Assign to {0}", selected.size)}
        </button>
      </div>
    </section>
  )
}
