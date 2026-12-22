import {useEffect,useId,useRef,useState} from 'react'
import {readinessText as t} from '../lib/readiness-copy.js'
import {fmtNum} from '../lib/format.js'
import {useLang} from '../lib/i18n.js'
import Icon from './Icon.jsx'
import {Button} from './ui.jsx'
import VantStatus from './VantStatus.jsx'
import './MorningCheckin.css'

const recoveryChoices = [['nothing','Not at all'],['little','A little'],['moderate','Moderately'],['well','Well'],['fully','Completely']]
const relativeChoices = [['better','I feel better'],['same','Matches how I feel'],['worse','I feel worse']]
export function questionsFor(morning,manual) {
  if (!manual) return morning.pending_questions || []
  const questions = []
  if (morning.sleep?.source!=='wearable' || morning.sleep_minutes!=null) questions.push('sleep')
  questions.push(morning.readiness?.mode==='wearable'?'relative':'recovery')
  return questions
}

export default function MorningCheckin({morning,metrics,manual=false,onSave,onClose}) {
  useLang()
  const dialog=useRef(null), title=useRef(null), titleId=useId()
  const busyRef=useRef(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(false)
  const [finished,setFinished]=useState([]),[override,setOverride]=useState(null)
  const [minutes,setMinutes]=useState(morning.sleep_minutes ?? null)
  const [choice,setChoice]=useState(null)
  const questions=questionsFor(morning,manual)
  const step=override || questions.find(q=>!finished.includes(q))
  const source={wearable:'Wearable estimate',adaptive:'Adaptive estimate',subjective:'Subjective estimate',predictive:'Estimated from training'}[morning.readiness?.mode]
  const sleepSource={manual:'Manual sleep',wearable:'Wearable sleep'}[morning.sleep?.source]
  const progress=[...new Set([...finished,...questions])].length || 1
  useEffect(()=>{
    const node=dialog.current
    if (typeof node.showModal==='function') node.showModal()
    else node.open=true
    return ()=>{if(node.open) node.close?.()}
  },[])
  useEffect(()=>{title.current?.focus()},[step])
  const close=()=>{dialog.current?.close?.();onClose()}
  const advance=()=>{setFinished(list=>list.includes(step)?list:[...list,step]);setOverride(null);setError(false)}
  const back=()=>{const previous=finished.at(-1); if(previous){setOverride(previous);setFinished(list=>list.slice(0,-1));setError(false);setChoice(null)}else close()}
  async function submit(fields) {
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setError(false)
    try {await onSave(fields);advance()}
    catch {setError(true)}
    finally {busyRef.current=false;setBusy(false)}
  }
  const adjust=delta=>setMinutes(value=>Math.max(0,Math.min(720,(value??480)+delta)))
  const setRange=event=>setMinutes(Number(event.currentTarget.value))
  const duration=minutes===null?'—':fmtNum(Math.floor(minutes/60))+' h '+fmtNum(minutes%60).padStart(2,'0')+' min'
  return <dialog ref={dialog} className="morning-checkin" aria-modal="true" aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();close()}}>
    <header className="morning-header">
      <button type="button" className="iconbtn" aria-label={t('Back')} onClick={back} disabled={busy}><Icon name="chevronLeft"/></button>
      <span className="morning-brand">VANT</span>
      <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="xmark"/></button>
    </header>
    {step&&<div className="morning-progress" role="progressbar" aria-label={t('Assessment progress')}
      aria-valuemin={0} aria-valuemax={progress} aria-valuenow={Math.min(finished.length,progress)}>
      {Array.from({length:progress},(_,i)=><span key={i} className={i<=finished.length?'current':''}/>)}
    </div>}
    <main className="morning-content">
      {step==='sleep'?<>
        <Icon name="moon" className="morning-symbol"/>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('How much did you sleep last night?')}</h2>
        <p className="muted">{t('Choose the duration you actually slept.')}</p>
        <div className="morning-duration" aria-live="polite">{duration}</div>
        <input type="range" min={0} max={720} step={15} value={minutes??480}
          aria-label={t('Sleep duration in minutes')} aria-valuetext={minutes===null?t('Not selected'):duration}
          onInput={setRange} onChange={setRange} onPointerUp={event=>{if(minutes===null)setRange(event)}}/>
        <div className="morning-stepper"><button type="button" className="btn plain" onClick={()=>adjust(-15)} disabled={minutes===0}>−15 min</button>
          <button type="button" className="btn plain" onClick={()=>adjust(15)} disabled={minutes===720}>+15 min</button></div>
        {minutes===null&&<button type="button" className="btn plain sm" onClick={()=>setMinutes(480)}>{t('Select 8 hours')}</button>}
        {minutes===0&&<p className="small">{t('Continue to confirm that you did not sleep.')}</p>}
        <Button type="button" variant="primary" disabled={minutes===null||busy} onClick={()=>submit({sleep_minutes:minutes})}>{t('Continue')}</Button>
      </>:step==='recovery'?<>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('How recovered do you feel?')}</h2>
        <p className="muted">{t('Choose the option that best reflects how you feel today.')}</p>
        <div className="morning-choices">{recoveryChoices.map(([key,label],i)=>
          <Button key={key} type="button" disabled={busy} variant={choice===key?'tinted':'plain'}
            aria-pressed={choice===key} onClick={()=>{setChoice(key);submit({recovery:key})}}>
            <span className="morning-choice-label">{t(label)}</span>
            <span className="morning-bars" aria-hidden="true">{Array.from({length:5},(_,n)=><i key={n} className={n<=i?'filled':''}/>)}</span>
          </Button>)}</div>
      </>:step==='relative'?<>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('Does this match how you feel?')}</h2>
        <p className="muted">{t('Your readiness today is {0}.',fmtNum(morning.readiness?.base??morning.readiness?.score)+'%')}</p>
        <div className="morning-choices">{relativeChoices.map(([key,label])=><Button key={key} type="button" disabled={busy}
          variant={choice===key?'tinted':'plain'} aria-pressed={choice===key}
          onClick={()=>{setChoice(key);submit({relative_feedback:key,assessment_revision:morning.readiness.revision})}}>{t(label)}</Button>)}</div>
      </>:<>
        <Icon name="check" className="morning-symbol"/>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('All set')}</h2>
        <p className="muted">{t('Your status reflects the data available today.')}</p>
        <VantStatus metrics={metrics}/>
        {(source||sleepSource)&&<p className="small muted">{[source,sleepSource].filter(Boolean).map(label=>t(label)).join(' · ')}</p>}
        <p className="small muted">{t('Estimates are not medical measurements.')}</p>
        <Button type="button" variant="primary" onClick={close}>{t('Go to Home')}</Button>
      </>}
      {error&&<p role="alert" className="small">{t('Your response could not be confirmed. Try again.')}</p>}
      {step&&<Button type="button" variant="ghost" disabled={busy} onClick={advance}>{t('Skip for today')}</Button>}
    </main>
  </dialog>
}
