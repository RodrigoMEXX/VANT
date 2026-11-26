import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/format.js'
import ExerciseAutocomplete, { matchingExercises } from './ExerciseAutocomplete.jsx'
import { exerciseGroupLabels } from './AthletePreview.jsx'
import { parseExercisePaste } from './paste.js'

const COLUMNS = ['name', 'sets', 'reps', 'load', 'rir', 'restSec', 'note']
const defaults = row => ({ sets: 3, reps: 10, rir: 2, ...row, id: row.id || uid() })
const exerciseName = exercise => exercise?.n || exercise?.name || ''
const videoOf = exercise => exercise?.video || exercise?.gif || exercise?.url || ''

export function reorderExerciseRows(rows, fromId, toId) {
  return reorderExerciseBlock(rows, new Set([fromId]), toId)
}

export function reorderExerciseBlock(rows, selectedIds, targetId) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const picked = rows.filter(row => selected.has(row.id))
  const first = rows.findIndex(row => selected.has(row.id))
  const target = rows.findIndex(row => row.id === targetId)
  if (!picked.length || first < 0 || target < 0 || selected.has(targetId)) return rows
  const remaining = rows.filter(row => !selected.has(row.id))
  const targetInRemaining = remaining.findIndex(row => row.id === targetId)
  const insertAt = target > first ? targetInRemaining + 1 : targetInRemaining
  return [...remaining.slice(0, insertAt), ...picked, ...remaining.slice(insertAt)]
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

export function cloneExerciseSelection(rows, selectedIds, makeId = () => uid()) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const picked = rows.filter(row => selected.has(row.id))
  if (!picked.length) return []
  const groupCounts = new Map()
  for (const row of picked) if (row.group) groupCounts.set(row.group, (groupCounts.get(row.group) || 0) + 1)
  const copiedGroups = new Map()
  return picked.map(row => {
    const copy = { ...row, id: makeId(row.id, 'exercise') }
    if (row.group && groupCounts.get(row.group) > 1) {
      if (!copiedGroups.has(row.group)) copiedGroups.set(row.group, makeId(row.group, 'group'))
      copy.group = copiedGroups.get(row.group)
    } else delete copy.group
    return copy
  })
}

export function copyExerciseRows(rows, selectedIds, makeId = () => uid()) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const copies = cloneExerciseSelection(rows, selected, makeId)
  if (!copies.length) return rows
  const insertAt = Math.max(...rows.map((row, index) => selected.has(row.id) ? index : -1)) + 1
  return [...rows.slice(0, insertAt), ...copies, ...rows.slice(insertAt)]
}

