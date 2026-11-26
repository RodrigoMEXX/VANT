import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/format.js'
import { trainerProgrammeRow } from '../library/model.js'
import ExerciseAutocomplete, { matchingExercises } from './ExerciseAutocomplete.jsx'
import { exerciseGroupLabels } from './AthletePreview.jsx'
import { parseExercisePaste } from './paste.js'
import AdaptiveDoseCell from './AdaptiveDoseCell.jsx'
import { DOSE_LABELS, EXERCISE_KINDS, doseFields, exerciseKind, withExerciseKind } from './dosage.js'
import { moveGridFocus, moveSequentialFocus, onGridFieldKeyDown } from './grid-navigation.js'
import VariableSets from './VariableSets.jsx'
import UnitValueInput from './UnitValueInput.jsx'
import { expandVariableBlocks } from './variable-blocks.js'

const COLUMNS = ['name', 'sets', 'reps', 'load', 'rir', 'restSec', 'note']
const defaults = row => {
  const kind = exerciseKind(row)
  const dose = kind === 'strength' ? { reps: 10, rir: 2 } : kind === 'sprint' ? { reps: 1 } : {}
  return { sets: ['running', 'cardio'].includes(kind) ? 1 : 3, ...dose, ...row, kind, id: row.id || uid() }
}
const videoOf = exercise => exercise?.video || exercise?.gif || exercise?.url || ''

export function reorderExerciseRows(rows, fromId, toId) {
  return reorderExerciseBlock(rows, new Set([fromId]), toId)
}

export function reorderExerciseBlock(rows, selectedIds, targetId) {
  const selected = new Set(selectedIds || [])
  const circuits = new Set(rows.filter(row => row.groupKind === 'circuit' && selected.has(row.id)).map(row => row.group))
  for (const row of rows) if (circuits.has(row.group)) selected.add(row.id)
  const picked = rows.filter(row => selected.has(row.id))
  const first = rows.findIndex(row => selected.has(row.id))
  const target = rows.findIndex(row => row.id === targetId)
  if (!picked.length || first < 0 || target < 0 || selected.has(targetId)) return rows
  const remaining = rows.filter(row => !selected.has(row.id))
  const targetRow = rows[target]
  const isTarget = row => targetRow.groupKind === 'circuit' ? row.group === targetRow.group : row.id === targetId
  const targetInRemaining = target > first ? remaining.findLastIndex(isTarget) : remaining.findIndex(isTarget)
  const insertAt = target > first ? targetInRemaining + 1 : targetInRemaining
  return [...remaining.slice(0, insertAt), ...picked, ...remaining.slice(insertAt)]
}

const withoutOrphanGroups = rows => {
  const counts = new Map()
  for (const row of rows) if (row.group) counts.set(row.group, (counts.get(row.group) || 0) + 1)
  return rows.map(row => {
    if (!row.group || counts.get(row.group) > 1) return row
    return ungroup(row)
  })
}

const ungroup = ({ group: _group, groupKind: _kind, ...row }) => row

export function cloneExerciseSelection(rows, selectedIds, makeId = () => uid()) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const picked = rows.filter(row => selected.has(row.id))
  if (!picked.length) return []
  const groupCounts = new Map()
  for (const row of picked) if (row.group) groupCounts.set(row.group, (groupCounts.get(row.group) || 0) + 1)
  const copiedGroups = new Map()
  return picked.map(row => {
    const copy = { ...row, id: makeId(row.id, 'exercise'),
      ...(row.variableSets ? { variableSets: row.variableSets.map(set => ({ ...set })) } : {}),
      ...(row.variableBlocks ? { variableBlocks: row.variableBlocks.map(block => ({ ...block })) } : {}) }
    if (row.group && groupCounts.get(row.group) > 1) {
      if (!copiedGroups.has(row.group)) copiedGroups.set(row.group, makeId(row.group, 'group'))
      copy.group = copiedGroups.get(row.group)
    } else return ungroup(copy)
    return copy
  })
}

export function copyExerciseRows(rows, selectedIds, makeId = () => uid()) {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds || [])
  const copies = cloneExerciseSelection(rows, selected, makeId)
  if (!copies.length) return rows
  const last = rows.findLastIndex(row => selected.has(row.id))
  const anchor = rows[last]
  const insertAt = (anchor.groupKind === 'circuit' ? rows.findLastIndex(row => row.group === anchor.group) : last) + 1
  return [...rows.slice(0, insertAt), ...copies, ...rows.slice(insertAt)]
}

