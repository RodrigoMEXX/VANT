import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'

export default function WorkoutStorageWarning({ row }) {
  const status = useStore(s => s.workoutStorage)
  const copies = useStore(s => s.workoutRecoveryCopies)
  if (!status) return null
  const store = useStore.getState
  const messages = {
    pending: 'Saving a recovery copy. Keep VANT open.',
    backup: 'Workout draft backed up on this device. Retry storage before finishing.',
    failed: 'Workout changes could not be saved. Keep VANT open and retry or export a copy.',
    conflict: 'A workout recovery copy could not be restored safely. Export it before proceeding.',
  }
  const download = index => {
    const blob = new Blob([JSON.stringify(store().exportWorkoutRecovery(index), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'vant-workout-recovery.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <aside role="alert" className="conn-bar bad">
    <div className="conn-row" ref={row}>
      <div className="conn" style={{ flexWrap: 'wrap' }}>
      <span className="conn-t">{t(messages[status])}</span>
      {status !== 'conflict' && <button type="button" className="conn-a" onClick={() => store().retryWorkoutStorage()}>{t('Retry')}</button>}
      {Array.from({ length: Math.max(copies.length, 1) }, (_, index) =>
        <button key={index} type="button" className="conn-a" onClick={() => download(index)}>
          {copies.length > 1 ? t('Export recovery copy {0}', index + 1) : t('Export backup')}
        </button>)}
      {status === 'conflict' && <button type="button" className="conn-a" onClick={() => {
        if (window.confirm(t('Have you exported the recovery copies you want to keep?'))) store().dismissWorkoutRecovery()
      }}>{t('Clear recovery warning')}</button>}
      </div>
    </div>
  </aside>
}
