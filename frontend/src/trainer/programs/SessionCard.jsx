import { t } from '../../lib/i18n.js'
import ExerciseGrid from './ExerciseGrid.jsx'
import DraftLabel from './DraftLabel.jsx'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function SessionCard({ session, expanded, catalogue, onToggle, onChange, onDelete, onCreateReusable, onOpenExercise, onDuplicate, onMove, canMoveUp, canMoveDown, scheduleFields, focusExerciseOnMount, orderKey, orderHover, orderControls, orderLocked = false }) {
  const edit = fields => { if (!orderLocked) onChange({ ...session, ...fields }) }
  return (
    <article className={'tr-session-card' + (expanded ? ' expanded' : '')} data-session-id={session.id} data-session-order-key={orderKey} style={orderHover ? {borderColor:'var(--acc)'} : undefined}>
      <header className="tr-session-header">
        {orderControls}
        <button type="button" className="tr-session-toggle" aria-expanded={expanded} onClick={onToggle}>
          <span className="tr-session-title">{session.name || t("Day {0} {1}", session.weekday, session.slot)}</span>
          <span>{expanded ? '−' : '+'}</span>
        </button>
        {onDelete && !orderLocked && <button type="button" className="tr-session-delete" data-action="delete-session" aria-label={t("Delete session {0}", session.name)} onClick={onDelete}>
          {scheduleFields ? t("Delete session") : t("Delete")}
        </button>}
      </header>
      {expanded && <div inert={orderLocked || undefined} style={{display:'contents'}}>
        <div className="tr-session-settings">
          <label>{t("Name")}<DraftLabel data-field="session-name" value={session.name} maxLength={80} onSave={name => edit({ name })} /></label>
          {scheduleFields ?? <>
          <label>{t("Day")}<select data-field="weekday" value={session.weekday} onChange={event => edit({ weekday: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 0].map(day => <option key={day} value={day}>{t(DAYS[day])}</option>)}
          </select></label>
          <label>{t("Time slot")}<select data-field="slot" value={session.slot} onChange={event => edit({ slot: event.target.value })}>
            <option value="AM">AM</option><option value="PM">PM</option><option value="custom">{t("Custom")}</option>
          </select></label>
          {session.slot === 'custom' && <label>{t("Time slot name")}<DraftLabel value={session.slotLabel || ''} maxLength={40}
            onSave={slotLabel => edit({ slotLabel })} /></label>}
          </>}
          <div className="tr-session-tools">
            <button type="button" className="tr-readiness-toggle" aria-pressed={session.allowReadinessAdaptation === true}
              title={t("If the check-in indicates fatigue, allow a lighter option for this session.")}
              onClick={() => edit({ allowReadinessAdaptation: !session.allowReadinessAdaptation })}>{t("Readiness adjustment:")} {session.allowReadinessAdaptation === true ? t("✓ Enabled") : t("Disabled")}</button>
            {onDuplicate && <button type="button" onClick={onDuplicate}>{t("Duplicate session")}</button>}
            {canMoveUp && <button type="button" onClick={() => onMove(-1)}>{t("Move session up")}</button>}
            {canMoveDown && <button type="button" onClick={() => onMove(1)}>{t("Move session down")}</button>}
          </div>
        </div>
        <ExerciseGrid exercises={session.exercises || []} catalogue={catalogue} onChange={rows => edit({ exercises: rows })}
          onCreateReusable={onCreateReusable} onOpenExercise={onOpenExercise} focusOnMount={focusExerciseOnMount} />
      </div>}
    </article>
  )
}
