import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { getLang, t } from '../lib/i18n.js'
import { copyText } from '../lib/clipboard.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { closeThenNav } from '../lib/nav.js'
import { dayOffset, refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { AUTOSYNC_INSTALL, AUTOSYNC_RUN, useSmartSync } from '../lib/smart-sync.js'
import { MOBILE } from '../lib/mobile.js'
import { isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import { Button } from './ui.jsx'
import { STEPS, DEFAULT_SCOPES, readGuide, saveGuide, firstGuide, received, metricStatus } from '../lib/healthsync-guide-state.js'
import welcome from '../assets/healthsync-guide/welcome.jpg'
import destination from '../assets/healthsync-guide/destination-choice.jpg'
import form from '../assets/healthsync-guide/destination-form.jpg'
import fitness from '../assets/healthsync-guide/fitness.jpg'
import access from '../assets/healthsync-guide/health-access.jpg'
import historyPermission from '../assets/healthsync-guide/history-permission.jpg'
import dashboard from '../assets/healthsync-guide/dashboard.jpg'
import historical from '../assets/healthsync-guide/historical.jpg'
import connectionError from '../assets/healthsync-guide/connection-error.jpg'
import connectionSuccess from '../assets/healthsync-guide/connection-success.jpg'
import './HealthSyncWizard.css'

// New microcopy is bilingual; other locales use English, matching the actual HealthySync UI.
const es = () => /^es(?:-|$)/i.test(getLang())
const L = (en, spanish) => es() ? spanish : en
const STORE = 'https://apps.apple.com/mx/app/healthysync/id6776575569'
const settingsTarget = () => 'missing'
function AutoSyncSettings({ owner }) {
  const server = useStore(s => s.sync?.server || '')
  const key = 'vant.autosync.mode:' + JSON.stringify([server, owner])
  const [choice, setChoice] = useState(() => {
    try { return localStorage.getItem(key) || 'native' } catch { return 'native' }
  })
  const sync = useSmartSync({ enabled: true, lookup: settingsTarget, targetKey: 'settings' })
  return <details>
    <summary>{t('Set up AutoSync')}</summary>
    <label>{L('Synchronization mode', 'Modo de sincronización')}{' '}
      <select value={choice} onChange={event => {
        const mode = event.target.value
        setChoice(mode)
        try { localStorage.setItem(key, mode) } catch { /* storage unavailable */ }
      }}>
        <option value="native">HealthySync</option><option value="shortcut">VANT AutoSync</option>
      </select>
    </label>
    {choice === 'shortcut' && <>
      <p>{L('Keep the name VANT AutoSync. In Shortcuts, check Sync Now in Background, turn Show When Run off and Allow Running When Locked on. Return to VANT manually. iOS controls when Health is available.', 'Conserva el nombre VANT AutoSync. En Atajos, comprueba Sync Now in Background, desactiva Show When Run y activa Allow Running When Locked. Regresa a VANT manualmente. iOS controla cuándo Salud está disponible.')}</p>
      <p>{L('In HealthySync, turn off Background Sync and Sync when I open the app when using AutoSync. If triggers were not imported, configure the ones you use in Shortcuts → Automation.', 'Si usas AutoSync, desactiva Background Sync y Sync when I open the app en HealthySync. Si no se importaron los disparadores, configura los que uses en Atajos → Automatización.')}</p>
    </>}
    <p><a href={AUTOSYNC_INSTALL} target="_blank" rel="noreferrer">{L('Install VANT AutoSync', 'Instalar VANT AutoSync')}</a>
      {' · '}{sync.pending ? <span role="status">{t('Checking for new records…')}</span>
        : <a href={AUTOSYNC_RUN} onClick={sync.launch}>{L('Sync now', 'Sincronizar ahora')}</a>}
      {' · '}<a href={STORE} target="_blank" rel="noreferrer">HealthySync</a></p>
  </details>
}
// Crop coordinates refer to the original image, not the rendered phone. Keep the original accessible.
const crops = {
  welcome: [welcome,508,1100, .86,.14,.06,.91,.88,.065],
  destination: [destination,508,1100,.31,.34,.06,.355,.88,.125],
  url: [form,508,1100,.48,.29,.10,.545,.80,.052],
  token: [form,508,1100,.48,.29,.10,.635,.80,.047],
  test: [form,508,1100,.48,.32,.10,.692,.80,.063],
  fitness: [fitness,508,1100,.42,.32,.05,.535,.90,.097],
  access: [access,508,1100,.14,.72,.105,.73,.79,.068],
  historyPermission: [historyPermission,null,null,0,1,.05,.55,.90,.32],
  sync: [dashboard,415,900,.58,.25,.08,.657,.84,.063],
  history: [dashboard,415,900,.58,.25,.08,.75,.84,.075],
  dates: [historical,508,1100,.18,.36,.06,.40,.88,.13],
  historical: [historical,508,1100,.56,.30,.08,.755,.84,.07],
}
const scopeLabels = () => ({
  workouts: [L('Workouts','Entrenamientos'),L('Sessions, duration and workout summaries.','Sesiones, duración y resumen del entrenamiento.')],
  recovery: [L('Recovery','Recuperación'),L('HRV, resting heart rate, sleep and breathing.','VFC, pulso en reposo, sueño y respiración.')],
  activity: [L('Daily activity','Actividad diaria'),L('Steps, active calories and exercise time.','Pasos, calorías activas y minutos de ejercicio.')],
  body: [L('Body weight','Peso corporal'),L('Weight recorded in Apple Health.','Peso registrado en Apple Salud.')],
  advanced: [L('Advanced metrics','Métricas avanzadas'),L('Pulse, power, speed, cadence, oxygen and wrist temperature.','Pulso, potencia, velocidad, cadencia, oxígeno y temperatura de muñeca.')],
})
const metricLabels = () => ({workouts:L('Apple Health workouts','Entrenamientos de Apple Salud'),hrv:L('Heart rate variability','Variabilidad cardíaca (VFC)'),resting:L('Resting heart rate','Pulso en reposo'),sleep:L('Sleep','Sueño'),respiratory:L('Respiratory rate','Frecuencia respiratoria'),activity:L('Daily activity','Actividad diaria'),body:L('Body weight','Peso corporal'),advanced:L('Advanced metrics','Métricas avanzadas')})
function GuideVideo() {
  const [open, setOpen] = useState(false)
  const src = `${import.meta.env.BASE_URL}guides/healthsync-guide.mp4`
  return <details className="vhs-help vhs-video" data-healthsync-video onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{L('Watch the setup video (in English)', 'Ver video de conexión (en inglés)')}</summary>
    {open && <div><video controls playsInline preload="none" src={src} aria-label={L('HealthySync setup video', 'Video para conectar HealthySync')} />
      <a href={src} target="_blank" rel="noreferrer">{L('Open video separately', 'Abrir video por separado')}</a></div>}
  </details>
}
function Crop({ name, label }) {
  const [src,w,h,start,fraction,x,y,width,height] = crops[name]
  return <figure className="vhs-figure">
    {w ? <div className="vhs-crop" style={{aspectRatio:`${w} / ${h*fraction}`}}>
      <img src={src} alt={label} style={{top:`${-start/fraction*100}%`}} />
      <span aria-hidden="true" className="vhs-mark" style={{left:`${x*100}%`,top:`${(y-start)/fraction*100}%`,width:`${width*100}%`,height:`${height/fraction*100}%`}} />
    </div> : <img className="vhs-full" src={src} alt={label} />}
    <figcaption>{label}</figcaption>
    <details className="vhs-original"><summary>{L('See full screen','Ver pantalla completa')}</summary><img className="vhs-full" src={src} alt={label} loading="lazy" /></details>
  </figure>
}
function StatusRows({ data, scopes }) {
  const labels = metricLabels()
  return <ul className="vhs-metrics">{metricStatus(data, scopes).map(([id,ok])=><li key={id}><span>{labels[id]}</span><span className={ok?'vhs-ok':'vhs-muted'}>{ok?'✓ ': '○ '}{ok ? (id === 'workouts' ? data.workoutCount.toLocaleString() + ' ' + L('received', 'recibidos') : L('Received','Recibidos')) : L('No data yet','Sin datos todavía')}</span></li>)}</ul>
}
function Help({ children }) {return <details className="vhs-help"><summary>{L('Need help?','¿Necesitas ayuda?')}</summary><div>{children}</div></details>}
function Primary({ children, ...props }) { return <Button variant="primary" {...props}>{children}</Button> }
function Footer({ back, close, busy, children }) { return <footer className="vhs-footer">{children}<div className="vhs-nav">{back&&<Button variant="ghost" disabled={busy} onClick={back}>{t('Back')}</Button>}<Button variant="ghost" disabled={busy} onClick={close}>{L('Save and exit','Guardar y salir')}</Button></div></footer> }
function History({ close, back }) {
  const [step,setStep]=useState(0),[days,setDays]=useState(30)
  const heading=useRef(null)
  useLayoutEffect(()=>{heading.current?.closest('.sheet, .center')?.scrollTo?.(0,0);heading.current?.focus({preventScroll:true})},[step])
  const title=[L('Choose a date range','Elige el periodo'),L('Open historical sync','Abre la sincronización histórica'),L('Set the dates','Selecciona las fechas'),L('Start the import','Inicia la importación')][step]
  return <section className="vhs"><header><p className="vhs-eyebrow">{L('OPTIONAL · HISTORY','OPCIONAL · HISTORIAL')} · {step+1}/4</p><h3 ref={heading} tabIndex={-1}>{title}</h3></header>
    {step===0&&<><p>{L('Choose the period for the sleep and workouts you want to import from Apple Health.','Elige el periodo del sueño y los entrenamientos que quieres importar de Apple Salud.')}</p><label>{L('How far back?','¿Cuántos días?')}<select className="input" value={days} onChange={e=>setDays(Number(e.target.value))}>{[30,90,365].map(n=><option key={n} value={n}>{n} {L('days','días')}</option>)}</select></label><Help>{L('For older records, HealthySync may need permission to access all recorded data in Apple Health.','Para registros más antiguos, HealthySync puede necesitar permiso para leer todo el historial de Apple Salud.')}</Help></>}
    {step===1&&<><p>{L('In HealthySync, tap Sync historical data.','En HealthySync, pulsa Sync historical data.')}</p><Crop name="history" label="Sync historical data"/></>}
    {step===2&&<><p>{L('Enter the following dates in HealthySync:','Introduce estas fechas en HealthySync:')}</p><div className="vhs-panel"><strong>Start Date</strong><span>{fmtDate(dayOffset(todayISO(),-days),true,true)}</span><strong>End Date</strong><span>{L('Today','Hoy')}</span><strong>Data detail</strong><span>Daily summaries</span></div><Crop name="dates" label="Start Date / End Date"/></>}
    {step===3&&<><p>{L('Tap Keep Screen On & Sync. Leave HealthySync open until Historical Sync Complete appears.','Pulsa Keep Screen On & Sync. Deja HealthySync abierto hasta ver Historical Sync Complete.')}</p><Crop name="historical" label="Keep Screen On & Sync"/><Help>{L('If it fails, try a shorter date range.','Si falla, intenta con un periodo más corto.')}</Help></>}
    <Footer close={close} back={step?()=>setStep(step-1):back}><Primary onClick={()=>{if(step<3)setStep(step+1);else{refreshHealthWorkouts();closeThenNav(close,'/history')}}}>{step===3?L('View workout history','Ver historial de entrenamientos'):L('Continue','Continuar')}</Primary>{step === 3 && <Button onClick={() => { refreshHealthWorkouts(); closeThenNav(close, '/home') }}>{L('View sleep chart','Ver gráfica de sueño')}</Button>}</Footer>
  </section>
}

// The host owns the session, API, feature flag and the existing owner guard.
export default function HealthSyncWizard({close,onConnect,showHistory=false,useHealthSync,request}) {
  const owner=useStore(s=>s.user?.id)
  const autoSync=useStore(s=>s.config?.smartSync) && !MOBILE && isHealthSyncIPhone()
  const [refresh,setRefresh]=useState(0)
  const state=useHealthSync(true,7,1,refresh,true), data=state?.data
  const [draft,setDraft]=useState(null),[initialized,setInitialized]=useState(false)
  const [scopes,setScopes]=useState(DEFAULT_SCOPES),[credential,setCredential]=useState(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[copyResult,setCopyResult]=useState('')
  const [history,setHistory]=useState(showHistory),[deleteCheck,setDeleteCheck]=useState(false)
  const heading=useRef(null), lock=useRef(false), alive=useRef(true)
  const activeOwner=()=>!!owner&&useStore.getState().user?.id===owner
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const storage=()=>{try{return globalThis.localStorage}catch{return null}}
  const update=next=>{setDraft(next);saveGuide(storage(),owner,next)}
  const reload=()=>setRefresh(n=>n+1)
  useEffect(()=>{
    if(initialized||!data)return
    setScopes(data.scopes?.length?data.scopes:DEFAULT_SCOPES)
    const saved=readGuide(storage(),owner)
    const initial=firstGuide(data,saved)
    setDraft(initial); saveGuide(storage(),owner,initial); setInitialized(true)
  },[data,initialized,owner])
  const step=draft?.step, index=STEPS.indexOf(step)
  const go=(next,extra={})=>{setError('');setCopyResult('');update({...draft,...extra,step:next})}
  const next=()=>go(STEPS[index+1])
  const back=()=>go(STEPS[Math.max(0,index-1)])
  useLayoutEffect(()=>{heading.current?.closest('.sheet, .center')?.scrollTo?.(0,0);heading.current?.focus({preventScroll:true})},[step,history])
  // Refresh only while verifying, on return to VANT and while visible. No new health upload is initiated here.
  useEffect(()=>{
    if(step!=='verify')return
    const check=()=>{if(document.visibilityState!=='hidden')reload()}
    check()
    const id=setInterval(check,15000)
    return()=>clearInterval(id)
  },[step])
  useEffect(()=>{
    if(step==='verify'&&!state?.error&&received(data,draft?.baseline)){
      update({...draft,step:'success'});setCredential(null);refreshHealthWorkouts()
    }
  },[step,data,state?.error])
  async function task(fn){
    if(lock.current||!activeOwner())return
    lock.current=true;setBusy(true);setError('')
    try{await fn()}catch{if(alive.current&&activeOwner())setError(L('Could not complete the request. Try again.','No se pudo completar la solicitud. Intenta nuevamente.'))}
    finally{lock.current=false;if(alive.current&&activeOwner())setBusy(false)}
  }
  const valid=()=>alive.current&&activeOwner()
  const issue=()=>task(async()=>{
    const baseline=data?.lastSync??null
    const result=await request('/connect','POST',{consent:true,scopes})
    if(!valid())return
    if(typeof result?.token!=='string'||typeof result?.url!=='string')throw Error('invalid credentials')
    setCredential(result);go('url',{baseline,pasted:false});onConnect?.();reload()
  })
  const copy=async(field)=>{
    if(!credential||!activeOwner())return
    try{const ok=await copyText(credential[field]);if(valid())setCopyResult(ok?'ok':'failed')}
    catch{if(valid())setCopyResult('failed')}
  }
  const start=()=>{setScopes(data?.scopes?.length?data.scopes:DEFAULT_SCOPES);setCredential(null);update({step:'intro',baseline:data?.lastSync??null,pasted:false})}
  const finish=()=>{setCredential(null);update(null);close()}
  const openHistory=()=>{update(null);setCredential(null);setHistory(true)}
  if(history)return <History close={close} back={()=>setHistory(false)}/>
  if(!initialized)return <section className="vhs"><h3>VANT Connect · Apple Health</h3><p role="status">{state?.error?L('Could not reach VANT.','No se pudo conectar con VANT.'):L('Loading…','Cargando…')}</p>{state?.error&&<Button onClick={reload}>{L('Retry','Reintentar')}</Button>}<Button variant="ghost" onClick={close}>{t('Close')}</Button></section>
  if(!step)return <section className="vhs"><header><p className="vhs-eyebrow">VANT CONNECT</p><h3>{L('Apple Health connection','Conexión con Apple Salud')}</h3><p role="status">{state?.error?L('Could not refresh the connection.','No se pudo actualizar la conexión.'):data?.connected?(data.verifiedAt&&data.lastData?L('Connected · data received','Conectado · datos recibidos'):L('Code created · waiting for HealthySync data','Código creado · esperando datos de HealthySync')):L('Disconnected','Desconectado')}</p></header>
    {data?.lastSync!=null&&<p className="vhs-muted">{L('Last upload with records','Última recepción de registros')}: {new Date(data.lastSync).toLocaleString()}</p>}
    {data?.lastData!=null&&<p className="vhs-muted">{L('Latest recorded measurement','Medición más reciente')}: {new Date(data.lastData).toLocaleString()}</p>}
    {autoSync && data?.connected && <AutoSyncSettings owner={owner} />}
    {data?.connected&&<p className="vhs-muted">{L('The list shows what you allowed in VANT. To check iPhone permissions, open Health → profile → Apps → HealthySync.', 'La lista muestra lo que autorizaste en VANT. Para revisar los permisos del iPhone, abre Salud → perfil → Apps → HealthySync.')}</p>}
    {data?.connected&&<><StatusRows data={data} scopes={data.scopes||scopes}/>{data.scopes?.includes('workouts') && !data.workoutCount && <p className="vhs-muted">
      {L('VANT history also includes sessions logged in the app. To send Apple Health workouts, check that Workouts is selected in HealthySync and import a date range that contains a workout.', 'El historial de VANT también incluye sesiones registradas en la app. Para enviar entrenamientos de Apple Salud, comprueba que Workouts esté activado en HealthySync e importa un periodo en el que hayas entrenado.')}
    </p>}<Primary onClick={openHistory}>{L('Import past sleep and workouts','Importar sueño y entrenamientos anteriores')}</Primary><Button onClick={()=>{reload();refreshHealthWorkouts()}}>{t('Refresh received data')}</Button><Button variant="ghost" onClick={start}>{L('Reconfigure connection','Reconfigurar conexión')}</Button><Help>{L('HealthySync sends data when iOS allows it. To send now, use Sync Last 24 Hours in HealthySync.','HealthySync envía datos cuando iOS lo permite. Para enviar ahora, pulsa Sync Last 24 Hours en HealthySync.')}</Help><Button disabled={busy} onClick={()=>task(async()=>{await request('/disconnect','POST');if(valid()){setCredential(null);update(null);reload()}})}>{t('Disconnect')}</Button></>}
    <GuideVideo/>
    {!data?.connected&&<Primary onClick={start}>{L('Connect Apple Health','Conectar Apple Salud')}</Primary>}
    {(data?.connected||data?.disconnected||data?.lastSync)&&<Button variant="ghost" disabled={busy} onClick={()=>setDeleteCheck(v=>!v)}>{t('Delete imported health data')}</Button>}
    {deleteCheck&&<div className="vhs-panel" role="group" aria-label={t('Delete imported health data')}><p>{t('This removes the Apple Health data in VANT and revokes the token.')}</p><Button disabled={busy} onClick={()=>task(async()=>{await request('','DELETE');if(valid()){setDeleteCheck(false);setCredential(null);update({step:'intro',baseline:null,pasted:false});refreshHealthWorkouts();reload()}})}>{t('Delete')}</Button><Button variant="ghost" onClick={()=>setDeleteCheck(false)}>{t('Cancel')}</Button></div>}
    {error&&<p role="alert">{error}</p>}<Button variant="ghost" disabled={busy} onClick={close}>{t('Close')}</Button>
  </section>
  const recovery=scopes.includes('recovery'), rich=scopes.some(s=>['recovery','activity','body','advanced'].includes(s))
  const phase=index<=2?0:index<=6?1:2
  const titles={intro:L('Connect your Apple Health','Conecta tu Apple Salud'),install:L('Install HealthySync','Instala HealthySync'),destination:L('Choose My own backend','Selecciona My own backend'),consent:L('Choose what to share','Elige qué compartir'),url:L('Copy the VANT address','Copia la dirección de VANT'),token:L('Copy your private code','Copia tu código privado'),test:L('Test the connection','Comprueba la conexión'),fitness:L('Choose your health data','Elige los datos de Salud'),permissions:L('Allow access','Autoriza los permisos'), 'access-history':L('Allow past data','Permite el acceso al historial'),sync:L('Send your first data','Envía tus primeros datos'),verify:L('Checking your data','Comprobando tus datos'),success:L('You’re connected!','¡Ya estás conectado!')}
  const app=['intro','consent','verify','success'].includes(step)?'VANT':['url','token'].includes(step)?'VANT → HealthySync':step==='install'?'App Store → HealthySync':['permissions','access-history'].includes(step)?'Apple Health':'HealthySync'
  let content,action=L('Continue','Continuar'),onAction=next,disabled=busy,showBack=index>0&&step!=='success'
  switch(step){
    case 'intro':content=<><GuideVideo/><div className="vhs-hero" aria-hidden="true">♥ <span>↔</span> VANT</div><p>{L('Bring your workouts, sleep and recovery into VANT. Set it up once and stay in control of what you share.','Reúne tus entrenamientos, sueño y recuperación en VANT. Configúralo una vez y controla qué compartes.')}</p><div className="vhs-panel"><strong>{L('You need an iPhone with iOS 17 or later','Necesitas un iPhone con iOS 17 o posterior')}</strong><span>{L('HealthySync is a separate free app.','HealthySync es una aplicación gratuita e independiente.')}</span></div></>;action=L('Get started','Comenzar');break
    case 'install':content=<><p>{L('Download HealthySync, open it and tap Continue.','Descarga HealthySync, ábrela y pulsa Continue.')}</p><a className="btn tinted vhs-store" href={STORE} target="_blank" rel="noreferrer">{L('Download HealthySync','Descargar HealthySync')}</a><Crop name="welcome" label="Continue"/><Help>{L('Already installed? Skip the download and continue.','¿Ya la tienes? Omite la descarga y continúa.')}</Help></>;action=L('HealthySync is installed','Ya instalé HealthySync');break
    case 'destination':content=<><p>{L('In HealthySync, choose My own backend. Leave that screen open and return to VANT.','En HealthySync, elige My own backend. Deja esa pantalla abierta y regresa a VANT.')}</p><Crop name="destination" label="My own backend"/><Help>{L('If you already configured the app, open Settings → Storage Destination. Do not choose hosted storage.','Si ya configuraste la app, abre Settings → Storage Destination. No elijas el almacenamiento alojado.')}</Help></>;action=L('I selected it','Ya lo seleccioné');break
    case 'consent':content=<><p>{L('Select only the data you want to share with your private VANT profile.','Selecciona únicamente los datos que deseas compartir con tu perfil privado de VANT.')}</p><fieldset className="vhs-scopes" disabled={busy}><legend>{L('Data categories','Categorías de datos')}</legend>{Object.entries(scopeLabels()).map(([id,[label,desc]])=><label key={id}><input type="checkbox" checked={scopes.includes(id)} onChange={e=>setScopes(old=>e.target.checked?[...old,id]:old.filter(v=>v!==id))}/><span><strong>{label}</strong><small>{desc}</small></span></label>)}</fieldset><p className="vhs-muted">{L('By accepting, you authorize VANT to store the selected data. Disconnect or delete it any time.','Al aceptar, autorizas a VANT a guardar los datos seleccionados. Puedes desconectar o borrarlos cuando quieras.')}</p>{data?.connected&&<p role="note" className="vhs-warning">{L('Accepting creates a new private code and invalidates the old one.','Al aceptar se crea un código privado nuevo y el anterior deja de funcionar.')}</p>}</>;action=L('Accept and continue','Aceptar y continuar');onAction=issue;disabled=busy||!data||!!state?.error||!scopes.length;break
    case 'url':case 'token':{
      const isUrl=step==='url',field=isUrl?'url':'token',label=isUrl?'Backend URL':'Auth token'
      content=<><p>{isUrl?L('Copy the address below, switch to HealthySync and paste it into Backend URL.','En HealthySync, pega la dirección en Backend URL. Después regresa a VANT.'):L('Copy the private code, switch to HealthySync and paste it into Auth token.','En HealthySync, pega el código en Auth token. Después regresa a VANT.')}</p>{credential?<><Button onClick={()=>copy(field)}>{copyResult==='ok'?L('Copied ✓','Copiado ✓'):isUrl?L('Copy VANT address','Copiar dirección de VANT'):L('Copy private code','Copiar código privado')}</Button><input className="input" aria-label={label} readOnly type={isUrl?'text':'password'} value={credential[field]} autoComplete="off"/>{copyResult==='failed'&&<p role="alert">{L('Copy failed. Try again.','No se pudo copiar. Intenta otra vez.')}</p>}</>:<div className="vhs-panel"><strong>{L('Your private code is not stored in VANT on this device.','Tu código privado no se guarda en VANT en este dispositivo.')}</strong><p>{L('If both values are already pasted, continue to the test. Otherwise generate a new code.','Si ya pegaste ambos valores, continúa a la prueba. Si no, genera un código nuevo.')}</p><Button onClick={()=>go('consent')}>{L('Generate a new code','Generar un código nuevo')}</Button><Button variant="ghost" onClick={()=>go('test',{pasted:true})}>{L('Both values are pasted','Ya pegué ambos valores')}</Button></div>}<Crop name={step} label={label}/><Help>{L('Press and hold the field, then tap Paste. Keep the code private.','Mantén presionado el campo y pulsa Pegar. No compartas el código privado.')}</Help></>
      action=isUrl?L('Address pasted','Ya pegué la dirección'):L('Code pasted','Ya pegué el código');disabled=busy;onAction=()=>go(!credential?'test':isUrl?'token':'test',{pasted:!isUrl||!credential});break}
    case 'test':content=<><p>{L('Tap Save and Test. When the green confirmation appears, tap Continue.','Pulsa Save and Test. Cuando aparezca la confirmación verde, pulsa Continue.')}</p><Crop name="test" label="Save and Test"/><Help><p>{L('If the test fails, try again once. Check internet access and both copied values.','Si falla, reintenta una vez. Revisa internet y los dos valores copiados.')}</p><details><summary>{L('See error and success examples','Ver ejemplos de error y confirmación')}</summary><img className="vhs-full" src={connectionError} alt={L('Connection error','Error de conexión')}/><img className="vhs-full" src={connectionSuccess} alt={L('Connection accepted','Conexión aceptada')}/></details><Button onClick={()=>go(credential?'url':'consent')}>{L('Check connection details','Revisar datos de conexión')}</Button></Help></>;action=L('The test was accepted','Apareció el mensaje verde');onAction=()=>{setCredential(null);next()};break
    case 'fitness':content=<><p>{rich?L('Select Fitness, then Allow Health Access. Do not select Everything.','Selecciona Fitness y después Allow Health Access. No elijas Everything.'):L('Select Core, then Allow Health Access.','Selecciona Core y después Allow Health Access.')}</p>{rich?<Crop name="fitness" label="Fitness"/>:<img className="vhs-full" src={fitness} alt="Core / Fitness / Everything"/>}{recovery&&<p className="vhs-muted">{L('For breathing rate, also select Respiratory → Respiratory Rate.','Para frecuencia respiratoria, activa también Respiratory → Respiratory Rate.')}</p>}<Help>{L('Already configured? Open Settings → Health Data, select the categories you want, then Save selection.','¿Ya configuraste HealthySync? Abre Settings → Health Data, selecciona las categorías deseadas y pulsa Save selection.')}</Help></>;action=L('I selected the data','Ya seleccioné los datos');break
    case 'permissions':content=<><p>{L('Turn on only the permissions for the categories you chose. Then tap Continue.','Activa únicamente los permisos de las categorías que elegiste y pulsa Continue.')}</p><div className="vhs-panel vhs-permissions">{scopes.includes('workouts')&&<span>Workouts · Heart Rate · Active Energy · {L('Distance types you use','Tipos de distancia que uses')}</span>}{recovery&&<span>Sleep · Heart Rate Variability · Resting Heart Rate · Respiratory Rate</span>}{scopes.includes('activity')&&<span>Steps · Active Energy · Exercise Time</span>}{scopes.includes('body')&&<span>Weight</span>}{scopes.includes('advanced')&&<span>{L('Selected advanced metrics (if available)','Métricas avanzadas elegidas (si están disponibles)')}</span>}</div><Crop name="access" label="Continue"/><Help>{L('The list depends on your device and selection. You can change permissions in Apple Health → profile → Apps → HealthySync.','La lista depende de tu dispositivo y selección. Puedes cambiar los permisos en Apple Salud → perfil → Apps → HealthySync.')}</Help></>;action=L('I allowed access','Ya concedí los permisos');break
    case 'access-history':content=<><p>{L('If this screen appears, choose Past 30 Days and Future Data, then Allow. If it does not appear, continue.','Si aparece esta pantalla, elige Past 30 Days and Future Data y pulsa Allow. Si no aparece, continúa.')}</p><Crop name="historyPermission" label="Past 30 Days and Future Data / Allow"/><Help>{L('Choose All Recorded Data and Future Data only if you want to import older records.','Elige All Recorded Data and Future Data solo si deseas importar registros más antiguos.')}</Help></>;break
    case 'sync':content=<><p>{L('In HealthySync, go to Settings → Health Data, turn Include workout GPS routes off and tap Save selection.', 'En HealthySync, abre Settings → Health Data, desactiva Include workout GPS routes y pulsa Save selection.')}</p><p>{L('In Dashboard → First Apple Health Sync, tap Keep Screen On & Sync. Wait for the initial card to disappear, then return to VANT.', 'En Dashboard → First Apple Health Sync, pulsa Keep Screen On & Sync. Espera a que desaparezca la tarjeta de sincronización inicial y vuelve a VANT.')}</p>{autoSync && <AutoSyncSettings owner={owner} />}<Help>{L('If the initial card has already disappeared, use Sync Last 24 Hours to send recent records.', 'Si la tarjeta inicial ya desapareció, usa Sync Last 24 Hours para enviar registros recientes.')}</Help></>;action=L('The sync finished','Terminó la sincronización');break
    case 'verify':content=<><p role="status" aria-live="polite">{state?.error?L('Could not contact VANT.','No se pudo contactar con VANT.'):L('Waiting for usable data from HealthySync.','Esperando datos utilizables de HealthySync.')}</p><div className="vhs-panel"><strong>{L('No new data yet','Aún no hay datos nuevos')}</strong><span>{L('We check automatically while this screen is open.','Comprobamos automáticamente mientras esta pantalla está abierta.')}</span></div><Help><p>{L('Open HealthySync and repeat Sync Last 24 Hours. If you have no recent data, try historical sync with a known date range. Check Health permissions.','Abre HealthySync y repite Sync Last 24 Hours. Si no tienes registros recientes, prueba el historial con fechas conocidas. Revisa los permisos de Salud.')}</p><Button onClick={()=>go('sync')}>{L('Review synchronization','Revisar sincronización')}</Button><Button onClick={()=>go('consent')}>{L('Reconnect with a new code','Reconectar con un código nuevo')}</Button></Help></>;action=L('Check again','Comprobar otra vez');onAction=()=>{reload();refreshHealthWorkouts()};break
    case 'success':content=<><div className="vhs-success-icon" aria-hidden="true">✓</div><p role="status">{L('VANT received usable Apple Health data. Missing metrics may arrive later if your device records them.','VANT recibió datos utilizables de Apple Salud. Las métricas pendientes pueden llegar después si tu dispositivo las registra.')}</p><StatusRows data={data} scopes={scopes}/><Button onClick={openHistory}>{L('Import history (optional)','Importar historial (opcional)')}</Button><Help>{L('HealthySync → Settings → Sync Controls → Background Sync → Hourly best-effort. iOS determines when background sync runs.','HealthySync → Settings → Sync Controls → Background Sync → Hourly best-effort. iOS decide cuándo se ejecuta la sincronización.')}</Help></>;action=L('Finish','Finalizar');onAction=finish;break
  }
  // Never take the user backwards into secret-entry screens once the credential is discarded.
  const goBack=()=>{if(step==='fitness'&&!credential)go('test',{pasted:true});else back()}
  return <section className="vhs"><header className="vhs-header"><p className="vhs-eyebrow">VANT CONNECT / APPLE HEALTH</p><div className="vhs-progress" aria-label={L('Setup progress','Progreso de configuración')}>{[L('Install','Instalación'),L('Connect','Conexión'),L('Sync','Sincronización')].map((p,i)=><div key={i} className={i<=phase?'active':''} aria-current={i===phase?'step':undefined}><i/><span>{p}</span></div>)}</div><p className="vhs-step">{step==='success'?L('Complete','Completado'):`${L('Step','Paso')} ${Math.min(index+1,12)}/12`} · {app}</p><h3 tabIndex={-1} ref={heading}>{titles[step]}</h3></header><div className="vhs-content" key={step}>{content}</div>{error&&<p role="alert" className="vhs-warning">{error}</p>}{step==='intro'&&(data?.connected||data?.disconnected||data?.lastSync!=null)&&<Button variant="ghost" onClick={()=>update(null)}>{L('Manage existing connection','Administrar conexión existente')}</Button>}<Footer close={step==='success'?finish:close} back={showBack?goBack:null} busy={busy}><Primary disabled={disabled} onClick={onAction}>{busy?L('Please wait…','Procesando…'):action}</Primary></Footer></section>
}
