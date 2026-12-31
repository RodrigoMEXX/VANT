import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { getLang } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import { refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { GuideHero } from './HealthSyncGuideVisual.jsx'
import { actuallyAppIcon, renderActuallyFocus } from './ActuallyGuideVisual.js'
import './HealthSyncWizard.css'
import './ActuallyConnectWizard.css'

const ROOT='/api/healthsync/actually'
const STORE='https://apps.apple.com/app/actually-free-health-data/id6847408042'
const key=owner=>'vant.actually.guide.v1.'+owner
const L=(en,es)=>/^es(?:-|$)/i.test(getLang()||'')?es:en
const steps=[
 ['start','Install Actually','Instala Actually','Download Actually from the App Store and open the app. Return to VANT manually.','Descarga Actually desde App Store, abre la app y vuelve a VANT manualmente.'],
 ['types','Select Workouts','Selecciona Workouts','In Pick your data, select Workouts. Already installed? Open About → Data types. Leave all other types and GPS off, then Save.','En Pick your data, activa Workouts. ¿Ya la tienes? Ve a About → Data types. Desactiva los demás tipos y GPS; pulsa Save.'],
 ['health','Allow Health access','Autoriza el acceso a Salud','Choose Allow Health access; allow workouts and their statistics. Leave GPS/routes disabled.','Selecciona Allow Health access; permite entrenamientos y sus estadísticas. Deja GPS/rutas desactivadas.'],
 ['dest','Create a Webhook destination','Crea un destino Webhook','In Destinations, find Add and tap Webhook, not Agent Office.','En Destinations, busca Add y pulsa Webhook, no Agent Office.'],
 ['url','Configure the connection','Configura la conexión','Name it VANT, leave Enabled on. Paste the URL and keep Batch size at 500.','Escribe VANT, deja Enabled activado. Pega la URL y mantén Batch size en 500.'],
 ['headers','Add authorization','Añade la autorización','Leave Authorization as it is. Replace only the Bearer value with the full copied code.','Deja Authorization tal como está. Sustituye únicamente el valor Bearer por el código completo copiado.'],
 ['test','Check the destination','Comprueba el destino','Tap Send test. HTTP 200 confirms the endpoint responds, not that a workout has been imported.','Pulsa Send test. HTTP 200 confirma que el servidor responde, no que el entrenamiento se haya importado.'],
 ['save','Save the destination','Guarda el destino','Scroll down to Send. Only globally enabled data types appear here. Keep Workouts on. Change Send history from to today, then tap Save at the top.','Desliza hasta Send. Solo aparecen los tipos habilitados globalmente. Mantén Workouts activo. Cambia Send history from a hoy y pulsa Save arriba.'],
 ['log','Check synchronization','Revisa la sincronización','Open the Sync tab and scroll to Sync log after a workout. Check for a successful delivery.','Abre la pestaña Sync y baja a Sync log tras entrenar. Comprueba que el envío se completó.'],
 ['verify','Verify in VANT','Verifica en VANT','Return to VANT manually. Automatic sync depends on iOS: do not force quit Actually. Open it if data is delayed.','Vuelve a VANT manualmente. La sincronización automática depende de iOS: no fuerces el cierre de Actually. Abre la app si los datos tardan.'],
]
const getStep=owner=>{try{const draft=localStorage.getItem(key(owner));if(draft!==null&&/^\d$/.test(draft))return Number(draft)}catch{}return null}
function saveStep(owner,step){try{if(step==null)localStorage.removeItem(key(owner));else localStorage.setItem(key(owner),String(step))}catch{}}
const received=s=>s?.connected===true&&Number.isFinite(s.verifiedAt)&&Number.isFinite(s.lastData)&&Number.isFinite(s.lastSync)
const hasCredential=c=>typeof c?.url==='string'&&typeof c?.token==='string'&&c.url.length>0&&c.token.length>0

export default function ActuallyConnectWizard({close}){
 const owner=useStore(s=>s.user?.id),enabled=useStore(s=>s.config?.actually_healthsync===true)
 if(!owner||!enabled||!isHealthSyncIPhone())return null
 return <Guide key={owner} owner={owner} close={close}/>
}
function Guide({owner,close}){
 const [step,setStep]=useState(()=>getStep(owner)), [status,setStatus]=useState(null),[credential,setCredential]=useState(null)
 const sleepAvailable=useStore(s=>s.config?.actually_sleep===true)
 const [sleepOptIn,setSleepOptIn]=useState(false),[sleepRevoke,setSleepRevoke]=useState(false)
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false),[copyState,setCopyState]=useState({}),[confirm,setConfirm]=useState(false)
 const [direction,setDirection]=useState('forward'),[checked,setChecked]=useState(false)
 const alive=useRef(true),lock=useRef(false),epoch=useRef(0),copyEpoch=useRef(0),controller=useRef(null),scroll=useRef(null),heading=useRef(null)
 const valid=useCallback(()=>alive.current&&useStore.getState().user?.id===owner&&useStore.getState().config?.actually_healthsync===true,[owner])
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort()}},[])
 const go=next=>{if(!valid())return;copyEpoch.current++;setDirection(next<step?'back':'forward');setStep(next);saveStep(owner,next);setCopyState({});setChecked(false);setError(false)}
 const reload=useCallback(async()=>{
  if(lock.current||!valid()||document.hidden)return
  controller.current?.abort();const ctl=new AbortController();controller.current=ctl
  const generation=epoch.current
  try{
   const result=await api(ROOT+'/status',{signal:ctl.signal})
   if(!valid()||ctl.signal.aborted||generation!==epoch.current)return
   setStatus(result)
   if(!result.connected)setCredential(null)
   setError(false)
  }catch{if(valid()&&!ctl.signal.aborted&&generation===epoch.current)setError(true)}
 },[valid])
 useEffect(()=>{reload();const onReturn=()=>{if(!document.hidden)reload()};window.addEventListener('focus',onReturn);document.addEventListener('visibilitychange',onReturn);return()=>{window.removeEventListener('focus',onReturn);document.removeEventListener('visibilitychange',onReturn)}},[reload])
 useEffect(()=>{if(status?.connected===false&&step==null)go(0);else if(status?.connected===false&&step>4)go(4)},[status?.connected,step])
 useEffect(()=>{
  if(!status?.connected||credential||step==null||![4,5].includes(step)||lock.current)return
  let stopped=false;const generation=epoch.current
  api(ROOT+'/credentials',{method:'POST'}).then(result=>{if(!stopped&&valid()&&generation===epoch.current){if(hasCredential(result)){setCredential(result);setError(false)}else setError(true)}}).catch(()=>{if(!stopped&&valid()&&generation===epoch.current)setError(true)})
  return()=>{stopped=true}
 },[status?.connected,step,credential,valid])
 const stepVerified=step===6?Number.isFinite(status?.testVerifiedAt):step===9&&received(status)
 useEffect(()=>{
  if((step!==6&&step!==9)||stepVerified)return
  const deadline=Date.now()+(step===6?60_000:120_000)
  const id=setInterval(()=>{if(Date.now()>=deadline){clearInterval(id);setChecked(true)}else reload()},5000)
  return()=>clearInterval(id)
 },[step,stepVerified,reload])
 useEffect(()=>{if(step===9&&received(status))refreshHealthWorkouts()},[step,status?.verifiedAt,status?.lastData,status?.lastSync])
 useLayoutEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;heading.current?.focus({preventScroll:true})},[step])
 async function mutate(kind,sleepConsent){
  if(!valid()||lock.current)return
  lock.current=true;epoch.current++;controller.current?.abort();setBusy(true);setError(false)
  try{
   const result=await api(ROOT+'/'+kind,{method:'POST',...(kind==='connect'?{body:JSON.stringify({consent:true,zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'})}:kind==='sleep-consent'?{body:JSON.stringify({consent:sleepConsent})}:{})})
   if(!valid())return
   if(kind==='connect'){
    if(!hasCredential(result))throw Error('invalid credentials')
    setCredential(result);setStatus({connected:true,verifiedAt:null,lastData:null,lastSync:null,testVerifiedAt:null});setConsent(false)
   }else if(kind==='sleep-consent'){
     setStatus(result);setSleepOptIn(false);setSleepRevoke(false);refreshHealthWorkouts();useStore.getState().refreshConfig?.()
   }else if(kind==='disconnect'){setCredential(null);setConfirm(false);setConsent(false);setStatus({connected:false});go(0);refreshHealthWorkouts();useStore.getState().refreshConfig?.()}
   else if(kind==='credentials'){if(!hasCredential(result))throw Error('invalid credentials');setCredential(result)}
  }catch{if(valid())setError(true)}finally{lock.current=false;epoch.current++;if(valid())setBusy(false)}
 }
 async function copy(field){
  if(!valid()||!credential)return
  const value=field==='url'?credential.url:'Bearer '+credential.token
  const generation=copyEpoch.current
  setCopyState(s=>({...s,[field]:'pending'}))
  try{await navigator.clipboard.writeText(value);if(valid()&&generation===copyEpoch.current)setCopyState(s=>({...s,[field]:'ok'}))}
  catch{if(valid()&&generation===copyEpoch.current)setCopyState(s=>({...s,[field]:'failed'}))}
 }
 const manage=()=>{if(!valid()||busy||!status?.connected)return;setCredential(null);setConfirm(false);go(null)}
 const leave=(complete=false)=>{if(complete)saveStep(owner,null);setCredential(null);close()}
 const errorText=error&&<p className="vac-error" role="alert">{L('Could not complete the request. Try again.','No se pudo completar. Intenta de nuevo.')}</p>
 const copyRow=(field,name,mask,label)=>{
  const result=copyState[field]||'ready', copied=result==='ok',pending=result==='pending'
  return <div className="vhs-copy-card" data-vhs-secret={field} data-copy-state={result}>
   <div className="vhs-copy-label"><Icon name={field==='url'?'link':'lock'} size={19}/><strong>{name}</strong></div>
   <div className="vhs-copy-field"><span className="vhs-copy-mask" aria-hidden="true">{mask}</span><Button variant="primary" className="vhs-copy-action" aria-label={label} disabled={!credential||busy||pending} onClick={()=>copy(field)}><Icon name={copied?'check':'copy'} size={19}/>{pending?L('Copying…','Copiando…'):copied?L('Copied','Copiado'):label}</Button></div>
   {copied?<p role="status" className="vhs-copy-status">{L('Copied to clipboard.','Copiado al portapapeles.')}</p>:result==='failed'?<p role="alert" className="vhs-copy-error">{L('Copy failed. Try again.','No se pudo copiar. Intenta otra vez.')}</p>:null}
  </div>
 }
 const sleepSettings=(sleepAvailable||status?.sleepConsent)&&<div className="vac-notice">
   <strong>{L('Optional sleep import','Importación opcional de sueño')}</strong>
   {status?.sleepConsent?<>{sleepAvailable&&status.connected?<p>{L('Sleep is authorized. In Actually → About → Data types, enable Sleep and Save. Allow Sleep in Apple Health. In Destinations → VANT → Send, enable Sleep alongside Workouts. Leave GPS and all other metrics off. Choose yesterday as Send history from, so last night is included. Save.','Sueño autorizado. En Actually → About → Data types, activa Sleep y guarda. Autoriza Sueño en Apple Salud. En Destinations → VANT → Send, activa Sleep junto a Workouts. Mantén GPS y las demás métricas desactivados. Elige ayer en Send history from para incluir la última noche. Guarda.')}</p>:<p>{L('Sleep import is currently unavailable. Your permission can still be revoked.','La importación de sueño no está disponible. Puedes revocar el permiso.')}</p>}
   <p role="status">{Number.isFinite(status.sleepVerifiedAt)?L('Sleep data received. VANT estimates sleep from duration; incomplete nights may still need manual input.','Datos de sueño recibidos. VANT estima el sueño por duración; una noche incompleta puede requerir registro manual.'):L('Waiting for sleep data. iOS may delay delivery. You can record sleep manually in VANT.','Esperando datos de sueño. iOS puede demorar el envío. Puedes registrar tu sueño manualmente en VANT.')}</p>
   {sleepRevoke?<><p>{L('Stop importing sleep and using it in future readiness? Imported history remains. Turn off Sleep in Actually before its next sync.','¿Dejar de importar sueño y usarlo en el readiness futuro? El historial importado se conserva. Desactiva Sleep en Actually antes de la próxima sincronización.')}</p><Button disabled={busy} onClick={()=>mutate('sleep-consent',false)}>{L('Stop sleep import','Detener importación de sueño')}</Button><Button disabled={busy} onClick={()=>setSleepRevoke(false)}>{L('Cancel','Cancelar')}</Button></>:<Button variant="ghost" disabled={busy} onClick={()=>setSleepRevoke(true)}>{L('Revoke sleep permission','Revocar permiso de sueño')}</Button>}</>
   :sleepAvailable&&status?.connected?<><p>{L('Enable only if you want VANT to estimate your sleep from Apple Health. Workouts remain enabled. No HRV, resting heart rate or GPS.','Actívalo solo si quieres que VANT estime tu sueño desde Apple Salud. Los entrenamientos siguen habilitados. Sin HRV, frecuencia cardiaca en reposo ni GPS.')}</p><label className="vac-consent"><input type="checkbox" checked={sleepOptIn} onChange={e=>setSleepOptIn(e.target.checked)}/>{L('I authorize sleep import and use for readiness','Autorizo importar sueño y usarlo para readiness')}</label><Button disabled={busy||!sleepOptIn} onClick={()=>mutate('sleep-consent',true)}>{L('Enable sleep import','Activar importación de sueño')}</Button></>:null}
 </div>
 const receipt=<div className="vac-notice" role="status"><strong data-verified={received(status)}>{received(status)?L('Workout received','Entrenamiento recibido'):L('Waiting for workout','Esperando entrenamiento')}</strong>{received(status)?L('VANT received workout data from Actually.','VANT recibió datos de entrenamiento de Actually.'):L('Finish a new workout and check again. HTTP 200 alone does not count.','Finaliza un entrenamiento nuevo y vuelve a comprobar. HTTP 200 por sí solo no cuenta.')}</div>
 if(!status)return <section className="vac-manage"><h3>VANT Connect · Actually</h3>{errorText||<p role="status">{L('Loading…','Cargando…')}</p>}{error&&<Button onClick={reload}>{L('Retry','Reintentar')}</Button>}<Button onClick={()=>leave()}>{L('Close','Cerrar')}</Button></section>
 if(step==null)return <section className="vac-manage"><h3>{L('Workout connection','Conexión de entrenamientos')}</h3>{receipt}<p>{L('Workouts are independent from optional sleep import. HealthySync remains available for recovery.','Los entrenamientos son independientes del sueño opcional. HealthySync sigue disponible para recuperación.')}</p>{sleepSettings}<Button variant="primary" onClick={()=>go(0)}>{L('Review setup','Revisar configuración')}</Button><Button onClick={reload}>{L('Check receipt','Comprobar recepción')}</Button>{confirm?<div className="vac-notice"><p>{status.sleepConsent?L('Revoke this connection? Previously imported workouts and sleep remain.','¿Revocar esta conexión? Los entrenamientos y el sueño ya importados se conservan.'):L('Revoke this connection? Previously imported workouts remain.','¿Revocar esta conexión? Los entrenamientos ya importados se conservan.')}</p><Button disabled={busy} onClick={()=>mutate('disconnect')}>{L('Revoke connection','Revocar conexión')}</Button><Button onClick={()=>setConfirm(false)}>{L('Cancel','Cancelar')}</Button></div>:<Button variant="ghost" onClick={()=>setConfirm(true)}>{L('Disconnect','Desconectar')}</Button>}{errorText}<Button onClick={()=>leave()}>{L('Close','Cerrar')}</Button></section>
 const [visualKey,titleEn,titleEs,descEn,descEs]=steps[step]
 const needsConsent=step===4&&!status.connected
 const waitingCredential=step===4||step===5
 const disabled=busy||(step===4&&(needsConsent?!consent:!credential))||(step===5&&!credential)
 const phase=step<1?0:step<3?1:step<8?2:step<9?3:4
 const phaseNames=[L('Prepare','Preparar'),L('Authorize','Autorizar'),L('Connect','Conectar'),L('Sync','Sincronizar'),L('Ready','Listo')]
 const copyField=step===4?'url':step===5?'value':null
 const copyPending=copyField&&status.connected&&copyState[copyField]!=='ok'
 const description=status.sleepConsent&&step===1?L('Keep Workouts and Sleep enabled in About → Data types. Leave all other types and Include GPS routes disabled, then Save.','En About → Data types, mantén Workouts y Sleep activos. Desactiva los demás tipos e Include GPS routes y pulsa Save.'):status.sleepConsent&&step===7?L('Scroll to Send, keep Workouts and Sleep enabled, select yesterday in Send history from, and tap Save.','Desliza hasta Send, conserva Workouts y Sleep, elige ayer en Send history from y pulsa Save.'):L(descEn,descEs)
 const testOk=Number.isFinite(status.testVerifiedAt),workoutOk=received(status)
 const action=needsConsent?L('Generate credentials','Generar credenciales'):step===4?L('Address pasted','Ya pegué la dirección'):step===5?L('Code pasted','Ya pegué el código'):step===9?workoutOk?L('Finish','Finalizar'):L('Save and close','Guardar y cerrar'):L('Continue','Continuar')
 return <section className="vhs vhs-guided vac-premium" data-actually-guide>
  <div className="vhs-guide-top"><strong>VANT <span>CONNECT</span></strong><button type="button" className="vhs-guide-close" disabled={busy} onClick={()=>leave()} aria-label={L('Save and exit','Guardar y salir')}><Icon name="xmark" size={22}/></button></div>
  <div className="vhs-progress" role="progressbar" aria-label={L('Guide progress','Progreso de la guía')} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={step+1} aria-valuetext={L('Step','Paso')+' '+(step+1)+'/'+steps.length}>{[[0,0],[1,2],[3,7],[8,8],[9,9]].map(([a,b])=><span key={a}><b style={{width:step<a?'0%':step>=b?'100%':((step-a+1)/(b-a+1)*100)+'%'}}/></span>)}</div>
  <div className="vhs-phase"><strong>{phaseNames[phase]} · {phase+1} {L('of','de')} 5</strong>{status.connected?<button type="button" className="vac-manage-link" disabled={busy} onClick={manage}>{L('Manage connection','Gestionar conexión')}</button>:<span>Actually</span>}</div>
  <div className="vhs-scroll" data-nodrag ref={scroll}>
   <div className="vhs-screen" key={step} data-step={step===4?'url':step===5?'token':visualKey} data-direction={direction}>
    <header className="vhs-header"><h3 ref={heading} tabIndex={-1}>{L(titleEn,titleEs)}</h3></header>
    <div className="vhs-content">
     {needsConsent&&<label className="vhs-panel vac-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{L('I authorize VANT to receive workout data only. No sleep or GPS routes.','Autorizo a VANT a recibir solo datos de entrenamiento, sin sueño ni rutas GPS.')}</label>}
     {step===4&&status.connected&&copyRow('url',L('Your VANT address','Tu dirección de VANT'),'https://••••••••••••',L('Copy URL','Copiar URL'))}
     {step===5&&copyRow('value',L('Your private code','Tu código privado'),'Bearer ••••••••••••••••',L('Copy value','Copiar código'))}
     <p className={copyField?'vhs-paste-instruction':undefined}>{description}</p>
     {step===0?<figure className="vhs-hero-figure"><div className="vhs-hero"><div className="vhs-app-art"><img src={actuallyAppIcon} alt="Actually Free Health Data"/><strong>Actually</strong><small>Free Health Data</small></div></div></figure>:step===9?<GuideHero key={workoutOk?'success':error||checked?'failure':'syncing'} kind={workoutOk?'success':error||checked?'failure':'syncing'} label=""/>:<div className="vac-illustration vac-focused" data-guide-illustration aria-hidden="true" dangerouslySetInnerHTML={{__html:renderActuallyFocus(visualKey,{sleepConsent:status.sleepConsent===true,testVerified:testOk,workoutReceived:workoutOk})}}/>}
     {step===0&&<a href={STORE} className="btn tinted vhs-store" target="_blank" rel="noreferrer">{L('Open App Store','Abrir App Store')}</a>}
     {waitingCredential&&status.connected&&!credential&&<Button onClick={()=>mutate('credentials')} disabled={busy}>{L('Restore private credentials','Recuperar credenciales privadas')}</Button>}
     {step===6&&<><div className="vhs-panel vac-test-state" role="status"><Icon name={testOk?'check':error||checked?'xmark':'clock'} size={22}/><div><strong>{testOk?L('Webhook verified','Webhook verificado'):error||checked?L('Test not verified yet','Prueba aún no verificada'):L('Waiting for webhook test','Esperando prueba del webhook')}</strong><p>{testOk?L('A successful test is separate from workout import.','La prueba correcta es independiente de la importación de entrenamientos.'):L('If the test fails, review the address and code in Actually, then retry.','Si falla la prueba, revisa la dirección y el código en Actually e inténtalo de nuevo.')}</p></div></div>{!testOk&&<Button variant="tinted" onClick={()=>{setChecked(true);reload()}}>{L('Check test','Comprobar prueba')}</Button>}</>}
     {step===9&&<>{receipt}<Button variant="tinted" onClick={()=>{setChecked(true);reload()}}>{L('Check receipt','Comprobar recepción')}</Button></>}
     {errorText}
    </div>
   </div>
  </div>
  <footer className="vhs-footer vhs-footer-compact">
   {step>0&&<Button className="vhs-back" variant="ghost" aria-label={L('Back','Atrás')} disabled={busy} onClick={()=>go(step-1)}><Icon name="chevronLeft" size={24}/></Button>}
   <Button variant="primary" data-await-copy={copyPending||undefined} disabled={disabled} onClick={()=>{if(needsConsent)mutate('connect');else if(step===9)leave(workoutOk);else go(step+1)}}>{busy?L('Please wait…','Procesando…'):action}</Button>
  </footer>
 </section>
}
