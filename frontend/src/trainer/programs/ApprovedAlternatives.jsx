import { useState } from 'react'
import { EXIDX, isCustomEx } from '../../lib/exercises.js'
import { exerciseNameFor, t, useLang } from '../../lib/i18n.js'
import { exercisePicker } from '../../sheets.jsx'
import { Button } from '../../components/ui.jsx'

const MAX_ALTERNATIVES = 8

export default function ApprovedAlternatives({ row, close, onSave }) {
  useLang()
  const [ids, setIds] = useState(() => Array.from(new Set(row.approvedAlternatives || []))
    .filter(id => id !== row.exerciseId).slice(0, MAX_ALTERNATIVES))
  const add = () => {
    const picker = exercisePicker(exercise => {
      if (!exercise?.id || isCustomEx(exercise) || !EXIDX[exercise.id] || exercise.id === row.exerciseId) return
      setIds(current => current.includes(exercise.id) || current.length >= MAX_ALTERNATIVES
        ? current : [...current, exercise.id])
      picker.close()
    }, { title: t("Choose approved alternative"), like: row.exerciseId, allEquipment: true, catalogueOnly: true })
  }
  return <>
    <h3>{t("Alternatives for athlete")}</h3>
    <p className="small muted">{row.name ? row.name + " · " : ""}{t("The athlete can use one of these options in a session. The prescribed dose stays the same.")}</p>
    <ul className="list">
      {ids.map(id => {
        const name = EXIDX[id] ? exerciseNameFor(EXIDX[id]) : id
        return <li key={id} className="row between">
          <span>{name}</span>
          <Button size="sm" variant="plain" onClick={() => setIds(current => current.filter(entry => entry !== id))} aria-label={t("Remove {0}", name)}>{t("Remove")}</Button>
        </li>
      })}
    </ul>
    <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
      <Button variant="tinted" disabled={ids.length >= MAX_ALTERNATIVES} onClick={add}>{t("Add alternative")}</Button>
      <Button variant="primary" onClick={() => { onSave(ids); close() }}>{t("Save")}</Button>
      <Button variant="plain" onClick={close}>{t("Cancel")}</Button>
    </div>
  </>
}
