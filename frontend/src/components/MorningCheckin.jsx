import {useEffect,useId,useRef,useState} from 'react'
import {readinessText as t} from '../lib/readiness-copy.js'
import {fmtNum} from '../lib/format.js'
import {useLang} from '../lib/i18n.js'
import Icon from './Icon.jsx'
import {Button} from './ui.jsx'
import VantStatus from './VantStatus.jsx'
import './MorningCheckin.css'

const recoveryChoices = [['nothing','Not at all'],['little','A little'],['moderate','Moderately'],['well','Well'],['fully','Completely']]
const verdicts={
  optimal:['Optimal readiness','Today looks favorable for a little more effort if you feel well and your plan allows it.'],
  favorable:['Favorable readiness','Today looks favorable for a little more effort if you feel well and your plan allows it.'],
  moderate:['Moderate readiness','Follow your plan and adjust the intensity to how you feel.'],
  low:['Low readiness','Consider a lighter session and prioritize recovery.'],
}
function ReadinessVerdict({readiness}) {
  const valid=Number.isFinite(readiness?.score) && Object.hasOwn(verdicts,readiness.classification)
  const [heading,detail]=valid?verdicts[readiness.classification]:['Readiness being estimated','Keep logging your training and how you feel to build your estimate.']
  const limited=valid && !['medium','high'].includes(readiness.confidence)
  return <section className="morning-verdict" aria-label={t('Readiness verdict')}>
    <h3>{t(heading)}</h3>
    <p>{t(limited?'Limited data. Follow your plan and listen to how you feel.':detail)}</p>
  </section>
}
function RecoveryBars({level}) {
  return <span className="morning-bars" aria-hidden="true">{Array.from({length:5},(_,i)=><i key={i} data-filled={i<level}/>)}</span>
}
const relativeChoices = [['better','I feel better'],['same','Matches how I feel'],['worse','I feel worse']]
export function questionsFor(morning,manual) {
  if (!manual) return morning.pending_questions || []
  const questions = []
  // The effective server sleep observation supersedes an earlier manual entry.
  // Keep that entry for fallback if the wearable observation is later unavailable.
  const wearableSleep=morning.sleep?.source==='wearable' && Number.isFinite(morning.sleep?.value)
  if (!wearableSleep) questions.push('sleep')
  questions.push(morning.readiness?.mode==='wearable'?'relative':'recovery')
  return questions
}

