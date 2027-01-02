import { t, useLang } from '../../lib/i18n.js'
import { searchExercises } from '../../lib/exercises.js'

const nameOf = exercise => exercise?.n || exercise?.name || ''

export function matchingExercises(exercises, query) {
  return query.trim() ? searchExercises(exercises, query.trim()).slice(0, 6) : []
}

export default function ExerciseAutocomplete({ exercises, query, open, activeIndex = -1, onActiveIndex, onSelect, onFastSave, onComplete }) {
  useLang()
  if (!open || !query.trim()) return null
  const matches = matchingExercises(exercises, query)

  return (
    <div className="tr-exercise-autocomplete" role="listbox" aria-label={t('Exercise suggestions')}>
      {matches.length ? matches.map((exercise, index) => (
        <button
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          key={exercise.id}
          onMouseDown={event => event.preventDefault()}
          onMouseEnter={() => onActiveIndex?.(index)}
          onClick={() => onSelect(exercise)}
        >
          <strong>{nameOf(exercise)}</strong>
          <span>{[exercise.bp, exercise.eq].filter(Boolean).map(value=>t(value)).join(' · ')}</span>
        </button>
      )) : (
        <div className="tr-custom-actions">
          <p>{t('“{0}” is not in the library.',query.trim())}</p>
          <button type="button" onMouseDown={event => event.preventDefault()} onClick={onFastSave}>{t('Save name only')}</button>
          <button type="button" onMouseDown={event => event.preventDefault()} onClick={onComplete}>{t('Complete exercise details')}</button>
        </div>
      )}
    </div>
  )
}
