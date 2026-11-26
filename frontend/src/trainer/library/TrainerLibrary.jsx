import { useMemo, useState } from 'react'
import { BODYPARTS, allExercises, equipmentOf } from '../../lib/exercises.js'
import { t } from '../../lib/i18n.js'
import { customExSheet, deleteCustomEx } from '../../sheets.jsx'
import { useStore } from '../../store/useStore.js'
import { trainerLibraryResults } from './model.js'

const exerciseName = exercise => exercise?.n || exercise?.name || 'Ejercicio'

export default function TrainerLibrary() {
  const S = useStore(state => state.S)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  const [bodyPart, setBodyPart] = useState('')
  const [equipment, setEquipment] = useState('')
  const [shown, setShown] = useState(40)
  const safeCustom = useMemo(() => Array.isArray(S?.customEx) ? S.customEx.filter(exercise => exercise && exercise.id != null) : [], [S?.customEx])
  const sourcePool = useMemo(() => allExercises({ ...(S || {}), customEx: safeCustom }), [S, safeCustom])
  const equipmentOptions = useMemo(() => equipmentOf(sourcePool.filter(exercise => !bodyPart || exercise.bp === bodyPart)), [sourcePool, bodyPart])
  const filters = { query, source, bodyPart, equipment }
  const result = trainerLibraryResults(S, filters, shown)
  const rendered = result.own.length + result.catalogue.length

  const resetLimit = setter => value => { setter(value); setShown(40) }
  const createExercise = () => customExSheet(null, () => {}, query.trim())
  const editExercise = exercise => customExSheet(exercise, () => {})

  return <main className="tr-library">
    <header className="tr-library-heading">
      <div>
        <p className="tr-library-kicker">Biblioteca del entrenador</p>
        <h1>{t('Exercises')}</h1>
        <p>Reutiliza tus ejercicios en cualquier programa o busca en el catálogo de openGym.</p>
      </div>
      <button type="button" className="primary" data-action="new-exercise" onClick={createExercise}>Nuevo ejercicio</button>
    </header>

    <section className="tr-library-tools" aria-label="Filtros de ejercicios">
      <label className="tr-library-search">
        <span>{t('Search')}</span>
        <input data-field="library-query" value={query} placeholder="Nombre, músculo o equipo" onChange={event => resetLimit(setQuery)(event.target.value)} />
      </label>
      <div className="tr-library-sources" aria-label="Origen">
        {[
          ['all', t('All')],
          ['own', 'Mis ejercicios'],
          ['catalogue', 'Catálogo'],
        ].map(([value, label]) => <button key={value} type="button" data-source-filter={value} aria-pressed={source === value}
          className={source === value ? 'active' : ''} onClick={() => resetLimit(setSource)(value)}>{label}</button>)}
      </div>
      <label>
        <span>{t('Body part')}</span>
        <select data-field="library-body-part" value={bodyPart} onChange={event => resetLimit(setBodyPart)(event.target.value)}>
          <option value="">Todas las partes del cuerpo</option>
          {BODYPARTS.map(value => <option key={value} value={value}>{t(value)}</option>)}
        </select>
      </label>
      <label>
        <span>{t('Equipment')}</span>
        <select data-field="library-equipment" value={equipment} onChange={event => resetLimit(setEquipment)(event.target.value)}>
          <option value="">{t('All equipment')}</option>
          {equipmentOptions.map(value => <option key={value} value={value}>{t(value)}</option>)}
        </select>
      </label>
    </section>

    <div className="tr-library-count" role="status">{t('{0} results', result.total)}</div>
    {(source === 'all' || source === 'own') && <section className="tr-library-section" aria-labelledby="tr-own-exercises">
      <h2 id="tr-own-exercises">Mis ejercicios</h2>
      {result.own.length === 0 && <div className="tr-library-empty" data-empty-own>
        <strong>Aún no hay ejercicios personales</strong>
        <span>Crea aquí un ejercicio detallado o hazlo desde el constructor de programas.</span>
      </div>}
      <div className="tr-library-list">{result.own.map(exercise => <ExerciseRow key={exercise.id} exercise={exercise} source="own"
        onEdit={() => editExercise(exercise)} onDelete={() => deleteCustomEx(exercise)} />)}</div>
    </section>}

    {(source === 'all' || source === 'catalogue') && <section className="tr-library-section" aria-labelledby="tr-catalogue-exercises">
      <h2 id="tr-catalogue-exercises">{t('openGym catalogue')}</h2>
      {result.catalogue.length === 0 && <div className="tr-library-empty"><strong>No hay ejercicios del catálogo que coincidan</strong></div>}
      <div className="tr-library-list">{result.catalogue.map(exercise => <ExerciseRow key={exercise.id} exercise={exercise} source="catalogue" />)}</div>
    </section>}

    {rendered < result.total && <button type="button" className="tr-library-more" onClick={() => setShown(value => value + 40)}>{t('Show more')}</button>}
  </main>
}

function ExerciseRow({ exercise, source, onEdit, onDelete }) {
  return <article className="tr-library-row" data-library-exercise={exercise.id} data-source={source}>
    <div className="tr-library-row-main">
      <strong>{exerciseName(exercise)}</strong>
      <span>{[exercise.bp, exercise.eq].filter(Boolean).map(value => t(value)).join(' · ') || 'Sin detalles'}</span>
    </div>
    {source === 'own' && <div className="tr-library-row-actions">
      <button type="button" data-action="edit-exercise" onClick={onEdit}>{t('Edit')}</button>
      <button type="button" className="danger" data-action="delete-exercise" onClick={onDelete}>{t('Delete')}</button>
    </div>}
  </article>
}