export default function ExerciseGrid({ exercises, catalogue, onChange, onCreateReusable }) {
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState(false)
  const [activeMatch, setActiveMatch] = useState(-1)
  const [focusBlank, setFocusBlank] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const blankRef = useRef(null)
  const pressRef = useRef(null)
  const sweepRef = useRef(false)
  const dragRef = useRef(null)
  const clipboardRef = useRef([])
  const selectedRef = useRef(selected)
  const suppressClickRef = useRef(false)
  const matches = useMemo(() => matchingExercises(catalogue, query), [catalogue, query])
  const groupLabels = useMemo(() => exerciseGroupLabels(exercises), [exercises])

  useEffect(() => {
    const live = new Set(exercises.map(row => row.id))
    const next = new Set([...selectedRef.current].filter(id => live.has(id)))
    selectedRef.current = next
    setSelected(next)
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
  const addDetailed = () => {
    const name = query.trim()
    if (!name || !onCreateReusable) return
    onCreateReusable(name, row => { if (row) add(row) })
  }
  const update = (index, key, value) => onChange(exercises.map((row, at) => at === index ? { ...row, [key]: value } : row))
  const changeSelection = updater => {
    const next = updater(selectedRef.current)
    selectedRef.current = next
    setSelected(next)
  }
  const toggleSelected = id => changeSelection(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const clearSelection = () => changeSelection(() => new Set())
  const addSelected = id => changeSelection(current => new Set([...current, id]))
  const copySelected = () => {
    const copiedIds = []
    const next = copyExerciseRows(exercises, selectedRef.current, (source, kind) => {
      const id = kind === 'group' ? `sg-${uid()}` : uid()
      if (kind === 'exercise') copiedIds.push(id)
      return id
    })
    onChange(next)
    changeSelection(() => new Set(copiedIds))
  }
  const deleteSelected = () => {
    onChange(withoutOrphanGroups(exercises.filter(row => !selectedRef.current.has(row.id))))
    clearSelection()
  }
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
  const moveGridFocus = (event, rowDelta, columnDelta) => {
    event.preventDefault()
    const grid = event.currentTarget.closest('.tr-exercise-grid')
    const row = event.currentTarget.closest('tr')
    const rows = [...grid.querySelectorAll('tbody tr')].filter(item => item.querySelector('[data-grid-input]'))
    const rowIndex = rows.indexOf(row)
    const fields = [...row.querySelectorAll('[data-grid-input]')]
    const columnIndex = fields.indexOf(event.currentTarget)
    const targetRow = rows[Math.max(0, Math.min(rows.length - 1, rowIndex + rowDelta))]
    const targetFields = [...targetRow.querySelectorAll('[data-grid-input]')]
    const targetColumn = rowDelta ? Math.min(columnIndex, targetFields.length - 1) : Math.max(0, Math.min(targetFields.length - 1, columnIndex + columnDelta))
    targetFields[targetColumn]?.focus()
  }
  const onFieldKeyDown = event => {
    if (event.key === 'Enter') moveFocus(event, event.shiftKey ? -1 : 1)
    else if (event.key === 'Tab') moveFocus(event, event.shiftKey ? -1 : 1)
    else if (event.key === 'ArrowUp') moveGridFocus(event, -1, 0)
    else if (event.key === 'ArrowDown') moveGridFocus(event, 1, 0)
    else if (event.key === 'ArrowLeft') moveGridFocus(event, 0, -1)
    else if (event.key === 'ArrowRight') moveGridFocus(event, 0, 1)
  }
  const onSmartKeyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); setClosed(true); setActiveMatch(-1); return }
    if (event.key === 'ArrowDown' && query.trim() && matches.length) { event.preventDefault(); setActiveMatch(index => Math.min(matches.length - 1, index + 1)); return }
    if (event.key === 'ArrowUp' && query.trim() && matches.length) { event.preventDefault(); setActiveMatch(index => Math.max(0, index < 0 ? matches.length - 1 : index - 1)); return }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (activeMatch >= 0 && matches[activeMatch]) addCatalogue(matches[activeMatch])
      return
    }
    if (event.key === 'Tab') moveFocus(event, event.shiftKey ? -1 : 1)
    else if (event.key === 'ArrowUp') moveGridFocus(event, -1, 0)
    else if (event.key === 'ArrowDown') moveGridFocus(event, 1, 0)
    else if (event.key === 'ArrowLeft') moveGridFocus(event, 0, -1)
    else if (event.key === 'ArrowRight') moveGridFocus(event, 0, 1)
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

  const copyRowsToClipboard = () => {
    clipboardRef.current = exercises.filter(row => selectedRef.current.has(row.id)).map(row => ({ ...row }))
  }
  const pasteRowsFromClipboard = () => {
    const source = clipboardRef.current
    if (!source.length) return
    const sourceIds = new Set(source.map(row => row.id))
    const copies = cloneExerciseSelection(source, sourceIds, (oldId, kind) => kind === 'group' ? `sg-${uid()}` : uid())
    onChange([...exercises, ...copies])
    changeSelection(() => new Set(copies.map(row => row.id)))
  }
  const onGridKeyDown = event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === 'c' && selectedRef.current.size) {
      event.preventDefault()
      copyRowsToClipboard()
    } else if (key === 'v' && clipboardRef.current.length) {
      event.preventDefault()
      pasteRowsFromClipboard()
    }
  }

  const clearPress = () => {
    if (pressRef.current?.timer) clearTimeout(pressRef.current.timer)
  }
  const pointerDown = (event, id) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    clearPress()
    const state = { id, x: event.clientX, y: event.clientY, long: false, timer: null }
    state.timer = setTimeout(() => {
      state.long = true
      sweepRef.current = true
      suppressClickRef.current = true
      if (!selectedRef.current.has(id)) addSelected(id)
    }, event.pointerType === 'mouse' ? 280 : 420)
    pressRef.current = state
  }
  const pointerMove = event => {
    const state = pressRef.current
    if (!state) return
    if (!state.long && Math.hypot(event.clientX - state.x, event.clientY - state.y) > 10) { clearPress(); pressRef.current = null; return }
    if (!state.long) return
    const row = document.elementFromPoint?.(event.clientX, event.clientY)?.closest?.('[data-exercise-row]')
    if (row?.dataset.exerciseRow) addSelected(row.dataset.exerciseRow)
  }
  const pointerEnter = id => { if (sweepRef.current) addSelected(id) }
  const pointerUp = () => {
    clearPress()
    pressRef.current = null
    sweepRef.current = false
    setTimeout(() => { suppressClickRef.current = false }, 0)
  }
  const dragStart = (event, id) => {
    if (!selectedRef.current.has(id)) { event.preventDefault(); return }
    clearPress()
    pressRef.current = null
    sweepRef.current = false
    dragRef.current = { id }
    event.dataTransfer?.setData('text/plain', id)
  }
  const drop = (event, targetId) => {
    event.preventDefault()
    const drag = dragRef.current
    if (!drag) return
    onChange(reorderExerciseBlock(exercises, selectedRef.current, targetId))
    dragRef.current = null
  }

  return (
    <div className="tr-exercise-grid" onKeyDownCapture={onGridKeyDown}>
      {selected.size > 0 && <div className="tr-selection-toolbar" role="toolbar" aria-label="Acciones de ejercicios seleccionados">
        <strong>{selected.size} {selected.size === 1 ? 'seleccionado' : 'seleccionados'}</strong>
        <button type="button" data-action="copy-exercises" onClick={copySelected}>Copiar</button>
        <button type="button" data-action="delete-exercises" className="danger" onClick={deleteSelected}>Eliminar</button>
        <button type="button" data-action="group-exercises" disabled={selected.size < 2} onClick={groupSelected}>Crear superserie</button>
        <button type="button" data-action="ungroup-exercises" onClick={ungroupSelected}>Quitar superserie</button>
        <button type="button" data-action="clear-selection" onClick={clearSelection}>Cancelar</button>
      </div>}
      <table>
        <thead><tr><th>Ejercicio</th><th>Series</th><th>Reps</th><th>Carga</th><th>RIR</th><th>Descanso</th><th>Notas</th></tr></thead>
        <tbody>
          {exercises.map((row, index) => (
            <tr key={row.id} data-exercise-row={row.id} data-selected={selected.has(row.id) || undefined} aria-selected={selected.has(row.id)}
              draggable={selected.has(row.id)}
              onDragStart={event => dragStart(event, row.id)} onDragEnd={() => { dragRef.current = null }}
              onDragOver={event => event.preventDefault()}
              onDrop={event => drop(event, row.id)}
              onPointerDown={event => pointerDown(event, row.id)} onPointerMove={pointerMove} onPointerEnter={() => pointerEnter(row.id)} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
              <td data-label="Ejercicio" className="tr-exercise-name-cell">
                <div className="tr-exercise-name-line">
                  <button type="button" role="checkbox" className="tr-row-select" data-action="select-exercise" aria-label={`Seleccionar ${row.name || 'ejercicio'}`} aria-checked={selected.has(row.id)}
                    onClick={() => {
                      if (suppressClickRef.current) { suppressClickRef.current = false; return }
                      toggleSelected(row.id)
                    }}>{selected.has(row.id) ? '✓' : ''}</button>
                  {groupLabels.has(row.id) && <span className="tr-group-badge">{groupLabels.get(row.id)}</span>}
                  <input data-grid-input data-field="name" value={row.name || ''} onInput={event => update(index, 'name', event.currentTarget.value)} onKeyDown={onFieldKeyDown} />
                  {row.pending && <span className="tr-pending-badge">Ficha pendiente</span>}
                  {videoOf(row) && <button type="button" className="tr-play" aria-label={`Reproducir ${row.name}`}>▶</button>}
                </div>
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
                onSelect={addCatalogue} onFastSave={addFast} onComplete={addDetailed} />
            </td>
            {COLUMNS.slice(1).map(field => <td key={field} aria-hidden="true" />)}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
