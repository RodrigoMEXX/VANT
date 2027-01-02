import { t, useLang } from '../../lib/i18n.js'
import { useMemo, useState } from 'react'
import { assignOutcome, trainerError, updateAssignedProgram } from '../../lib/trainer-api.js'
import { publishTrainerProgram } from './model.js'
import { saveTrainerProgram, syncPublishedProgram } from './store.js'
import { todayISO } from '../../lib/format.js'
import { assignmentWeek } from '../dashboard/selectors.js'
import { assignmentSkippedReason } from './assignment-copy.js'

const resultText = outcome => ({ applied: t("Updated directly"), suggested: t("Update suggested"), skipped: t("Not updated") }[outcome])

export default function PublishUpdateSheet({ program, members = [], assignments = [], currentWeek, close = () => {}, done }) {
  useLang()
  const oldWeeks = program.published?.weeks || []
  const changedWeeks = useMemo(() => program.weeks.map((week, index) => JSON.stringify(week) !== JSON.stringify(oldWeeks[index]) ? index + 1 : null).filter(Boolean), [program, oldWeeks])
  const dirty = !program.published || program.name !== program.published.name || JSON.stringify(program.weeks) !== JSON.stringify(oldWeeks)
  const affected = assignments.filter(item => item.programId === program.id && item.status !== 'ended' &&
    (dirty ? Number(item.version) <= program.version : Number(item.version) < program.version))
  const currentAssignment = new Map()
  for (const item of [...affected].sort((a, b) => (a.assignedAt || 0) - (b.assignedAt || 0))) currentAssignment.set(item.memberId, item)
  const affectedIds = new Set(currentAssignment.keys())
  const affectedMembers = members.filter(item => affectedIds.has(item.member.id))
  const today = todayISO()
  const nowWeek = currentWeek ?? Math.max(0, ...affected.map(item => assignmentWeek(item, today)))
  const defaultWeek = Math.max(1, Math.min(program.weeks.length, nowWeek + 1))
  const [effectiveWeek, setEffectiveWeek] = useState(defaultWeek)
  const [selected, setSelected] = useState(() => new Set(affectedMembers.filter(item => assignOutcome(item.levels) !== 'skipped').map(item => item.member.id)))
  const [published, setPublished] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const pastChanged = changedWeeks.some(week => week < effectiveWeek)
  const deliverable = affectedMembers.filter(item => selected.has(item.member.id) && assignmentWeek(currentAssignment.get(item.member.id), today) < effectiveWeek)

  const publish = () => {
    const next = dirty ? publishTrainerProgram(program) : program
    if (dirty) saveTrainerProgram(next)
    setPublished(next)
  }
  const update = async () => {
    setBusy(true); setError('')
    try {
      await syncPublishedProgram()
      const versions = new Map()
      for (const item of deliverable) {
        const id = item.member.id
        const version = Number(currentAssignment.get(id).version)
        if (!versions.has(version)) versions.set(version, [])
        versions.get(version).push(id)
      }
      const results = []
      for (const [fromVersion, memberIds] of versions) {
        const response = await updateAssignedProgram({
          programId: program.id, fromVersion, toVersion: published.version, effectiveWeek, memberIds,
        }).catch(error => ({ results: memberIds.map(memberId => ({ memberId, outcome: 'skipped', reason: trainerError(error) })) }))
        results.push(...response.results)
      }
      setResult({ results }); done?.({ results })
    } catch (cause) { setError(trainerError(cause)) }
    finally { setBusy(false) }
  }
  const toggle = id => setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })

  if (result) return <section className="tr-publish-update" aria-live="polite">
    <h2>{t("Update sent")}</h2>
    <div className="tr-assignment-results">{result.results.map(item => <div key={item.memberId}><strong>{item.name || members.find(member => member.member.id === item.memberId)?.member.name || item.memberId}</strong><span>{resultText(item.outcome)}{item.reason ? ` · ${assignmentSkippedReason(item.reason)}` : ''}</span></div>)}</div>
    <div className="tr-dialog-actions"><button type="button" className="primary" onClick={close}>{t("Done")}</button></div>
  </section>

  return <section className="tr-publish-update">
    <h2>{published ? t("Version {0} published", published.version) : t("Publish changes")}</h2>
    <p>{changedWeeks.length === 1 ? t("{0} week with changes", changedWeeks.length) : t("{0} weeks with changes", changedWeeks.length)} · {affected.length === 1 ? t("{0} assigned athlete", affected.length) : t("{0} assigned athletes", affected.length)}</p>
    {!published && !dirty && !deliverable.length && <p role="status">{t("This version is already published. To send it to an athlete, close this window and use Assign.")}</p>}
    {!published && <>
      <label className="tr-effective-week">{t("Apply update from")}
        <select name="effectiveWeek" value={effectiveWeek} onChange={event => setEffectiveWeek(Number(event.currentTarget.value))}>
          {program.weeks.map((week, index) => <option key={week.id} value={index + 1}>{t("Week {0}", index + 1)}</option>)}
        </select>
      </label>
      {pastChanged && <p className="tr-update-warning">{t("You also changed earlier weeks. These changes are published in the version but will not be sent to athlete history.")}</p>}
      <div className="tr-assignment-members">
        {affectedMembers.map(item => {
          const outcome = assignOutcome(item.levels)
          const alreadyStarted = assignmentWeek(currentAssignment.get(item.member.id), today) >= effectiveWeek
          return <label key={item.member.id} data-member-id={item.member.id}>
            <input type="checkbox" checked={!alreadyStarted && selected.has(item.member.id)} disabled={alreadyStarted || outcome === 'skipped'} onChange={() => toggle(item.member.id)} />
            <span><strong>{item.member.name}</strong><small>{alreadyStarted ? t("Already started this week") : outcome === 'applied' ? t("Direct application") : outcome === 'suggested' ? t("Requires acceptance") : t("No current permission")}</small></span>
          </label>
        })}
      </div>
      <div className="tr-dialog-actions"><button type="button" onClick={close}>{t("Cancel")}</button><button type="button" className="primary" data-action="publish-version" disabled={!dirty && !deliverable.length} onClick={publish}>{dirty ? t("Publish version {0}", program.version + 1) : t("Prepare update")}</button></div>
    </>}
    {published && <>
      <p>{t("Publishing did not change any athlete’s plan. Updating athletes is a separate action.")}</p>
      {error && <p role="alert" className="tr-assignment-error">{error}</p>}
      <div className="tr-dialog-actions"><button type="button" onClick={close} disabled={busy}>{t("Not now")}</button><button type="button" className="primary" data-action="update-athletes" disabled={busy || !deliverable.length} onClick={update}>{busy ? t("Updating…") : t("Update {0} athletes", deliverable.length)}</button></div>
    </>}
  </section>
}
