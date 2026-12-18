import Media, { Thumb } from './Media.jsx'
import { Button } from './ui.jsx'
import { useUI } from '../store/useUI.js'
import { exerciseNameText } from '../lib/format.js'
import { descFor, exerciseNameFor, instrFor, t, useLang } from '../lib/i18n.js'

function ExerciseTechnique({ ex, close }) {
  useLang()
  const description = descFor(ex)
  const steps = instrFor(ex)
  return <>
    <h3>{exerciseNameFor(ex)}</h3>
    <Media ex={ex} />
    {description && <p className="exnote">{description}</p>}
    {steps.length > 0 && <ol className="steps-list">{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}
    <Button type="button" variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

export default function TechniqueThumb({ ex }) {
  if (ex.missing) return null
  return <button type="button" className="routine-technique-thumb"
    aria-label={t('Show technique for {0}', exerciseNameText(ex))} aria-haspopup="dialog"
    onClick={() => useUI.getState().openSheet(close => <ExerciseTechnique ex={ex} close={close} />)}>
    <Thumb ex={ex} />
  </button>
}
