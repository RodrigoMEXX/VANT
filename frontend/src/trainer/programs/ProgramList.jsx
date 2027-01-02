import { t, tn } from '../../lib/i18n.js'
import TrainerPageHeader from '../TrainerPageHeader.jsx'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { cleanupTrainerPrograms, trainerError } from '../../lib/trainer-api.js'
import { sameTrainerProgramConflictRevision, sameTrainerProgramContent } from '../../lib/trainer-program-lineage.js'
import { useStore } from '../../store/useStore.js'
import { createBlankTrainerWeek, createTrainerProgram } from './model.js'
import { createTrainerDraft, saveTrainerProgram } from './store.js'

function isRecoverableCopy(program, programs, assigned) {
  if (program._conflictOf && !assigned.has(program.id) && program.id.includes('-conflict-')) return true
  const sourceId = /^(.*)-conflict-[a-z0-9]+(?:-[a-z0-9]+-[a-z0-9]+)?$/.exec(program.id)?.[1]
  const source = sourceId && programs[sourceId]
  if (!source || assigned.has(program.id) || program.status !== 'draft' || program.version !== 0 ||
      program.published || program.createdAt !== source.createdAt || !program.name?.endsWith(' (conflict)')) return false
  if (sameTrainerProgramConflictRevision(program, source, sourceId)) return true

  const [week] = program.weeks || []
  if (program.name !== 'Nuevo programa (conflict)' || program.weeks?.length !== 1 || !week?.id) return false
  const [session] = week.sessions || []
  if (!Array.isArray(week.sessions) || week.sessions.length > 1 || (week.sessions.length === 1 && !session?.id)) return false
  const blank = createTrainerProgram({
    id: program.id, name: program.name, now: program.createdAt,
    weeks: [session ? createBlankTrainerWeek({ weekId: week.id, sessionId: session.id }) : { id: week.id, sessions: [] }],
  })
  return sameTrainerProgramContent(program, blank)
}

export default function ProgramList() {
  const navigate = useNavigate()
  const programMap = useStore(state => state.S.trainerPrograms)
  const assignmentMap = useStore(state => state.S.trainerProgramAssignments)
  const user = useStore(state => state.user)
  const [cleaning, setCleaning] = useState(false)
  const [notice, setNotice] = useState('')
  const { programs, recovery, archived } = useMemo(() => {
    const assigned = new Set(Object.values(assignmentMap || {}).map(ref => ref?.programId))
    const programs = [], recovery = [], archived = []
    const sorted = Object.values(programMap || {}).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    for (const program of sorted) {
      if (program.status === 'archived') archived.push(program)
      else if (isRecoverableCopy(program, programMap, assigned)) recovery.push(program)
      else programs.push(program)
    }
    return { programs, recovery, archived }
  }, [programMap, assignmentMap])
  const create = () => {
    const program = createTrainerDraft()
    if (program) navigate(`/trainer/programs/${program.id}`)
  }
  const published = programs.filter(program => program.published && !program.id.includes('-conflict-'))
  const keeper = published.length === 1 ? published[0] : null
  const emptyIds = programs.filter(program => program.name === 'Nuevo programa' &&
    program.status === 'draft' && program.version === 0 && program.weeks?.length === 1 &&
    program.weeks[0].sessions?.length <= 1 && program.weeks[0].sessions.every(session => !session.exercises?.length)).map(program => program.id)
  const hasCopies = recovery.length > 0 || programs.some(program => program.id.includes('-conflict-'))
  const clean = async () => {
    if (!keeper || cleaning) return
    setCleaning(true)
    try {
      const store = useStore.getState()
      if (store.sync?.pending) await store.pushState()
      await cleanupTrainerPrograms({ keepId: keeper.id, emptyIds })
      await useStore.getState().pullState()
      setNotice(t("Cleanup applied. Independent programmes and assignments were preserved."))
    } catch (error) { setNotice(trainerError(error)) }
    finally { setCleaning(false) }
  }
  const remove = program => {
    const name = program.name || t("Unnamed programme")
    if (!window.confirm(t("Remove “{0}” from the list? Existing assignments are kept. You can recover it in Removed programmes.", name))) return
    saveTrainerProgram({ ...program, status: 'archived', updatedAt: Math.max(Date.now(), (program.updatedAt || 0) + 1) })
    setNotice(t("Programme removed from the list."))
  }
  const restore = program => {
    saveTrainerProgram({ ...program, status: program.published ? 'published' : 'draft',
      updatedAt: Math.max(Date.now(), (program.updatedAt || 0) + 1) })
    setNotice(t("Programme recovered."))
  }
  const card = program => <div className="trainer-home-card tr-program-card" key={program.id}>
    <button type="button" className="tr-program-open" onClick={() => navigate(`/trainer/programs/${program.id}`)}>
      <strong>{program.name || t("Unnamed programme")}</strong><span>{tn('{0} week', '{0} weeks', program.weeks.length)} · {t('Version')} {program.version}</span>
    </button>
    <button type="button" className="tr-program-remove" aria-label={t("Delete {0}", program.name || t('Unnamed programme'))}
      onClick={() => remove(program)}>{t("Delete")}</button>
  </div>
  return (
    <main className="trainer-home tr-program-list">
      <TrainerPageHeader className="tr-program-heading" title={t('Programs')}
        actions={<button type="button" className="primary" onClick={create}>{t("New programme")}</button>} />
      {user && keeper && (hasCopies || emptyIds.length > 0) && <p><button type="button" disabled={cleaning} onClick={clean}>
        {cleaning ? t("Archiving…") : t("Archive duplicates and empty drafts")}</button></p>}
      {notice && <p role="status">{notice}</p>}
      <div className="trainer-home-grid">
        {programs.map(card)}
      </div>
      {recovery.length > 0 && <details className="tr-conflict-recovery">
        <summary>{t("Recoverable conflict copies ({0})", recovery.length)}</summary>
        <p className="muted">{t("Copies generated during sync. Review them before archiving.")}</p>
        <div className="trainer-home-grid">{recovery.map(card)}</div>
      </details>}
      {archived.length > 0 && <details className="tr-conflict-recovery">
        <summary>{t("Removed programmes ({0})", archived.length)}</summary>
        <ul>{archived.map(program => <li key={program.id}>{program.name || t("Unnamed programme")}{' '}
          <button type="button" onClick={() => restore(program)}>{t("Recover programme")}</button></li>)}</ul>
      </details>}
      {!programs.length && <p className="muted">{t("You have not created any programmes yet.")}</p>}
    </main>
  )
}
