import TrainerPageHeader from '../TrainerPageHeader.jsx'
import { t } from '../../lib/i18n.js'

export default function ProgramWorkspace({ title, status, actions, children }) {
  return <main className="tr-program-editor">
    <TrainerPageHeader className="tr-program-heading" context={t('Programme editor')} title={title} status={status} actions={actions} />
    {children}
  </main>
}
