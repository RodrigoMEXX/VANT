import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/format.js'
import ExerciseAutocomplete, { matchingExercises } from './ExerciseAutocomplete.jsx'
import CustomExerciseDialog from './CustomExerciseDialog.jsx'
import { parseExercisePaste } from './paste.js'

const COLUMNS = ['name', 'sets', 'reps', 'load', 'rir', 'restSec', 'note']
const defaults = row => ({ sets: 3, reps: 10, rir: 2, ...row, id: row.id || uid() })
const exerciseName = exercise => exercise?.n || exercise?.name || ''
const videoOf = exercise => exercise?.video || exercise?.gif || exercise?.url || ''

export default function ExerciseGrid({ exercises, catalogue, onChange }) {
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [focusBlank, setFocusBlank] = useState(false)
  const blankRef = useRef(null)
  const matches = useMemo(() => matchingExercises(catalogue, query), [catalogue, query])

  useLayoutEffect(() => {
    if (!focusBlank) return
    blankRef.current?.focus()
    setFocusBlank(false)
  }, [exercises.length, focusBlank])

  const add = row => {
    onChange([...exercises, defaults(row)])
    setQuery('')
    setClosed(true)
    setFocusBlank(true)
  }
  const addCatalogue = exercise => add({
    exerciseId: exercise.id,
    name: exerciseName(exercise),
    ...(videoOf(exercise) ? { video: videoOf(exercise) } : {}),
  })
  const addFast = () => add({ name: query.trim(), pending: true, personal: true })
  const addDetailed = details => {
    add({
      exerciseId: `custom-${uid()}`,
      name: details.name,
      personal: true,
      ...(details.muscle ? { muscle: details.muscle } : {}),
      ...(details.equipment ? { equipment: details.equipment } : {}),
      ...(details.video ? { video: details.video } : {}),
    })
    setDialog(false)
  }
  const update = (index, key, value) => {
    const next = exercises.map((row, at) => at === index ? { ...row, [key]: value } : row)
    onChange(next)
  }
  const remove = index => onChange(exercises.filter((_, at) => at !== index))
  const moveFocus = (event, direction) => {
    event.preventDefault()
    const fields = [...event.currentTarget.closest('.tr-exercise-grid').querySelectorAll('[data-grid-input]')]
    const at = fields.indexOf(event.currentTarget)
    fields[Math.max(0, Math.min(fields.length - 1, at + direction))]?.focus()
  }
  const onFieldKeyDown = event => {
    if (event.key === 'Tab') moveFocus(event, event.shiftKey ? -1 : 1)
  }
  const onSmartKeyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); setClosed(true); return }
    if (event.key === 'Enter' && matches.length) { event.preventDefault(); addCatalogue(matches[0]); return }
    if (event.key === 'Tab') moveFocus(event, event.shiftKey ? -1 : 1)
  }
  const onPaste = event => {
    const rows = parseExercisePaste(event.clipboardData?.getData('text/plain'), COLUMNS)
    if (!rows.length) return
    event.preventDefault()
    onChange([...exercises, ...rows.map(row => defaults(row))])
    setQuery('')
    setClosed(true)
    setFocusBlank(true)
  }

  return (
    <div className="tr-exercise-grid">
      <table>
        <thead><tr><th>Ejercicio</th><th>Series</th><th>Reps</th><th>Carga</th><th>RIR</th><th>Descanso</th><th>Notas</th><th className="tr-actions-heading">Acciones</th></tr></thead>
        <tbody>
          {exercises.map((row, index) => (
            <tr key={row.id} data-exercise-row={row.id}>
              <td data-label="Ejercicio" className="tr-exercise-name-cell">
                <input data-grid-input data-field="name" value={row.name || ''} onInput={event => update(index, 'name', event.currentTarget.value)} onKeyDown={onFieldKeyDown} />
                {row.pending && <span className="tr-pending-badge">Ficha pendiente</span>}
                {videoOf(row) && <button type="button" className="tr-play" aria-label={`Reproducir ${row.name}`}>▶</button>}
              </td>
              {['sets', 'reps', 'load', 'rir', 'restSec'].map(field => (
                <td key={field} data-label={field}><input data-grid-input data-field={field} type="number" value={row[field] ?? ''} onInput={event => update(index, field, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /></td>
              ))}
              <td data-label="Notas" className="tr-exercise-note"><input data-grid-input data-field="note" value={row.note || ''} onInput={event => update(index, 'note', event.currentTarget.value)} onKeyDown={onFieldKeyDown} /></td>
              <td data-label="Acciones" className="tr-exercise-actions">
                <button type="button" data-action="delete-exercise" aria-label={`Eliminar ${row.name || 'ejercicio'}`} onClick={() => remove(index)}>Eliminar</button>
              </td>
            </tr>
          ))}
          <tr data-smart-row="true">
            <td data-label="Ejercicio" className="tr-smart-cell">
              <input
                ref={blankRef}
                data-grid-input
                data-field="name"
                value={query}
                placeholder="Escribe un ejercicio…"
                onFocus={() => { if (query.trim()) setClosed(false) }}
                onInput={event => { setQuery(event.currentTarget.value); setClosed(false) }}
                onKeyDown={onSmartKeyDown}
                onPaste={onPaste}
                autoComplete="off"
              />
              <ExerciseAutocomplete
                exercises={catalogue}
                query={query}
                open={!!query.trim() && !closed}
                onSelect={addCatalogue}
                onFastSave={addFast}
                onComplete={() => setDialog(true)}
              />
            </td>
            {COLUMNS.slice(1).map(field => <td key={field} aria-hidden="true" />)}
            <td aria-hidden="true" />
          </tr>
        </tbody>
      </table>
      {dialog && <CustomExerciseDialog initialName={query.trim()} onCancel={() => setDialog(false)} onSave={addDetailed} />}
    </div>
  )
}
