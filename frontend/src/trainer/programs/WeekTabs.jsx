export default function WeekTabs({
  weeks,
  selectedId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  addDisabled = false,
  duplicateDisabled = false,
  deleteDisabled = false,
}) {
  return (
    <div className="tr-week-tabs">
      <div className="tr-week-tab-strip" role="tablist" aria-label="Semanas del programa">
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
      </div>
      <div className="tr-week-actions" aria-label="Acciones de semana">
        <button type="button" className="tr-week-add" data-action="add-week" disabled={addDisabled} onClick={onAdd}>
          + Añadir semana
        </button>
        <button type="button" className="tr-week-duplicate" data-action="duplicate-week" disabled={duplicateDisabled} onClick={onDuplicate}>
          Duplicar semana
        </button>
        <button type="button" className="tr-week-delete" data-action="delete-week" disabled={deleteDisabled} onClick={onDelete}>
          Eliminar semana
        </button>
      </div>
    </div>
  )
}
