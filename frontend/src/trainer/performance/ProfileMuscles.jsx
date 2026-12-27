import { useMemo, useState } from 'react'
import BodyMap, { BodyMapLegend } from '../../components/BodyMap.jsx'
import { CATALOGUE, EXIDX, isBuiltinEx } from '../../lib/exercises.js'
import { fmtDateRange, fmtNum } from '../../lib/format.js'
import { t } from '../../lib/i18n.js'
import { loadOf, musclesOf, MUSCLE_MODEL, MUSCLE_NAME, rankOf } from '../../lib/muscles.js'
import { isWarmupRow } from '../../lib/workout-model.js'

const builtinById = new Map(CATALOGUE.map(ex => [String(ex.id), ex]))

function muscleProjection(workouts, customEx) {
  // Use only the athlete's authorized custom metadata or the public catalogue.
  // EXIDX also contains the signed-in coach's private custom exercises.
  const custom = new Map((customEx || []).map(ex => [String(ex.id), ex]))
  const mapped = []
  let total = 0, unknown = 0
  for (const workout of workouts) {
    for (const e of workout.entries || []) {
      if (e.skipped) continue
      const sets = (e.sets || []).filter(s => s?.done === true && !s.skipped && !isWarmupRow(s)).length
      if (!sets) continue
      total += sets
      const id = String(e.id)
      const src = custom.has(id) ? { ...custom.get(id), custom: true }
        : builtinById.get(id) || (isBuiltinEx(EXIDX[id]) ? EXIDX[id] : null)
      const weights = musclesOf(src)
      if (!Object.keys(weights).length) { unknown += sets; continue }
      // Reuse VANT's effective-set accumulator with a canonical snapshot so
      // the coach's local custom exercise index cannot override the source.
      mapped.push({ sets, ex: { muscleWeights: weights, mv: MUSCLE_MODEL } })
    }
  }
  return { load: loadOf(mapped), total, unknown }
}

export default function ProfileMuscles({ workouts = [], customEx = [], limited = false }) {
  const { load, total, unknown } = useMemo(() => muscleProjection(workouts, customEx), [workouts, customEx])
  const { worked } = rankOf(load)
  const [selected, setSelected] = useState(null)
  const active = selected || worked[0]
  const dates = workouts.map(w => w.d).filter(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)).sort()
  const toggle = muscle => setSelected(value => value === muscle ? null : muscle)
  const format = value => fmtNum(Math.round(value * 10) / 10)
  return <section className="tr-card tr-profile-module coach-muscle-card" data-profile-muscles>
    <header className="trainer-panel-heading"><h3>{t('Muscle balance')}</h3>
      {dates.length > 0 && <span className="trainer-team-note">{fmtDateRange(dates[0], dates.at(-1))}</span>}
    </header>
    <p className="trainer-team-note">{t('{0} loaded workouts', workouts.length)} · {t('Estimated effective sets')}</p>
    {worked.length ? <>
      <BodyMap className="tappable coach-body-map" load={load} selected={active} onMuscle={toggle} />
      <BodyMapLegend />
      <p className="coach-muscle-selected" data-selected-muscle aria-live="polite">
        <strong>{t(MUSCLE_NAME[active])}</strong><span>{t('{0} effective sets', format(load[active] || 0))}</span>
      </p>
      <div className="coach-muscle-rank" aria-label={t('Most worked muscles')}>
        {worked.slice(0, 4).map(muscle => <button type="button" key={muscle} data-muscle={muscle} onClick={() => toggle(muscle)}
          aria-pressed={active === muscle} aria-label={t(MUSCLE_NAME[muscle]) + ' · ' + t('{0} effective sets', format(load[muscle]))}>
          <span>{t(MUSCLE_NAME[muscle])}</span><strong>{format(load[muscle])}</strong>
          <i aria-hidden="true"><b style={{ width: `${load[muscle] / load[worked[0]] * 100}%` }} /></i>
        </button>)}
      </div>
    </> : <p className="trainer-team-note">{t('No mapped work sets in these workouts.')}</p>}
    {unknown > 0 && <p className="trainer-team-note">{t('{0} of {1} work sets without muscle mapping', unknown, total)}</p>}
    {limited && <p className="trainer-team-note">{t('Only loaded workouts are included.')}</p>}
    <p className="trainer-team-note">{t('Relative distribution, not a physiological measurement.')}</p>
  </section>
}
