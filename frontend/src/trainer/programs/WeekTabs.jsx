import { t } from '../../lib/i18n.js'
export default function WeekTabs({
  weeks,
  selectedId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
  canMoveBack,
  canMoveForward,
  addDisabled = false,
  duplicateDisabled = false,
  deleteDisabled = false,
}) {
  return (
    <div className="tr-week-tabs">
      <div className="tr-week-tab-strip" role="tablist" aria-label={t("Programme weeks")}>
        {weeks.map((week, index) => (
          <button
            key={week.id}
            type="button"
            role="tab"
            aria-selected={week.id === selectedId}
            className={week.id === selectedId ? 'active' : ''}
            onClick={() => onSelect(week.id)}
          >
            {t("Week {0}", week.number ?? index + 1)}
          </button>
        ))}
      </div>
      {onAdd && <div className="tr-week-actions" aria-label={t("Week actions")}>
        <button type="button" className="tr-week-add" data-action="add-week" disabled={addDisabled} onClick={onAdd}>
          {t("+ Add week")}
        </button>
        <button type="button" className="tr-week-duplicate" data-action="duplicate-week" disabled={duplicateDisabled} onClick={onDuplicate}>
          {t("Duplicate week")}
        </button>
        <button type="button" className="tr-week-delete" data-action="delete-week" disabled={deleteDisabled} onClick={onDelete}>
          {t("Delete week")}
        </button>
        {canMoveBack && <button type="button" onClick={() => onMove(-1)}>{t("Move week earlier")}</button>}
        {canMoveForward && <button type="button" onClick={() => onMove(1)}>{t("Move week later")}</button>}
      </div>}
    </div>
  )
}