export default function ExerciseGrid({ exercises, catalogue, onChange, onCreateReusable, onOpenExercise }) {
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState(false)
  const [activeMatch, setActiveMatch] = useState(-1)
  const [focusBlank, setFocusBlank] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [variableRowId, setVariableRowId] = useState(null)
  const blankRef = useRef(null)
  const pressRef = useRef(null)
  const sweepRef = useRef(false)
  const dragRef = useRef(null)
  const clipboardRef = useRef([])
  const selectedRef = useRef(selected)
  const suppressClickRef = useRef(false)
  const matches = useMemo(() => matchingExercises(catalogue, query), [catalogue, query])
  const groupLabels = useMemo(() => exerciseGroupLabels(exercises), [exercises])
  const catalogueById = useMemo(() => new Map((catalogue || []).map(exercise => [String(exercise.id), exercise])), [catalogue])
  const rows = exercises.map(row => ({ ...row, kind: exerciseKind(row, catalogueById.get(row.exerciseId)) }))
  const activeRows = rows.length ? rows : [{ kind: 'strength' }]
  const uses = field => activeRows.some(row => doseFields(row.kind).includes(field))
  const shownFields = [
    ...(uses('reps') ? ['reps'] : []),
    'dose',
    ...(activeRows.some(row => row.kind === 'sprint') ? ['sprintGoal'] : []),
    ...(uses('rir') || uses('rpe') ? ['effort'] : []),
    ...(uses('restSec') ? ['restSec'] : []),
  ]
  const fieldWidths = { reps: 65, dose: 185, sprintGoal: 175, effort: 90, restSec: 145 }
  const gridWidth = 360 + 80 + 160 + shownFields.reduce((sum, field) => sum + fieldWidths[field], 0)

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
  const addCatalogue = exercise => {
    const row = trainerProgrammeRow(exercise, uid())
    add({ ...row, kind: exerciseKind(row, exercise) })
  }
  const addFast = () => add({ name: query.trim(), pending: true, personal: true })
  const addDetailed = () => {
    const name = query.trim()
    if (!name || !onCreateReusable) return
    onCreateReusable(name, row => { if (row) add(row) })
  }
  const editRow = (index, edit) => onChange(exercises.map((row, at) => at === index ? edit(row) : row))
  const update = (index, key, value) => editRow(index, row => {
    const next = {
      ...row, [key]: value,
      ...(key !== 'name' && rows[index].kind !== 'strength' ? { kind: rows[index].kind } : {}),
    }
    if (key === 'load') {
      if (value == null && !row.variableSets?.some(set => set.load != null)) delete next.loadUnit
      else next.loadUnit = 'kg'
    }
    if (key === 'duration') next.durationUnit = 's'
    return next
  })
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
  const groupSelected = (kind) => {
    if (selected.size < 2) return
    const group = `sg-${uid()}`
    const picked = rows.filter(row => selected.has(row.id)).map(row => ({ ...ungroup(row), group, ...(kind === 'circuit' ? { groupKind: kind } : {}) }))
    const first = exercises.findIndex(row => selected.has(row.id))
    const previousGroup = exercises[first]?.group
    const anchor = previousGroup ? exercises.findIndex(row => row.group === previousGroup) : first
    const next = [...exercises.slice(0, anchor), ...picked, ...exercises.slice(anchor).filter(row => !selected.has(row.id))]
    onChange(withoutOrphanGroups(next))
  }
  const ungroupSelected = () => onChange(withoutOrphanGroups(exercises.map(row => {
    if (!selected.has(row.id) || !row.group) return row
    return ungroup(row)
  })))
  const saveVariableSets = blocks => {
    const at = rows.findIndex(row => row.id === variableRowId)
    if (at >= 0) editRow(at, row => {
      const { variableSets: _previous, variableBlocks: _blocks, ...base } = row
      const series = blocks ? expandVariableBlocks(blocks) : null
      return blocks ? {
        ...base, kind: rows[at].kind, sets: series.length, variableBlocks: blocks, variableSets: series,
        ...(series.some(set => set.load != null) ? { loadUnit: 'kg' } : {}),
      } : base
    })
    setVariableRowId(null)
  }
  const onFieldKeyDown = onGridFieldKeyDown
  const onSmartKeyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); setClosed(true); setActiveMatch(-1); return }
    if (event.key === 'ArrowDown' && query.trim() && matches.length) { event.preventDefault(); setActiveMatch(index => Math.min(matches.length - 1, index + 1)); return }
    if (event.key === 'ArrowUp' && query.trim() && matches.length) { event.preventDefault(); setActiveMatch(index => Math.max(0, index < 0 ? matches.length - 1 : index - 1)); return }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (activeMatch >= 0 && matches[activeMatch]) addCatalogue(matches[activeMatch])
      return
    }
    if (event.key === 'Tab') moveSequentialFocus(event, event.shiftKey ? -1 : 1)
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
    <div className="tr-exercise-grid" data-grid-navigation onKeyDownCapture={onGridKeyDown}>
      {selected.size > 0 && <div className="tr-selection-toolbar" role="toolbar" aria-label="Acciones de ejercicios seleccionados">
        <strong>{selected.size} {selected.size === 1 ? 'seleccionado' : 'seleccionados'}</strong>
        <button type="button" data-action="copy-exercises" onClick={copySelected}>Copiar</button>
        <button type="button" data-action="delete-exercises" className="danger" onClick={deleteSelected}>Eliminar</button>
        <button type="button" data-action="group-exercises" disabled={selected.size < 2} onClick={() => groupSelected('superset')}>Crear superserie</button>
        <button type="button" data-action="create-circuit" disabled={selected.size < 2} onClick={() => groupSelected('circuit')}>Crear circuito</button>
        <button type="button" data-action="variable-sets" disabled={selected.size !== 1} onClick={() => setVariableRowId([...selected][0])}>Series variables</button>
        <button type="button" data-action="ungroup-exercises" onClick={ungroupSelected}>{rows.some(row => selected.has(row.id) && row.groupKind === 'circuit') ? 'Quitar agrupación' : 'Quitar superserie'}</button>
        <button type="button" data-action="clear-selection" onClick={clearSelection}>Cancelar</button>
      </div>}
      <table className="tr-dose-table" style={{ '--tr-dose-width': `${gridWidth}px` }}>
        <colgroup><col className="tr-col-exercise" /><col className="tr-col-sets" />
          {shownFields.map(field => <col key={field} className={`tr-col-${field}`} />)}<col className="tr-col-notes" /></colgroup>
        <thead><tr><th>Ejercicio</th><th>Series</th>{shownFields.map(field => <th key={field} className={field === 'dose' ? 'tr-dose-column' : undefined}>{DOSE_LABELS[field]}</th>)}<th>Notas</th></tr></thead>
        <tbody>
          {rows.map((row, index) => {
            const hasVariables = !!(row.variableBlocks?.length || row.variableSets?.length)
            return <Fragment key={row.id}>
            <tr data-exercise-row={row.id} data-selected={selected.has(row.id) || undefined} aria-selected={selected.has(row.id)}
              data-circuit={row.groupKind === 'circuit' || undefined} data-circuit-tone={row.groupKind === 'circuit' ? Number(groupLabels.get(row.id)?.split(' ').at(-1)) % 3 : undefined}
              draggable={selected.has(row.id)}
              onDragStart={event => dragStart(event, row.id)} onDragEnd={() => { dragRef.current = null }}
              onDragOver={event => event.preventDefault()}
              onDrop={event => drop(event, row.id)}
              onClick={event => {
                if (!hasVariables || event.target.closest('button,input,select,textarea,a')) return
                setVariableRowId(current => current === row.id ? null : row.id)
              }}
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
                  {videoOf(row) && <button type="button" className="tr-play" aria-label={`Reproducir ${row.name}`}
                    onClick={() => onOpenExercise?.(catalogueById.get(row.exerciseId) || { id: row.exerciseId || row.id, n: row.name, gif: row.video, custom: true })}>▶</button>}
                  <select className="tr-kind-select" data-field="kind" aria-label={`Tipo de ejercicio · ${row.name}`} value={row.kind}
                    onChange={event => editRow(index, current => withExerciseKind(current, event.target.value))}>
                    {Object.entries(EXERCISE_KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                  </select>
                </div>
              </td>
              {['sets', ...shownFields].map(field => {
                const label = DOSE_LABELS[field]
                const active = field === 'sets' || field === 'dose'
                  || (field === 'sprintGoal' && row.kind === 'sprint')
                  || (field === 'effort' && (doseFields(row.kind).includes('rir') || doseFields(row.kind).includes('rpe')))
                  || doseFields(row.kind).includes(field)
                if (!active) return <td key={field} data-inactive="true" aria-hidden="true" />
                if (hasVariables) return <td key={field} data-label={label}>
                  {field === 'sets' && <button type="button" className="tr-variable-link" onClick={event => {
                    event.stopPropagation()
                    setVariableRowId(current => current === row.id ? null : row.id)
                  }}>{row.variableBlocks?.length || row.variableSets.length} bloques</button>}
                </td>
                if (field === 'dose') return <td key={field} data-label={label} className="tr-dose-column">
                  <AdaptiveDoseCell row={row} onUpdate={(key, value) => update(index, key, value)}
                    onReplace={next => editRow(index, () => next)} onKeyDown={onFieldKeyDown} />
                </td>
                if (field === 'restSec') return <td key={field} data-label={label}><UnitValueInput mode="time" value={row.restSec}
                  unit={row.restDisplayUnit || 's'} label="Descanso" field="restSec" unitField="restDisplayUnit" onKeyDown={onFieldKeyDown}
                  onCommit={(restSec, restDisplayUnit) => editRow(index, current => ({ ...current, restSec, restDisplayUnit }))}
                  onUnitChange={restDisplayUnit => update(index, 'restDisplayUnit', restDisplayUnit)} /></td>
                if (field === 'sprintGoal') return <td key={field} data-label={label}><div className="tr-sprint-goal">
                  <label title="Intensidad"><input data-grid-input data-field="intensityPct" type="number" min="0" max="100" step="any"
                    aria-label="Intensidad (%)" value={row.intensityPct ?? ''} placeholder="90"
                    onInput={event => update(index, 'intensityPct', event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /><span>% int.</span></label>
                  <label title="Pérdida de velocidad"><input data-grid-input data-field="velocityLossPct" type="number" min="0" max="100" step="any"
                    aria-label="Pérdida de velocidad (%)" value={row.velocityLossPct ?? ''} placeholder="10"
                    onInput={event => update(index, 'velocityLossPct', event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /><span>% pérd.</span></label>
                </div></td>
                if (field === 'effort') {
                  const effort = doseFields(row.kind).includes('rir') ? 'rir' : 'rpe'
                  return <td key={field} data-label={label}><label className="tr-effort-control">
                    <input data-grid-input data-field={effort} type="number" min="0" max="10" step="any" aria-label={DOSE_LABELS[effort]}
                      value={row[effort] ?? ''} onInput={event => update(index, effort, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} />
                    <span>{DOSE_LABELS[effort]}</span>
                  </label></td>
                }
                return <td key={field} data-label={label}><input data-grid-input data-field={field} type="number" step="any" min={0} aria-label={label}
                  value={row[field] ?? ''} onInput={event => update(index, field, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /></td>
              })}
              <td data-label="Notas" className="tr-exercise-note"><input data-grid-input data-field="note" value={row.note || ''} onInput={event => update(index, 'note', event.currentTarget.value)} onKeyDown={onFieldKeyDown} /></td>
            </tr>
            {variableRowId === row.id && <tr data-variable-detail={row.id} className="tr-variable-detail-row">
              <td colSpan={shownFields.length + 3}><VariableSets key={`${row.id}:${row.kind}`} row={row}
                onSave={saveVariableSets} onClose={() => setVariableRowId(null)} /></td>
            </tr>}
            </Fragment>
          })}
          <tr data-smart-row="true">
            <td data-label="Ejercicio" className="tr-smart-cell">
              <input ref={blankRef} data-grid-input data-field="name" value={query} placeholder="Escribe un ejercicio…"
                onFocus={() => { if (query.trim()) setClosed(false) }}
                onInput={event => { setQuery(event.currentTarget.value); setClosed(false); setActiveMatch(-1) }}
                onKeyDown={onSmartKeyDown} onPaste={onPaste} autoComplete="off" />
              <ExerciseAutocomplete exercises={catalogue} query={query} open={!!query.trim() && !closed} activeIndex={activeMatch} onActiveIndex={setActiveMatch}
                onSelect={addCatalogue} onFastSave={addFast} onComplete={addDetailed} />
            </td>
            {['sets', ...shownFields, 'note'].map(field => <td key={field} aria-hidden="true" />)}
          </tr>
        </tbody>
      </table>
    </div>
  )
}