export default function MorningCheckin({morning,metrics,manual=false,onSave,onClose}) {
  useLang()
  const dialog=useRef(null), title=useRef(null), scroll=useRef(null), titleId=useId()
  const busyRef=useRef(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(false)
  const [finished,setFinished]=useState([]),[override,setOverride]=useState(null)
  const [minutes,setMinutes]=useState(morning.sleep_minutes ?? 360)
  const [choice,setChoice]=useState(null)
  const [direction,setDirection]=useState('forward'),[lockedStep,setLockedStep]=useState(null)
  const questions=questionsFor(morning,manual)
  const step=lockedStep || override || questions.find(q=>!finished.includes(q))
  // Include answered or manually revisited questions even if the API removes
  // their pending flags. The final summary is itself the final segment.
  const flow=[...new Set([...finished,...(step?[step]:[]),...questions])]
  const total=flow.length+1
  const current=step?Math.min(finished.length+1,total-1):total
  useEffect(()=>{
    const node=dialog.current
    if (typeof node.showModal==='function') node.showModal()
    else node.open=true
    return ()=>{if(node.open) node.close?.()}
  },[])
  useEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;title.current?.focus({preventScroll:true})},[step])
  // iOS can draw a native overlay indicator even on an auto-scroll container
  // that has no meaningful overflow. Only enable vertical scroll when needed.
  useEffect(()=>{
    const node=scroll.current, content=node?.firstElementChild
    if(!node||!content)return
    const measure=()=>{
      if(node.clientHeight>0)node.dataset.fits=String(node.scrollHeight<=node.clientHeight+1)
    }
    measure()
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null
    observer?.observe(node);observer?.observe(content)
    window.addEventListener('resize',measure)
    return()=>{observer?.disconnect();window.removeEventListener('resize',measure)}
  },[step])
  const close=()=>{dialog.current?.close?.();onClose()}
  function transition(nextDirection,update) {
    // The dialog/header and its opaque background never remount or fade.
    // Animate only the incoming content (translation without an opacity gap).
    // A single transition avoids the previous fade-out/cancel/remount flash.
    if(!dialog.current?.open)return
    setDirection(nextDirection)
    update()
  }
  const advance=()=>transition('forward',()=>{setFinished(list=>list.includes(step)?list:[...list,step]);setOverride(null);setLockedStep(null);setError(false)})
  async function navigate(action) {
    if(busyRef.current)return
    busyRef.current=true;setBusy(true)
    try {await action()} finally {busyRef.current=false;setBusy(false)}
  }
  const back=()=>{const previous=finished.at(-1); if(previous)navigate(()=>transition('back',()=>{setOverride(previous);setLockedStep(null);setFinished(list=>list.slice(0,-1));setError(false);setChoice(null)}));else close()}
  async function submit(fields) {
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setError(false);setLockedStep(step)
    try {await onSave(fields);await advance()}
    catch {setError(true)}
    finally {busyRef.current=false;setBusy(false)}
  }
  const setRange=event=>setMinutes(Number(event.currentTarget.value))
  // Compare subjective feedback with the unadjusted base, not today's
  // already adjusted score. The visual bands mirror the server's 75/50 split.
  const base=Number.isFinite(morning.readiness?.base)?morning.readiness.base:morning.readiness?.score
  const relativeMetric=Number.isFinite(base)&&base>=0&&base<=100
    ?{value:base,band:base>=75?'high':base>=50?'moderate':'low'}:{status:'missing'}
  const duration=fmtNum(Math.floor(minutes/60))+' h '+fmtNum(minutes%60).padStart(2,'0')+' min'
  return <dialog ref={dialog} className="morning-checkin" aria-modal="true" aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();close()}}>
    <header className="morning-header">
      <button type="button" className="iconbtn" aria-label={t('Back')} onClick={back} disabled={busy}><Icon name="chevronLeft"/></button>
      <span className="morning-brand">VANT</span>
      <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="xmark"/></button>
    </header>
    <div className="morning-progress" role="progressbar" aria-label={t('Assessment progress')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={current}>
      {Array.from({length:total},(_,i)=><span key={i} data-filled={i<current}/>)}
    </div>
    <main ref={scroll} className="morning-scroll">
      <div key={step||'result'} className={`morning-content morning-step${step==='relative'?' morning-relative-step':step?'':' morning-result'}`} data-direction={direction}>
      {step==='sleep'?<>
        <Icon name="moon" className="morning-symbol"/>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('How much did you sleep last night?')}</h2>
        <p className="muted">{t('Choose the duration you actually slept.')}</p>
        <div className="morning-duration" aria-live="polite">{duration}</div>
        <input type="range" min={0} max={720} step={15} value={minutes}
          aria-label={t('Sleep duration in minutes')} aria-valuetext={duration}
          onInput={setRange} onChange={setRange}/>
        {minutes===0&&<p className="small">{t('Continue to confirm that you did not sleep.')}</p>}
        <Button type="button" variant="primary" disabled={busy} onClick={()=>submit({sleep_minutes:minutes})}>{t('Continue')}</Button>
      </>:step==='recovery'?<>
        <Icon name="bolt" className="morning-symbol"/>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('How recovered do you feel?')}</h2>
        <p className="muted">{t('Choose the option that best reflects how you feel today.')}</p>
        <div className="morning-choices">{recoveryChoices.map(([key,label],index)=>
          <Button key={key} type="button" disabled={busy} variant={choice===key?'tinted':'plain'}
            aria-pressed={choice===key} onClick={()=>{setChoice(key);submit({recovery:key})}}>
            <span className="morning-choice-label">{t(label)}</span>
            <RecoveryBars level={index+1}/>
          </Button>)}</div>
      </>:step==='relative'?<>
        <Icon name="heart" className="morning-symbol morning-relative-heart"/>
        <div className="morning-relative-preview"><VantStatus metrics={{readiness:relativeMetric}} singleReadiness/></div>
        <h2 ref={title} id={titleId} tabIndex={-1}>{t('Does this match how you feel?')}</h2>
        <div className="morning-choices morning-relative">{relativeChoices.map(([key,label])=><Button key={key} type="button" disabled={busy}
          variant={choice===key?'tinted':'plain'} aria-pressed={choice===key}
          onClick={()=>{setChoice(key);submit({relative_feedback:key,assessment_revision:morning.readiness.revision})}}><span className="morning-choice-label">{t(label)}</span>{choice===key&&<Icon name="check" className="morning-choice-check"/>}</Button>)}</div>
      </>:<>
        <Icon name="checkCircle" className="morning-symbol"/>
        <div className="morning-result-group">
          <h2 ref={title} id={titleId} tabIndex={-1}>{t('All set')}</h2>
          <p className="muted">{t('Your status reflects the data available today.')}</p>
          <VantStatus metrics={metrics}/>
        </div>
        <ReadinessVerdict readiness={morning.readiness}/>
        <Button type="button" variant="primary" className="morning-home" onClick={close}>{t('Go to Home')}</Button>
      </>}
      {error&&<p role="alert" className="small">{t('Your response could not be confirmed. Try again.')}</p>}
      {step&&<Button type="button" variant="ghost" className="morning-skip" disabled={busy} onClick={()=>navigate(advance)}>{t('Skip for today')}</Button>}
      </div>
    </main>
  </dialog>
}
