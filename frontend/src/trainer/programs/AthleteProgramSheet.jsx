import { useState } from 'react'
import { assignOutcome } from '../../lib/trainer-api.js'
import { useStore } from '../../store/useStore.js'
import AssignProgramSheet from './AssignProgramSheet.jsx'
import AssignedPlanEditor from './AssignedPlanEditor.jsx'
import { createTrainerDraft } from './store.js'

export default function AthleteProgramSheet({ athlete, close, openDraft, openConstructor, done }) {
  const programs = useStore(state => state.S.trainerPrograms)
  const [selected, select] = useState(null)
  const [viewPlan, setViewPlan] = useState(false)
  const eligible = assignOutcome(athlete.levels) !== 'skipped'
  const published = Object.values(programs || {}).filter(program => program.published &&
    program.status !== 'archived' && !program.id.includes('-conflict-'))

  if (selected) return <AssignProgramSheet program={{ ...selected.published, id: selected.id }}
    members={[athlete]} close={close} done={done} />
  if (viewPlan) return <AssignedPlanEditor athlete={athlete} back={() => setViewPlan(false)} done={done}
    openConstructor={openConstructor && ((...args) => { close(); openConstructor(...args) })} />

  const draft = () => {
    const program = createTrainerDraft()
    if (program) { close(); openDraft(program.id) }
  }
  return <section className="tr-assign-program">
    <h2>Programa para {athlete.member.name}</h2>
    {athlete.levels?.plans && athlete.levels.plans !== 'off' && <div className="tr-dialog-actions">
      <button type="button" onClick={() => setViewPlan(true)}>Vista del atleta</button>
    </div>}
    {!eligible ? <p className="muted">El atleta todavía no permite asignar o sugerir programas.</p>
      : published.length ? <div className="tr-dialog-actions">{published.map(program =>
        <button key={program.id} type="button" onClick={() => select(program)}>Agregar {program.published.name}</button>)}</div>
        : <p className="muted">Todavía no hay programas publicados para agregar.</p>}
    <div className="tr-dialog-actions">
      <button type="button" onClick={close}>Cancelar</button>
      <button type="button" className="primary" onClick={draft}>Crear programa</button>
    </div>
  </section>
}
