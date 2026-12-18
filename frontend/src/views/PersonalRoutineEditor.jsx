import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { Button, NumberField } from '../components/ui.jsx'
import { exOr } from '../lib/exercises.js'
import { uid } from '../lib/format.js'
import { speedUnitOf } from '../lib/speed.js'
import { exerciseNameFor, t } from '../lib/i18n.js'
import { cleanupSg, exLine, isPerSide, modeOf, moveRoutineEntry, pickedExerciseConfig } from '../lib/history.js'
import { cleanRpe } from '../lib/programmes.js'
import { exUnitOf, shownWeight, storedWeight } from '../lib/ex-unit.js'
import { deleteRoutine } from '../lib/routines.js'
import { isAssignedRoutine, usesPersonalRoutineDraft } from '../lib/supervised.js'
import { confirmSheet, exConfigSheet, exercisePicker } from '../sheets.jsx'

const editable = row => row && !isAssignedRoutine(row)
const content = row => {
  if (!row) return null
  const { _ts, _f, _u, ...data } = row
  return JSON.stringify(data)
}

export default function PersonalRoutineEditor({ id }) {
  const nav = useNavigate()
  const userId = useStore(s => s.user?.id)
  const S = useStore(s => s.S)
  const current = S.routines.find(row => row.id === id)
  const creating = !current && id === 'new'
  const original = useRef(current)
  const [draft, setDraft] = useState(() => editable(current) ? structuredClone(current)
    : { id: uid(), name: '', ex: [] })
  const [error, setError] = useState('')
  const back = () => nav('/plan', { state: { personal: true } })
  const changed = creating ? !!(draft.name || draft.ex.length) : content(draft) !== content(original.current)
  const leave = () => changed ? confirmSheet({
    title: t('Discard routine changes?'), confirmText: t('Discard'), danger: true, onConfirm: back,
  }) : back()
  const liveStore = () => {
    const store = useStore.getState()
    if (store.user?.id === userId && usesPersonalRoutineDraft(store)) return store
    return null
  }
  const save = async (event, full = false) => {
    event?.preventDefault()
    const store = liveStore()
    const latest = store?.S.routines.find(row => row.id === id)
    if (!store || (!creating && (!editable(latest) || content(latest) !== content(original.current)))) {
      setError(t('This routine changed on another device. Your draft is still here.'))
      return
    }
    const name = draft.name.trim()
    if (!name || !draft.ex.length) return
    const value = { ...structuredClone(draft), name }
    store.update(state => {
      const at = state.routines.findIndex(row => row.id === draft.id)
      if (creating) { if (at === -1) state.routines.push(value) }
      else if (at >= 0 && editable(state.routines[at])) state.routines[at] = value
    })
    if (content(useStore.getState().S.routines.find(row => row.id === draft.id)) !== content(value)) {
      setError(t('This routine changed on another device. Your draft is still here.'))
      return
    }
    await store.saveNow()
    useUI.getState().toast(t('Routine changes applied'))
    if (full) nav('/plan/r/' + encodeURIComponent(draft.id) + '?editor=full', { replace: true })
    else back()
  }
  const fullEditor = () => {
    if (!changed && !creating) return nav('/plan/r/' + encodeURIComponent(id) + '?editor=full')
    confirmSheet({ title: t('Apply changes and open full editor?'),
      confirmText: t('Apply and open'), onConfirm: () => save(null, true) })
  }
  const remove = () => confirmSheet({
    title: t('Delete routine?'), message: t('Your completed workouts will stay in history.'),
    confirmText: t('Delete'), danger: true, onConfirm: () => {
      const store = liveStore()
      const latest = store?.S.routines.find(row => row.id === id)
      if (!editable(latest) || content(latest) !== content(original.current)) {
        setError(t('This routine changed on another device. Your draft is still here.'))
        return
      }
      store.update(state => deleteRoutine(state, id))
      useUI.getState().toast(t('Routine deleted'))
      back()
    }
  })
  if ((!creating && !editable(current)) || (creating && original.current)) return <div className="narrow">
    <p>{t('This routine is unavailable.')}</p><Button onClick={back}>{t('Back to plan')}</Button>
  </div>
  const exercises = fn => setDraft(previous => {
    const ex = fn(structuredClone(previous.ex))
    return { ...previous, ex }
  })
  const patch = (i, fn) => exercises(ex => { fn(ex[i]); return ex })
  const add = () => exercisePicker(null, { onConfirmSelection: chosen =>
    exercises(ex => [...ex, ...chosen.map(item => ({ id: item.id, ...pickedExerciseConfig(item.id, undefined, useStore.getState().S) }))])
  })

  return <main className="narrow">
    <div className="hdr"><h1>{creating ? t('New routine') : t('Edit routine')}</h1></div>
    <Button variant="ghost" size="sm" onClick={fullEditor} disabled={(creating || changed) && (!draft.name.trim() || !draft.ex.length)}>
      {t('Open full editor')}
    </Button>
    <form onSubmit={save}>
      <label htmlFor="personal-routine-name">{t('Routine name')}</label>
      <input className="input" id="personal-routine-name" value={draft.name} maxLength={100} required
        onChange={e => { const name = e.target.value; setDraft(value => ({ ...value, name })) }} />
      <div className="row between" style={{ marginBlock: 10 }}>
        <h2>{t('Exercises')}</h2><Button type="button" variant="tinted" icon="plus" onClick={add}>{t('Add exercise')}</Button>
      </div>
      <ol className="list" style={{ paddingInlineStart: 20 }}>
        {draft.ex.map((slot, i) => {
          const mode = modeOf(slot)
          const structured = slot.pyramid?.length > 0 || slot.prescribedSets?.length > 0 ||
            draft.ex.some(row => slot.sg && row.sg === slot.sg && row.sgCircuit)
          const unit = exUnitOf(S, slot.id)
          const field = (label, value, onChange, decimal = false) =>
            <label className="small">{label}<NumberField className="input" value={value} aria-label={label}
              onChange={onChange} decimal={decimal} /></label>
          return <li key={i} style={{ marginBlock: 10 }}>
            <strong>{exerciseNameFor(exOr(slot.id))}</strong>
            <p className="small muted">{exLine(slot, S.unit, speedUnitOf(S))}</p>
            {structured ? <p className="small muted">{t('Edit this pyramid or circuit in the full editor.')}</p> :
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBlock: 8 }}>
                {field(t('Sets'), slot.sets ?? 1, n => patch(i, item => { item.sets = Math.max(1, Math.min(99, Math.round(n))) }))}
                {mode === 'reps' && field(t('Reps'), slot.reps ?? 10, n => patch(i, item => {
                  const step = isPerSide(item) ? 2 : 1
                  item.reps = Math.max(step, Math.ceil(n / step) * step)
                  if (item.repsMin > item.reps) item.repsMin = item.reps
                }))}
                {mode !== 'cardio' && field(t('Load ({0})', unit), shownWeight(S, slot.id, slot.weight ?? 0),
                  n => patch(i, item => { item.weight = storedWeight(S, item.id, Math.max(0, n)) }), true)}
                {mode === 'reps' && <label className="small">{t('Target RPE (6–10)')}
                  <select className="input" aria-label={t('Target RPE (6–10)')} value={slot.targetRpe ?? ''} onChange={event => {
                    const rpe = cleanRpe(Number(event.target.value))
                    patch(i, item => { if (rpe == null) delete item.targetRpe; else item.targetRpe = rpe })
                  }}>
                    <option value="">{t('No target')}</option>
                    {[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>}
              </div>}
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <Button type="button" size="sm" variant="ghost" onClick={() =>
                exConfigSheet(exOr(slot.id), slot, next => exercises(ex => {
                  ex[i] = { ...ex[i], ...next }; return ex
                }), null, draft, null, null, t('Apply changes'), { backups: true })}>{t('Edit')}</Button>
              <Button type="button" size="sm" variant="ghost" aria-label={t('Move up')} disabled={i === 0}
                onClick={() => exercises(ex => moveRoutineEntry(ex, i, -1) || ex)}>↑</Button>
              <Button type="button" size="sm" variant="ghost" aria-label={t('Move down')} disabled={i === draft.ex.length - 1}
                onClick={() => exercises(ex => moveRoutineEntry(ex, i, 1) || ex)}>↓</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => exercises(ex => {
                ex.splice(i, 1); cleanupSg(ex); return ex
            })}>{t('Remove')}</Button>
          </div>
        </li>
        })}
      </ol>
      {error && <p role="alert">{error}</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button type="submit" variant="primary" disabled={!draft.name.trim() || !draft.ex.length || !changed}>{t('Apply changes')}</Button>
        <Button type="button" variant="ghost" onClick={leave}>{t('Back to plan')}</Button>
      </div>
    </form>
    {!creating && <Button variant="ghost" onClick={remove} style={{ marginTop: 18 }}>{t('Delete routine')}</Button>}
  </main>
}
