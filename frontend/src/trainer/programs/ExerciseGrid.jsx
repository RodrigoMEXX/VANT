import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/format.js'
import ExerciseAutocomplete, { matchingExercises } from './ExerciseAutocomplete.jsx'
import CustomExerciseDialog from './CustomExerciseDialog.jsx'
import { exerciseGroupLabels } from './AthletePreview.jsx'
import { parseExercisePaste } from './paste.js'

const COLUMNS = ['name', 'sets', 'reps', 'load', 'rir', 'restSec', 'note']
const defaults = row => ({ sets: 3, reps: 10, rir: 2, ...row, id: row.id || uid() })
const exerciseName = exercise => exercise?.n || exercise?.name || ''
const videoOf = exercise => exercise?.video || exercise?.gif || exercise?.url || ''

export function reorderExerciseRows(rows, fromId, toId) {
  const from = rows.findIndex(row => row.id === fromId)
  const to = rows.findIndex(row => row.id === toId)
  if (from < 0 || to < 0 || from === to) return rows
  const next = [...rows]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

const withoutOrphanGroups = rows => {
  const counts = new Map()
  for (const row of rows) if (row.group) counts.set(row.group, (counts.get(row.group) || 0) + 1)
  return rows.map(row => {
    if (!row.group || counts.get(row.group) > 1) return row
    const next = { ...row }
    delete next.group
    return next
  })
}

export default function ExerciseGrid({ exercises, catalogue, onChange }) {
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState(false)
  const [activeMatch, setActiveMatch] = useState(-1)
  const [dialog, setDialog] = useState(false)
  const [focusBlank, setFocusBlank] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [draggedId, setDraggedId] = useState('')
  const blankRef = useRef(null)
  const pressRef = useRef(null)
  const suppressClickRef = useRef(false)
  const matches = useMemo(() => matchingExercises(catalogue, query), [catalogue, query])
  const groupLabels = useMemo(() => exerciseGroupLabels(exercises), [exercises])

  useEffect(() => {
    const live = new Set(exercises.map(row => row.id))
    setSelected(current => new Set([...current].filter(id => live.has(id))))
  }, [exercises])

  useLayoutEffect(() => {
    if (!focusBlank) return
    blankRef.current?.focus()
    setFocusBlank(false)
  }, [exercises.length, focusBlank])

  const add = row => {
    onChange([...exercises, defaults(row)])
    setQuery('')
    setClosed(true)
    setActiveMatch(-1)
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
  const update = (index, key, value) => onChange(exercises.map((row, at) => at === index ? { ...row, [key]: value } : row))
  const remove = index => onChange(withoutOrphanGroups(exercises.filter((_, at) => at !== index)))
  const move = (fromId, toId) => onChange(reorderExerciseRows(exercises, fromId, toId))
  const moveBy = (index, delta) => {
    const to = Math.max(0, Math.min(exercises.length - 1, index + delta))
    if (to !== index) move(exercises[index].id, exercises[to].id)
  }
  const toggleSelected = id => setSelected(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const groupSelected = () => {
    if (selected.size < 2) return
    const group = `sg-${uid()}`
    const picked = exercises.filter(row => selected.has(row.id)).map(row => ({ ...row, group }))
    const replacedGroups = new Set(picked.map(row => exercises.find(item => item.id === row.id)?.group).filter(Boolean))
    const source = exercises.map(row => {
      if (selected.has(row.id) || !row.group || !replacedGroups.has(row.group)) return row
      const next = { ...row }
      delete next.group
      return next
    })
    const next = []
    let inserted = false
    for (const row of source) {
      if (selected.has(row.id)) {
        if (!inserted) { next.push(...picked); inserted = true }
      } else next.push(row)
    }
    onChange(next)
  }
  const ungroupSelected = () => onChange(withoutOrphanGroups(exercises.map(row => {
    if (!selected.has(row.id) || !row.group) return row
    const next = { ...row }
    delete next.group
    return next
  })))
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
    if (event.key === 'Escape') { event.preventDefault(); setClosed(true); setActiveMatch(-1); return }
    if (event.key === 'ArrowDown' && matches.length) { event.preventDefault(); setActiveMatch(index => Math.min(matches.length - 1, index + 1)); return }
    if (event.key === 'ArrowUp' && matches.length) { event.preventDefault(); setActiveMatch(index => Math.max(0, index < 0 ? matches.length - 1 : index - 1)); return }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (activeMatch >= 0 && matches[activeMatch]) addCatalogue(matches[activeMatch])
      return
    }
    if (event.key === 'Tab') moveFocus(event, event.shiftKey ? -1 : 1)
  }
  const onPaste = event => {
    const rows = parseExercisePaste(event.clipboardData?.getData('text/plain'), COLUMNS)
    if (!rows.length) return
    event.preventDefault()
    onChange([...exercises, ...rows.map(row => defaults(row))])
    setQuery('')
    setClosed(true)
    setActiveMatch(-1)
    setFocusBlank(true)
  }

  const clearPress = () => {
    if (pressRef.current?.timer) clearTimeout(pressRef.current.timer)
  }
  const pointerDown = (event, id) => {
    if (event.pointerType === 'mouse') return
    clearPress()
    const state = { id, x: event.clientX, y: event.clientY, long: false, targetId: id, timer: null }
    state.timer = setTimeout(() => {
      state.long = true
      suppressClickRef.current = true
      if (!selected.has(id)) toggleSelected(id)
    }, 420)
    pressRef.current = state
  }
  const pointerMove = event => {
    const state = pressRef.current
    if (!state) return
    if (!state.long && Math.hypot(event.clientX - state.x, event.clientY - state.y) > 10) { clearPress(); pressRef.current = null; return }
    if (!state.long) return
    const row = document.elementFromPoint?.(event.clientX, event.clientY)?.closest?.('[data-exercise-row]')
    if (row?.dataset.exerciseRow) state.targetId = row.dataset.exerciseRow
  }
  const pointerUp = () => {
    const state = pressRef.current
    clearPress()
    pressRef.current = null
    if (state?.long && state.targetId && state.targetId !== state.id) move(state.id, state.targetId)
  }

  return (
    <div className="tr-exercise-grid">
      {selected.size > 0 && <div className="tr-selection-toolbar" role="toolbar" aria-label="Acciones de ejercicios seleccionados">
        <strong>{selected.size} {selected.size === 1 ? 'seleccionado' : 'seleccionados'}</strong>
        <button type="button" data-action="group-exercises" disabled={selected.size < 2} onClick={groupSelected}>Crear superserie</button>
        <button type="button" data-action="ungroup-exercises" onClick={ungroupSelected}>Quitar superserie</button>
        <button type="button" data-action="clear-selection" onClick={() => setSelected(new Set())}>Cancelar</button>
      </div>}
      <table>
        <thead><tr><th>Ejercicio</th><th>Series</th><th>Reps</th><th>Carga</th><th>RIR</th><th>Descanso</th><th>Notas</th></tr></thead>
        <tbody>
          {exercises.map((row, index) => (
            <tr key={row.id} data-exercise-row={row.id} data-selected={selected.has(row.id) || undefined} aria-selected={selected.has(row.id)} draggable
              onDragStart={event => { setDraggedId(row.id); event.dataTransfer?.setData('text/plain', row.id) }}
              onDragOver={event => event.preventDefault()}
              onDrop={event => { event.preventDefault(); const id = draggedId || event.dataTransfer?.getData('text/plain'); if (id) move(id, row.id); setDraggedId('') }}
              onDragEnd={() => setDraggedId('')}>
              <td data-label="Ejercicio" className="tr-exercise-name-cell">
                <div className="tr-exercise-row-head">
                  <button type="button" className="tr-row-handle" data-action="select-exercise" aria-label={`Seleccionar y mover ${row.name || 'ejercicio'}`} aria-pressed={selected.has(row.id)}
                    onPointerDown={event => pointerDown(event, row.id)} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}
                    onClick={() => {
                      if (suppressClickRef.current) { suppressClickRef.current = false; return }
                      toggleSelected(row.id)
                    }}>⠿</button>
                  {groupLabels.has(row.id) && <span className="tr-group-badge">{groupLabels.get(row.id)}</span>}
                  <div className="tr-row-tools">
                    <button type="button" data-action="move-exercise-up" aria-label={`Subir ${row.name || 'ejercicio'}`} disabled={index === 0} onClick={() => moveBy(index, -1)}>↑</button>
                    <button type="button" data-action="move-exercise-down" aria-label={`Bajar ${row.name || 'ejercicio'}`} disabled={index === exercises.length - 1} onClick={() => moveBy(index, 1)}>↓</button>
                    <button type="button" data-action="delete-exercise" aria-label={`Eliminar ${row.name || 'ejercicio'}`} onClick={() => remove(index)}>×</button>
                  </div>
                </div>
                <input data-grid-input data-field="name" value={row.name || ''} onInput={event => update(index, 'name', event.currentTarget.value)} onKeyDown={onFieldKeyDown} />
                {row.pending && <span className="tr-pending-badge">Ficha pendiente</span>}
                {videoOf(row) && <button type="button" className="tr-play" aria-label={`Reproducir ${row.name}`}>▶</button>}
              </td>
              {['sets', 'reps', 'load', 'rir', 'restSec'].map(field => (
                <td key={field} data-label={field}><input data-grid-input data-field={field} type="number" value={row[field] ?? ''} onInput={event => update(index, field, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /></td>
              ))}
              <td data-label="Notas" className="tr-exercise-note"><input data-grid-input data-field="note" value={row.note || ''} onInput={event => update(index, 'note', event.currentTarget.value)} onKeyDown={onFieldKeyDown} /></td>
            </tr>
          ))}
          <tr data-smart-row="true">
            <td data-label="Ejercicio" className="tr-smart-cell">
              <input ref={blankRef} data-grid-input data-field="name" value={query} placeholder="Escribe un ejercicio…"
                onFocus={() => { if (query.trim()) setClosed(false) }}
                onInput={event => { setQuery(event.currentTarget.value); setClosed(false); setActiveMatch(-1) }}
                onKeyDown={onSmartKeyDown} onPaste={onPaste} autoComplete="off" />
              <ExerciseAutocomplete exercises={catalogue} query={query} open={!!query.trim() && !closed} activeIndex={activeMatch} onActiveIndex={setActiveMatch}
                onSelect={addCatalogue} onFastSave={addFast} onComplete={() => setDialog(true)} />
            </td>
            {COLUMNS.slice(1).map(field => <td key={field} aria-hidden="true" />)}
          </tr>
        </tbody>
      </table>
      {dialog && <CustomExerciseDialog initialName={query.trim()} onCancel={() => setDialog(false)} onSave={addDetailed} />}
    </div>
  )
}
