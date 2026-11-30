import { useState } from 'react'
import { EXIDX, isCustomEx } from '../../lib/exercises.js'
import { exerciseNameFor } from '../../lib/i18n.js'
import { exercisePicker } from '../../sheets.jsx'
import { Button } from '../../components/ui.jsx'

const MAX_ALTERNATIVES = 8

export default function ApprovedAlternatives({ row, close, onSave }) {
  const [ids, setIds] = useState(() => Array.from(new Set(row.approvedAlternatives || []))
    .filter(id => id !== row.exerciseId).slice(0, MAX_ALTERNATIVES))
  const add = () => {
    const picker = exercisePicker(exercise => {
      if (!exercise?.id || isCustomEx(exercise) || !EXIDX[exercise.id] || exercise.id === row.exerciseId) return
      setIds(current => current.includes(exercise.id) || current.length >= MAX_ALTERNATIVES
        ? current : [...current, exercise.id])
      picker.close()
    }, { title: 'Elegir alternativa aprobada', like: row.exerciseId, allEquipment: true, catalogueOnly: true })
  }
  return <>
    <h3>Alternativas para atleta</h3>
    <p className="small muted">{row.name} · El atleta puede usar una de estas opciones en una sesión. La dosis sigue siendo la que prescribiste.</p>
    <ul className="list">
      {ids.map(id => {
        const name = EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id
        return <li key={id} className="row between">
          <span>{name}</span>
          <Button size="sm" variant="plain" onClick={() => setIds(current => current.filter(entry => entry !== id))} aria-label={`Quitar ${name}`}>Quitar</Button>
        </li>
      })}
    </ul>
    <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
      <Button variant="tinted" disabled={ids.length >= MAX_ALTERNATIVES} onClick={add}>Agregar alternativa</Button>
      <Button variant="primary" onClick={() => { onSave(ids); close() }}>Guardar</Button>
      <Button variant="plain" onClick={close}>Cancelar</Button>
    </div>
  </>
}
