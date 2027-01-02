import { CIRCUIT_FORMATS } from '../../../../api/trainers/circuit-formats.js'
import { t, useLang } from '../../lib/i18n.js'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { uid } from '../../lib/format.js'
import { exercisePicker } from '../../sheets.jsx'
import Icon from '../../components/Icon.jsx'
import { Segmented } from '../../components/ui.jsx'
import { useUI } from '../../store/useUI.js'
import ApprovedAlternatives from './ApprovedAlternatives.jsx'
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
    if (!row.group || counts.get(row.group) > 1 || row.groupKind === 'circuit') return row
    return ungroup(row)
  })
}

const ungroup = ({ group: _group, groupKind: _kind, circuitRounds, circuitRestSec, circuitRestUnit, circuitName, circuitFormat, circuitEverySec, circuitIntervalCount, ...row }) => row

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

export default function ExerciseGrid({ exercises, catalogue, onChange, onCreateReusable, onOpenExercise, focusOnMount = false }) {
  const langVersion = useLang()
  const [layout, setLayout] = useState('fields')
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState(false)
  const [activeMatch, setActiveMatch] = useState(-1)
  const [focusBlank, setFocusBlank] = useState(focusOnMount)
  const [selected, setSelected] = useState(() => new Set())
  const [variableRowId, setVariableRowId] = useState(null)
  const [openCircuit, setOpenCircuit] = useState(null)
  const gridRef = useRef(null)
  const blankRef = useRef(null)
  const catalogueActions = useRef(null)
  const pressRef = useRef(null)
  const sweepRef = useRef(false)
  const dragRef = useRef(null)
  const clipboardRef = useRef([])
  const selectedRef = useRef(selected)
  const suppressClickRef = useRef(false)
  const matches = useMemo(() => matchingExercises(catalogue, query), [catalogue, query])
  const groupLabels = useMemo(() => exerciseGroupLabels(exercises), [exercises, langVersion])
  const catalogueById = useMemo(() => new Map((catalogue || []).map(exercise => [String(exercise.id), exercise])), [catalogue])
  const rows = exercises.map(row => ({ ...row, kind: exerciseKind(row, catalogueById.get(row.exerciseId)) }))
  const circuits = new Map()
  rows.forEach((row, index) => {
    if (row.groupKind !== 'circuit' || !row.group) return
    if (!circuits.has(row.group)) circuits.set(row.group, { first: index, last: index, count: 0, tone: circuits.size, rounds: 1 })
    const circuit = circuits.get(row.group)
    circuit.last = index
    circuit.count++
    circuit.rounds = Math.max(circuit.rounds, row.variableSets?.length || row.sets || 1)
    for (const key of ['circuitRounds', 'circuitName', 'circuitRestSec', 'circuitRestUnit', 'circuitFormat', 'circuitEverySec', 'circuitIntervalCount']) {
      if (circuit[key] == null && row[key] != null) circuit[key] = row[key]
    }
    if (row.id === variableRowId) circuit.variableRow = row
  })

  useEffect(() => {
    if (!variableRowId && !openCircuit) return
    const dismiss = event => {
      const target = event.target
      if (target.closest?.('[data-exercise-layout]') === gridRef.current?.previousElementSibling) return
      if (!gridRef.current?.contains(target) || ![
        target.closest?.('[data-exercise-row]')?.dataset.exerciseRow === variableRowId,
        target.closest?.('[data-variable-detail]')?.dataset.variableDetail === variableRowId,
        target.closest?.('[data-circuit-group]')?.dataset.circuitGroup === openCircuit,
      ].some(Boolean)) {
        setVariableRowId(null)
        setOpenCircuit(null)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('click', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('click', dismiss, true)
    }
  }, [variableRowId, openCircuit])

  const toggleVariable = id => { setOpenCircuit(null); setVariableRowId(current => current === id ? null : id) }
  const toggleCircuit = id => { setVariableRowId(null); setOpenCircuit(current => current === id ? null : id) }
  const updateCircuit = (id, patch) => {
    const circuit = circuits.get(id)
    if (!circuit) return
    onChange(exercises.map(row => row.group === id && row.groupKind === 'circuit'
      ? { ...row, circuitRounds: circuit.circuitRounds ?? circuit.rounds, circuitRestSec: circuit.circuitRestSec ?? 0, ...patch }
      : row))
  }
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
  const gridWidth = 420 + 80 + 160 + shownFields.reduce((sum, field) => sum + fieldWidths[field], 0)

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
  const replaceCatalogue = (id, exercise) => {
    const index = exercises.findIndex(row => row.id === id)
    if (index < 0) return
    // Replace catalogue metadata while keeping the prescription and group for this slot.
    const { pending, personal, muscle, equipment, video, ...slot } = exercises[index]
    editRow(index, () => ({ ...slot, ...trainerProgrammeRow(exercise, id), kind: rows[index].kind }))
  }
  const setAlternatives = (id, approvedAlternatives) => {
    const index = exercises.findIndex(row => row.id === id)
    if (index >= 0) editRow(index, row => ({ ...row, approvedAlternatives }))
  }
  useLayoutEffect(() => {
    catalogueActions.current = { addCatalogue, replaceCatalogue, setAlternatives }
    return () => { catalogueActions.current = null }
  })
  const editAlternatives = () => {
    const row = rows.find(item => selected.has(item.id))
    if (!row) return
    useUI.getState().openSheet(close => <ApprovedAlternatives row={row} close={close}
      onSave={ids => catalogueActions.current?.setAlternatives(row.id, ids)} />)
  }
  const browseCatalogue = row => {
    const picker = exercisePicker(exercise => {
      picker.close()
      if (row) catalogueActions.current?.replaceCatalogue(row.id, exercise)
      else catalogueActions.current?.addCatalogue(exercise)
    }, {
      title: row ? t('Find alternatives') : t('Search the library'),
      initialQuery: row ? '' : query.trim(),
      actionIcon: row ? 'swap' : 'plus',
      like: row?.exerciseId,
      allEquipment: true,
    })
  }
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
    if (selected.size < (kind === 'circuit' ? 1 : 2)) return
    const group = `sg-${uid()}`
    const selectedRows = rows.filter(row => selected.has(row.id))
    const circuitRounds = Math.max(...selectedRows.map(row => row.variableSets?.length || row.sets || 1))
    const picked = selectedRows.map(row => ({ ...ungroup(row), group, ...(kind === 'circuit' ? { groupKind: kind, circuitRounds, circuitRestSec: 0 } : {}) }))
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
    <div className="tr-exercise-workspace">
      <div className="tr-exercise-layout" data-exercise-layout>
        <Segmented of={t('Exercise layout')} value={layout} onChange={setLayout}
          options={[{ value: 'fields', label: t('Exercise fields') }, { value: 'table', label: t('Spreadsheet') }]} />
      </div>
      <div ref={gridRef} className="tr-exercise-grid" data-layout={layout} role="region" aria-label={t('Exercise spreadsheet')} tabIndex={0} data-grid-navigation onKeyDownCapture={onGridKeyDown}>
        {selected.size > 0 && <div className="tr-selection-toolbar" role="toolbar" aria-label={t('Selected exercise actions')}>
          <strong>{selected.size===1?t('{0} selected exercise',1):t('{0} selected',selected.size)}</strong>
          <button type="button" data-action="copy-exercises" onClick={copySelected}>{t('Copy exercises')}</button>
          <button type="button" data-action="delete-exercises" className="danger" onClick={deleteSelected}>{t('Delete')}</button>
          <button type="button" data-action="group-exercises" disabled={selected.size < 2} onClick={() => groupSelected('superset')}>{t('Create superset')}</button>
          <button type="button" data-action="create-circuit" disabled={selected.size < 1} onClick={() => groupSelected('circuit')}>{t('Create circuit')}</button>
          <button type="button" data-action="variable-sets" disabled={selected.size !== 1} onClick={() => { setOpenCircuit(null); setVariableRowId([...selected][0]) }}>{t('Variable sets')}</button>
          <button type="button" data-action="approved-alternatives" disabled={selected.size !== 1} onClick={editAlternatives}>{t('Alternatives for athlete')}</button>
          <button type="button" data-action="ungroup-exercises" onClick={ungroupSelected}>{rows.some(row => selected.has(row.id) && row.groupKind === 'circuit') ? t('Ungroup') : t('Remove superset')}</button>
          <button type="button" data-action="clear-selection" onClick={clearSelection}>{t('Cancel')}</button>
        </div>}
        <table role="table" className="tr-dose-table" style={{ '--tr-dose-width': `${gridWidth}px` }}>
          <colgroup><col className="tr-col-exercise" /><col className="tr-col-sets" />
            {shownFields.map(field => <col key={field} className={`tr-col-${field}`} />)}<col className="tr-col-notes" /></colgroup>
          <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">{t('Exercise')}</th><th role="columnheader" scope="col">{t('Sets')}</th>{shownFields.map(field => <th role="columnheader" scope="col" key={field} className={field === 'dose' ? 'tr-dose-column' : undefined}>{t(DOSE_LABELS[field])}</th>)}<th role="columnheader" scope="col">{t('Notes')}</th></tr></thead>
          <tbody role="rowgroup">
            {rows.map((row, index) => {
              const hasVariables = !!(row.variableBlocks?.length || row.variableSets?.length)
              const circuit = row.groupKind === 'circuit' ? circuits.get(row.group) : null
              const circuitLabel = circuit && (circuit.circuitName || groupLabels.get(row.id) || t('Circuit'))
              const contiguous = circuit && circuit.last - circuit.first + 1 === circuit.count
              const variable = circuit ? (index === circuit.last ? circuit.variableRow : null) : variableRowId === row.id ? row : null
              const circuitStyle = circuit ? { '--tr-circuit': `hsl(${(245 + circuit.tone * 137.508) % 360} 64% 53%)` } : undefined
              return <Fragment key={row.id}>
              <tr role="row" data-exercise-row={row.id} data-selected={selected.has(row.id) || undefined} aria-selected={selected.has(row.id)}
                data-circuit={circuit ? true : undefined} data-circuit-group={circuit ? row.group : undefined} style={circuitStyle}
                draggable={selected.has(row.id)}
                onDragStart={event => dragStart(event, row.id)} onDragEnd={() => { dragRef.current = null }}
                onDragOver={event => event.preventDefault()}
                onDrop={event => drop(event, row.id)}
                onClick={event => {
                  if (event.target.closest('button,input,select,textarea,a')) return
                  if (hasVariables) toggleVariable(row.id)
                  else if (circuit) toggleCircuit(row.group)
                }}
                onPointerDown={event => pointerDown(event, row.id)} onPointerMove={pointerMove} onPointerEnter={() => pointerEnter(row.id)} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
                <td role="cell" data-label={t('Exercise')} className="tr-exercise-name-cell">
                  <div className="tr-exercise-name-line">
                    <button type="button" role="checkbox" className="tr-row-select" data-action="select-exercise" aria-label={t('Select {0}', row.name || t('exercise'))} aria-checked={selected.has(row.id)}
                      onClick={() => {
                        if (suppressClickRef.current) { suppressClickRef.current = false; return }
                        toggleSelected(row.id)
                      }}>{selected.has(row.id) ? '✓' : ''}</button>
                    {circuit ? <button type="button" className="tr-group-badge tr-circuit-badge" title={circuitLabel}
                      aria-expanded={openCircuit === row.group} onClick={() => toggleCircuit(row.group)}>{groupLabels.get(row.id) || t('Circuit')}{circuit.circuitFormat && ' · ' + t(CIRCUIT_FORMATS[circuit.circuitFormat])}</button>
                      : groupLabels.has(row.id) && <span className="tr-group-badge">{groupLabels.get(row.id)}</span>}
                    {hasVariables && <button type="button" className="tr-variable-link" aria-label={row.name ? t('Variable sets · {0}',row.name) : t('Variable sets')}
                      aria-expanded={variableRowId === row.id} onClick={() => toggleVariable(row.id)}>SV</button>}
                    <input data-grid-input data-field="name" aria-label={t('Exercise name')} value={row.name || ''} onInput={event => update(index, 'name', event.currentTarget.value)} onKeyDown={onFieldKeyDown} />
                    {row.pending && <span className="tr-pending-badge">{t('Exercise details pending')}</span>}
                    {videoOf(row) && <button type="button" className="tr-grid-icon" aria-label={t('Play {0}',row.name || t('exercise'))}
                      onClick={() => onOpenExercise?.(catalogueById.get(row.exerciseId) || { id: row.exerciseId || row.id, n: row.name, gif: row.video, custom: true })}><Icon name="play" /></button>}
                    <button type="button" className="tr-grid-icon" title={t('Find alternatives')} aria-label={t('Find alternatives for {0}',row.name || t('this exercise'))}
                      aria-haspopup="dialog" onClick={() => browseCatalogue(row)}><Icon name="swap" /></button>
                    <select className="tr-kind-select" data-field="kind" aria-label={row.name ? t('Exercise type · {0}',row.name) : t('Exercise type')} value={row.kind}
                      onChange={event => editRow(index, current => withExerciseKind(current, event.target.value))}>
                      {Object.entries(EXERCISE_KINDS).map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}
                    </select>
                  </div>
                </td>
                {['sets', ...shownFields].map(field => {
                  const label = t(DOSE_LABELS[field])
                  const active = field === 'sets' || field === 'dose'
                    || (field === 'sprintGoal' && row.kind === 'sprint')
                    || (field === 'effort' && (doseFields(row.kind).includes('rir') || doseFields(row.kind).includes('rpe')))
                    || doseFields(row.kind).includes(field)
                  if (!active) return <td role="cell" key={field} data-inactive="true" aria-hidden="true" />
                  if (field === 'sets' && circuit) {
                    if (contiguous && index !== circuit.first) return null
                    return <td role="cell" key={field} data-label={t('Circuit rounds')} rowSpan={contiguous ? circuit.count : 1}>
                      <input data-grid-input data-field="circuitRounds" type="number" min="1" max="20" aria-label={t('Rounds · {0}',circuitLabel)}
                        value={circuit.circuitRounds ?? circuit.rounds} onFocus={event => event.target.select()}
                        onInput={event => { if (event.target.value) updateCircuit(row.group, { circuitRounds: Math.max(1, Math.min(20, Math.round(Number(event.target.value)))) }) }}
                        onKeyDown={onFieldKeyDown} />
                    </td>
                  }
                  if (field === 'sets' && hasVariables) return <td role="cell" key={field} data-label={label}>{row.variableSets?.length ?? row.sets}</td>
                  if (field === 'restSec' && circuit?.circuitRestSec != null) return <td role="cell" key={field} data-label={label} />
                  if (field === 'dose') return <td role="cell" key={field} data-label={label} className="tr-dose-column">
                    <AdaptiveDoseCell row={row} onUpdate={(key, value) => update(index, key, value)}
                      onReplace={next => editRow(index, () => next)} onKeyDown={onFieldKeyDown} />
                  </td>
                  if (field === 'restSec') return <td role="cell" key={field} data-label={label}><UnitValueInput mode="time" value={row.restSec}
                    unit={row.restDisplayUnit || 's'} label={t('Rest')} field="restSec" unitField="restDisplayUnit" onKeyDown={onFieldKeyDown}
                    onCommit={(restSec, restDisplayUnit) => editRow(index, current => ({ ...current, restSec, restDisplayUnit }))}
                    onUnitChange={restDisplayUnit => update(index, 'restDisplayUnit', restDisplayUnit)} /></td>
                  if (field === 'sprintGoal') return <td role="cell" key={field} data-label={label}><div className="tr-sprint-goal">
                    <label title={t('Intensity')}><input data-grid-input data-field="intensityPct" type="number" min="0" max="100" step="any"
                      aria-label={t('Intensity (%)')} value={row.intensityPct ?? ''} placeholder="90"
                      onInput={event => update(index, 'intensityPct', event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /><span>{t('% int.')}</span></label>
                    <label title={t('Velocity loss')}><input data-grid-input data-field="velocityLossPct" type="number" min="0" max="100" step="any"
                      aria-label={t('Velocity loss (%)')} value={row.velocityLossPct ?? ''} placeholder="10"
                      onInput={event => update(index, 'velocityLossPct', event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /><span>{t('% loss')}</span></label>
                  </div></td>
                  if (field === 'effort') {
                    const effort = doseFields(row.kind).includes('rir') ? 'rir' : 'rpe'
                    return <td role="cell" key={field} data-label={label}><label className="tr-effort-control">
                      <input data-grid-input data-field={effort} type="number" min="0" max="10" step="any" aria-label={t(DOSE_LABELS[effort])}
                        value={row[effort] ?? ''} onInput={event => update(index, effort, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} />
                      <span>{t(DOSE_LABELS[effort])}</span>
                    </label></td>
                  }
                  return <td role="cell" key={field} data-label={label}><input data-grid-input data-field={field} type="number" step="any" min={0} aria-label={label}
                    value={row[field] ?? ''} onInput={event => update(index, field, event.currentTarget.value === '' ? null : Number(event.currentTarget.value))} onKeyDown={onFieldKeyDown} /></td>
                })}
                <td role="cell" data-label={t('Notes')} className="tr-exercise-note">
                  <div className="tr-exercise-note-line">
                    <input data-grid-input data-field="note" aria-label={t('Notes')} value={row.note || ''}
                      onInput={event => update(index, 'note', event.currentTarget.value)} onKeyDown={onFieldKeyDown} />
                    {['sprint', 'running'].includes(row.kind) && <button type="button" className="tr-grid-icon tr-track-rep-time"
                      aria-label={t('Time per rep')} title={t('Time per rep')} aria-pressed={!!row.trackRepTime}
                      onClick={() => update(index, 'trackRepTime', !row.trackRepTime)}><Icon name="stopwatch" /></button>}
                  </div>
                </td>
              </tr>
              {circuit && index === circuit.last && openCircuit === row.group && <tr role="row" data-circuit="true" data-circuit-group={row.group} style={circuitStyle}>
                <td role="cell" colSpan={shownFields.length + 3} className="tr-circuit-detail">
                  <label>{t('Circuit name')} <input value={circuit.circuitName || ''} placeholder={groupLabels.get(row.id)} maxLength={80}
                    onInput={event => updateCircuit(row.group, { circuitName: event.target.value })} /></label>
                  <label>{t('Circuit format')}
                    <select aria-label={t('Circuit format')} value={circuit.circuitFormat || ''} onChange={event => updateCircuit(row.group, event.target.value === 'emom' ? { circuitFormat: 'emom', circuitEverySec: circuit.circuitEverySec ?? 60, circuitIntervalCount: circuit.circuitIntervalCount ?? 10 } : { circuitFormat: event.target.value || undefined, circuitEverySec: undefined, circuitIntervalCount: undefined })}>
                      <option value="">{t('No format')}</option>
                      {Object.entries(CIRCUIT_FORMATS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                    </select>
                  </label>
                  {circuit.circuitFormat === 'emom' ? <>
                    <label>{t('Interval (seconds)')}<input type="number" min="10" max="600" aria-label={t('EMOM interval in seconds')} value={circuit.circuitEverySec ?? 60} onChange={event => updateCircuit(row.group, { circuitEverySec: Math.max(10, Math.min(600, Math.round(Number(event.target.value) || 10))), circuitIntervalCount: circuit.circuitIntervalCount ?? 10 })} /></label>
                    <label>{t('Number of intervals')}<input type="number" min="1" max="20" aria-label={t('EMOM interval count')} value={circuit.circuitIntervalCount ?? 10} onChange={event => updateCircuit(row.group, { circuitEverySec: circuit.circuitEverySec ?? 60, circuitIntervalCount: Math.max(1, Math.min(20, Math.round(Number(event.target.value) || 1))) })} /></label>
                  </> : <div><span>{t('Rest between rounds')}</span><UnitValueInput mode="time" field="circuitRestSec" value={circuit.circuitRestSec}
                    unit={circuit.circuitRestUnit || 's'} label={t('Rest between rounds')}
                    onCommit={(circuitRestSec, circuitRestUnit) => updateCircuit(row.group, { circuitRestSec: Math.min(3600, Math.round(circuitRestSec ?? 0)), circuitRestUnit })}
                    onUnitChange={circuitRestUnit => updateCircuit(row.group, { circuitRestUnit })} /></div>}
                </td>
              </tr>}
              {variable && <tr role="row" data-variable-detail={variable.id} className="tr-variable-detail-row">
                <td role="cell" colSpan={shownFields.length + 3}><VariableSets key={`${variable.id}:${variable.kind}`} row={variable}
                  onSave={saveVariableSets} onClose={() => setVariableRowId(null)} /></td>
              </tr>}
              </Fragment>
            })}
            <tr role="row" data-smart-row="true">
              <td role="cell" data-label={t('Exercise')}>
                <div className="tr-exercise-add-line">
                  <input ref={blankRef} data-grid-input data-field="name" value={query} placeholder={t('Type an exercise…')}
                    onFocus={() => { if (query.trim()) setClosed(false) }}
                    onInput={event => { setQuery(event.currentTarget.value); setClosed(false); setActiveMatch(-1) }}
                    onKeyDown={onSmartKeyDown} onPaste={onPaste} autoComplete="off" />
                  <button type="button" className="tr-catalogue-button" aria-haspopup="dialog" onClick={() => browseCatalogue()}>
                    <Icon name="magnifier" />{t('Search the library')}
                  </button>
                </div>
              </td>
              {['sets', ...shownFields, 'note'].map(field => <td role="cell" key={field} aria-hidden="true" />)}
            </tr>
          </tbody>
        </table>
        <ExerciseAutocomplete exercises={catalogue} query={query} open={!!query.trim() && !closed} activeIndex={activeMatch} onActiveIndex={setActiveMatch}
          onSelect={addCatalogue} onFastSave={addFast} onComplete={addDetailed} />
      </div>
    </div>
  )
}
