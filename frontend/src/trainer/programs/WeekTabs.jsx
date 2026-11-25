export default function WeekTabs({ weeks, selectedId, onSelect, onAdd, onDuplicate, addDisabled = false }) {
  return (
    <div className="tr-week-tabs" role="tablist" aria-label="Semanas del programa">
      {weeks.map((week, index) => (
        <button
          key={week.id}
          type="button"
          role="tab"
          aria-selected={week.id === selectedId}
          className={week.id === selectedId ? 'active' : ''}
          onClick={() => onSelect(week.id)}
        >
          Semana {index + 1}
        </button>
      ))}
      <button type="button" className="tr-week-add" data-action="add-week" disabled={addDisabled} onClick={onAdd}>
        + Añadir semana
      </button>
      <button type="button" className="tr-week-duplicate" data-action="duplicate-week" onClick={onDuplicate}>
        Duplicar semana
      </button>
    </div>
  )
}
