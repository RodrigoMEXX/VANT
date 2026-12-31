import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { getLang, t } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import { closeThenNav } from '../lib/nav.js'
import { dayOffset, refreshHealthWorkouts } from '../lib/use-healthsync-workouts.js'
import { useSmartSync as useLegacySmartSync } from '../lib/smart-sync-legacy.js'
import { AUTOSYNC_ENGINE_INSTALL, AUTOSYNC_INSTALL, AUTOSYNC_RUN, useSmartSyncScope } from '../lib/smart-sync.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { DEMO } from '../lib/demo.js'
import { trapTab } from '../lib/focus-trap.js'
import { STEPS, DEFAULT_SCOPES, readGuide, saveGuide, firstGuide, received, metricStatus } from '../lib/healthsync-guide-state.js'
import welcome from '../assets/healthsync-guide/welcome.jpg'
import destination from '../assets/healthsync-guide/destination-choice.jpg'
import fitness from '../assets/healthsync-guide/fitness.jpg'
import access from '../assets/healthsync-guide/health-access.jpg'
import historyPermission from '../assets/healthsync-guide/history-permission.jpg'
import dashboard from '../assets/healthsync-guide/dashboard.jpg'
import historical from '../assets/healthsync-guide/historical.jpg'
import destinationForm from '../assets/healthsync-guide/destination-form.jpg'
import connectionSuccess from '../assets/healthsync-guide/connection-success.jpg'
import accessConfirm from '../assets/healthsync-guide/health-access-confirm.jpg'
import routes from '../assets/healthsync-guide/gps-routes.jpg'
import syncLast24h from '../assets/healthsync-guide/sync-last-24h.jpg'
import verifiedConnection from '../assets/healthsync-guide/verified-connection.jpg'
import syncProgress from '../assets/healthsync-guide/sync-progress.jpg'
import { GuideHero, GuideVisual } from './HealthSyncGuideVisual.jsx'
import './HealthSyncWizard.css'
import { ConnectSyncPilot } from './ConnectSyncPilot.jsx'
import { ActuallyHealthPilot } from './ActuallyHealthPilot.jsx'

// New microcopy is bilingual; other locales use English, matching the actual HealthySync UI.
const es = () => /^es(?:-|$)/i.test(getLang())
const L = (en, spanish) => es() ? spanish : en
const STORE = 'https://apps.apple.com/mx/app/healthysync/id6776575569'
const settingsTarget = () => 'missing'
const guideStorage = () => { try { return globalThis.localStorage } catch { return null } }
function AutoSyncSettings() {
  const sync = useLegacySmartSync({ enabled: true, lookup: settingsTarget, targetKey: 'settings' })
  return <details>
    <summary tabIndex={0}>{t('Set up AutoSync')}</summary>
    <p>{L('First-time setup only: install the engine, then the wrapper. Run the wrapper once with your iPhone unlocked and accept any iOS permissions. You do not need personal automations.', 'Solo la primera vez: instala el motor y luego el wrapper. Ejecútalo una vez con el iPhone desbloqueado y acepta los permisos que pida iOS. No necesitas automatizaciones personales.')}</p>
    <p><a href={AUTOSYNC_ENGINE_INSTALL} target="_blank" rel="noreferrer">{L('Install engine', 'Instalar motor')}</a>
      {' · '}<a href={AUTOSYNC_INSTALL} target="_blank" rel="noreferrer">{L('Install wrapper', 'Instalar wrapper')}</a>
      {' · '}{sync.pending ? <span role="status">{t('Checking for new records…')}</span>
        : <a href={AUTOSYNC_RUN} onClick={sync.launch}>{L('Sync now', 'Sincronizar ahora')}</a>}
      {' · '}<a href={STORE} target="_blank" rel="noreferrer">HealthySync</a></p>
  </details>
}
// Crop coordinates refer to the original image, not the rendered phone. Keep the original accessible.
const physical = (src, top, bottom, x, y, width, height) => [
  src,375,812,top/812,(bottom-top)/812,x/375,y/812,width/375,height/812,
]
const crops = {
  welcome: physical(welcome, 729, 800, 24, 743, 327, 49),
  destination: physical(destination, 274, 399, 24, 290, 327, 97),
  url: physical(destinationForm, 403, 493, 40, 446, 295, 33),
  token: physical(destinationForm, 486, 556, 40, 518, 295, 34),
  test: physical(destinationForm, 547, 628, 40, 564, 295, 48),
  accepted: physical(connectionSuccess, 562, 782, 24, 725, 327, 48),
  fitness: physical(fitness, 423, 520, 20, 436, 335, 75),
  accessButton: physical(fitness, 690, 785, 20, 725, 335, 48),
  access: physical(access, 401, 483, 22, 417, 331, 51),
  accessConfirm: physical(accessConfirm, 579, 722, 42, 594, 290, 53),
  historyPermission: physical(historyPermission, 440, 722, 23, 455, 329, 101),
  routes: physical(routes, 565, 726, 284, 577, 63, 27),
  progress: physical(syncProgress, 652, 781, 20, 670, 335, 33),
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
const scopeRows = scopes => scopes.map(id=>[id,...(scopeLabels()[id]||[])]).filter(([,label])=>label)
const metricLabels = () => ({workouts:L('Apple Health workouts','Entrenamientos de Apple Salud'),hrv:L('Heart rate variability','Variabilidad cardíaca (VFC)'),resting:L('Resting heart rate','Pulso en reposo'),sleep:L('Sleep','Sueño'),respiratory:L('Respiratory rate','Frecuencia respiratoria'),activity:L('Daily activity','Actividad diaria'),body:L('Body weight','Peso corporal'),advanced:L('Advanced metrics','Métricas avanzadas')})
function GuideVideo() {
  const [open, setOpen] = useState(false)
  const src = `${import.meta.env.BASE_URL}guides/healthsync-guide.mp4`
  return <details className="vhs-help vhs-video" data-healthsync-video onToggle={event => setOpen(event.currentTarget.open)}>
    <summary tabIndex={0}>{L('Watch the setup video (in English)', 'Ver video de conexión (en inglés)')}</summary>
    {open && <div><video controls playsInline preload="none" src={src} aria-label={L('HealthySync setup video', 'Video para conectar HealthySync')} />
      <a href={src} target="_blank" rel="noreferrer">{L('Open video separately', 'Abrir video por separado')}</a></div>}
  </details>
}
function Crop({ name, label }) {
  const [src] = crops[name]
  return <GuideVisual name={name} caption={L('Illustration','Ilustración')} scrollHint={L('Scroll to the bottom','Desliza hasta abajo')}
    reference={<details className="vhs-original"><summary tabIndex={0}>{L('See real screen','Ver pantalla real')}</summary><img className="vhs-full" src={src} alt={label} loading="lazy" /></details>}/>
}
function Illustration(props){return <GuideVisual {...props} caption={L('Illustration','Ilustración')} scrollHint={L('Scroll to the bottom','Desliza hasta abajo')}/>}
function Hero(props){return <GuideHero {...props}/>}
// These are already anonymized excerpts, not full-screen captures. Do not
// offer a full-screen expansion or present the example as account status.
function GuideReference({ src, label, caption = label }) {
  return <details className="vhs-original"><summary tabIndex={0}>{L('See real screen','Ver pantalla real')}</summary><figure className="vhs-figure">
    <img className="vhs-full vhs-reference" src={src} alt={label} loading="lazy" />
    <figcaption>{caption}</figcaption>
  </figure></details>
}
function StatusRows({ data, scopes }) {
  const labels = metricLabels()
  return <>
    <p className="vhs-muted">{L('Data available in your account. The list may include previously imported data.', 'Datos disponibles en tu cuenta. La lista puede incluir datos importados anteriormente.')}</p>
    <ul className="vhs-metrics">{metricStatus(data, scopes).map(([id, ok]) => {
      const label = id === 'workouts' && ok
        ? data.workoutCount.toLocaleString() + ' ' + L('available', 'disponibles')
        : L('Data available', 'Datos disponibles')
      return <li key={id}><span>{labels[id]}</span><span className={ok ? 'vhs-ok' : 'vhs-muted'}>
        {ok ? '✓ ' + label : '○ ' + L('No data yet', 'Sin datos todavía')}
      </span></li>
    })}</ul>
  </>
}
function Help({ children, detailsRef }) {return <details ref={detailsRef} className="vhs-help"><summary tabIndex={0}>{L('Need help?','¿Necesitas ayuda?')}</summary><div>{children}</div></details>}
function Primary({ children, ...props }) { return <Button variant="primary" {...props}>{children}</Button> }
function Footer({ back, close, busy, children }) { return <footer className="vhs-footer">{children}<div className="vhs-nav">{back&&<Button variant="ghost" disabled={busy} onClick={back}>{t('Back')}</Button>}<Button variant="ghost" disabled={busy} onClick={close}>{L('Save and exit','Guardar y salir')}</Button></div></footer> }
// Only a literal visual mask enters the document. The actual value exists
// exclusively in the existing in-memory credential and clipboard callback.
function CredentialCopyCard({ field, result, onCopy }) {
  const isUrl=field==='url', copied=result==='ok', pending=result==='pending'
  const label=isUrl?L('Copy VANT address','Copiar dirección de VANT'):L('Copy private code','Copiar código privado')
  return <div className="vhs-copy-card" data-vhs-secret={field} data-copy-state={result||'ready'}>
    <div className="vhs-copy-label"><Icon name={isUrl?'link':'lock'} size={19}/><strong>{isUrl?L('Your VANT address','Tu dirección de VANT'):L('Your private code','Tu código privado')}</strong></div>
    <div className="vhs-copy-field">
      <span className="vhs-copy-mask" aria-hidden="true">{isUrl?'https://••••••••••':'••••••••••••••••'}</span>
      <Button variant="primary" className="vhs-copy-action" aria-label={label} disabled={pending} onClick={onCopy}>
        <Icon name={copied?'check':'copy'} size={19}/>{pending?L('Copying…','Copiando…'):copied?L('Copied','Copiado'):label}
      </Button>
    </div>
    {copied?<p role="status" className="vhs-copy-status">{L('Copied to clipboard.','Copiado al portapapeles.')}</p>
      : result==='failed'?<p role="alert" className="vhs-copy-error">{L('Copy failed. Try again.','No se pudo copiar. Intenta otra vez.')}</p>
      : null}
  </div>
}
function GuidedFooter({back,busy,children}) {
  return <footer className="vhs-footer vhs-footer-compact">
    {back&&<Button className="vhs-back" variant="ghost" disabled={busy} onClick={back} aria-label={L('Back','Atrás')}><Icon name="chevronLeft" size={24}/></Button>}
    {children}
  </footer>
}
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
export default function HealthSyncWizard({close,onConnect,showHistory=false,manageOnly=false,useHealthSync,request}) {
  const owner=useStore(s=>s.user?.id)
  const contextual = useStore(s=>s.config?.contextualSmartSync === true)
  const autoSync = !!useSmartSyncScope(!contextual)
  const [refresh,setRefresh]=useState(0)
  const [checked,setChecked]=useState(false)
  const state=useHealthSync(true,7,1,refresh,true), data=state?.data
  const [draft,setDraft]=useState(()=>manageOnly?null:readGuide(guideStorage(),owner)),[initialized,setInitialized]=useState(false)
  const [editedScopes,setEditedScopes]=useState(null),[credential,setCredential]=useState(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[copyResult,setCopyResult]=useState('')
  const [history,setHistory]=useState(showHistory&&!manageOnly),[deleteCheck,setDeleteCheck]=useState(false)
  const [direction,setDirection]=useState('forward')
  const heading=useRef(null), scroll=useRef(null), lock=useRef(false), alive=useRef(true)
  const restoreVerifyFocus = useRef(false)
  const copyEpoch=useRef(0)
  const verifyHelpRef = useCallback(node => {
    if (!node) return
    return () => { restoreVerifyFocus.current = node.contains(document.activeElement) }
  }, [])
  const activeOwner=()=>!!owner&&useStore.getState().user?.id===owner
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const update=next=>{setDraft(next);saveGuide(guideStorage(),owner,next)}
  const reload=()=>setRefresh(n=>n+1)
  const statusReady = !!data && !state?.pending && !state?.error
  const savedScopes = statusReady && Array.isArray(data.scopes) ? data.scopes : []
  const authorizedScopes = statusReady && data.connected && savedScopes.length ? savedScopes : null
  const consentScopes = !statusReady ? [] : editedScopes ?? (savedScopes.length || data.connected ? savedScopes : DEFAULT_SCOPES)
  useEffect(()=>{
    if(initialized||!statusReady)return
    if (!manageOnly&&!draft) update(firstGuide(data,null))
    if (manageOnly&&showHistory&&data.connected) setHistory(true)
    setInitialized(true)
  },[statusReady,data,initialized,owner])
  const step=manageOnly?null:draft?.step, index=STEPS.indexOf(step)
  const inactive = statusReady && data.connected === false
  const needsReconnect = inactive && index >= STEPS.indexOf('url') && step !== 'verify'
  const scopeGate = step === 'consent' ? !statusReady
    : index >= STEPS.indexOf('url') && step !== 'verify' && !authorizedScopes && !needsReconnect
  useEffect(()=>{
    if(inactive) setCredential(null)
  },[inactive])
  const go=(next,extra={})=>{
    copyEpoch.current++
    setDirection(STEPS.indexOf(next)<index?'back':'forward')
    setError('')
    setCopyResult('')
    if(next==='verify' && step!=='verify') {setChecked(false);reload()}
    update({...draft,...extra,step:next})
  }
  const next=()=>go(STEPS[index+1])
  const back=()=>go(STEPS[Math.max(0,index-1)])
  useLayoutEffect(()=>{
    if (scroll.current) scroll.current.scrollTop = 0
  },[step,history,needsReconnect])
  useLayoutEffect(() => {
    if (step === 'verify' && !authorizedScopes && restoreVerifyFocus.current && document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true })
    }
    restoreVerifyFocus.current = false
  }, [step, authorizedScopes])
  useEffect(() => {
    // Let the sheet capture its opener before the guide takes focus.
    const frame = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [step, history, needsReconnect])
  const fromHeading = event => {
    if (event.key !== 'Tab' || !event.shiftKey) return
    const target = trapTab(event.currentTarget.closest('.vhs-guided'), null, true)
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    target.focus()
  }
  // Poll only while verifying and visible. The host handles foreground checks separately.
  const poll = useEffectEvent(() => {
    if (document.visibilityState !== 'hidden' && !state?.pending) reload()
  })
  useEffect(()=>{
    if(step!=='verify')return
    const deadline=Date.now()+90000
    const id=setInterval(()=>{if(Date.now()<deadline)poll()},15000)
    const stop=setTimeout(()=>{clearInterval(id);setChecked(true)},90000)
    return()=>{clearInterval(id);clearTimeout(stop)}
  },[step])
  useEffect(()=>{
    if(step==='verify'&&authorizedScopes&&received(data,draft?.baseline)){
      update({...draft,step:'success'});setCredential(null);refreshHealthWorkouts()
    }
  },[step,data,authorizedScopes])
  async function task(fn){
    if(lock.current||!activeOwner())return
    lock.current=true;setBusy(true);setError('')
    try{await fn()}catch{if(alive.current&&activeOwner())setError(L('Could not complete the request. Try again.','No se pudo completar la solicitud. Intenta nuevamente.'))}
    finally{lock.current=false;if(alive.current&&activeOwner())setBusy(false)}
  }
  const valid=()=>alive.current&&activeOwner()
  const issue=()=>task(async()=>{
    if(manageOnly||DEMO||!statusReady||!consentScopes.length)return
    const baseline=data?.lastSync??null
    const result=await request('/connect','POST',{consent:true,scopes:consentScopes})
    if(!valid())return
    if(typeof result?.token!=='string'||typeof result?.url!=='string')throw Error('invalid credentials')
    setEditedScopes(null);setCredential(result);go('url',{baseline,pasted:false});onConnect?.();reload()
  })
  const copy=async(field)=>{
    if(!credential||!authorizedScopes||!activeOwner())return
    // Keep credentials out of the DOM even if the clipboard refuses the write.
    const attempt=++copyEpoch.current
    setCopyResult('pending')
    try{await navigator.clipboard.writeText(credential[field]);if(valid()&&attempt===copyEpoch.current)setCopyResult('ok')}
    catch{if(valid()&&attempt===copyEpoch.current)setCopyResult('failed')}
  }
  const start=()=>{if(manageOnly)return;setEditedScopes(null);setCredential(null);update({step:'intro',baseline:data?.lastSync??null,pasted:false})}
  const manageExisting=()=>{setEditedScopes(null);setCredential(null);setCopyResult('');setError('');update(null)}
  const finish=()=>{setCredential(null);update(null);close()}
  const grantChanged=()=>{if(manageOnly)window.dispatchEvent(new Event('vant-health-connection-change'))}
  const openHistory=()=>{update(null);setCredential(null);setHistory(true)}
  if(history&&(!manageOnly||data?.connected===true))return <History close={close} back={()=>setHistory(false)}/>
  if(!step && (!initialized || !statusReady))return <section className="vhs"><h3 ref={heading} tabIndex={-1}>VANT Connect · Apple Health</h3><p role="status">{state?.error&&!state.pending?L('Could not reach VANT.','No se pudo conectar con VANT.'):L('Loading…','Cargando…')}</p>{state?.error&&!state.pending&&<Button onClick={reload}>{L('Retry','Reintentar')}</Button>}<Button variant="ghost" onClick={close}>{t('Close')}</Button></section>
  if(!step)return <section className="vhs"><header><p className="vhs-eyebrow">VANT CONNECT</p><h3 ref={heading} tabIndex={-1}>{L('Apple Health connection','Conexión con Apple Salud')}</h3><p role="status">{data.connected?(data.verifiedAt&&data.lastData?L('Connected · data received','Conectado · datos recibidos'):L('Code created · waiting for HealthySync data','Código creado · esperando datos de HealthySync')):L('Disconnected','Desconectado')}</p></header>
    {data?.lastSync!=null&&<p className="vhs-muted">{L('Last upload with records','Última recepción de registros')}: {new Date(data.lastSync).toLocaleString()}</p>}
    {data?.lastData!=null&&<p className="vhs-muted">{L('Latest recorded measurement','Medición más reciente')}: {new Date(data.lastData).toLocaleString()}</p>}
    {!manageOnly && data?.connected && <ActuallyHealthPilot />}
    {!manageOnly && data?.connected && <ConnectSyncPilot status={data} />}
    {autoSync && data?.connected && <AutoSyncSettings />}
    {data?.connected&&<p className="vhs-muted">{L('The list shows what you allowed in VANT. To check iPhone permissions, open Health → profile → Apps → HealthySync.', 'La lista muestra lo que autorizaste en VANT. Para revisar los permisos del iPhone, abre Salud → perfil → Apps → HealthySync.')}</p>}
    {data?.connected&&<><StatusRows data={data} scopes={savedScopes}/>{savedScopes.includes('workouts') && !data.workoutCount && <p className="vhs-muted">
      {L('VANT history also includes sessions logged in the app. To send Apple Health workouts, check that Workouts is selected in HealthySync and import a date range that contains a workout.', 'El historial de VANT también incluye sesiones registradas en la app. Para enviar entrenamientos de Apple Salud, comprueba que Workouts esté activado en HealthySync e importa un periodo en el que hayas entrenado.')}
    </p>}<Primary onClick={openHistory}>{L('Import past sleep and workouts','Importar sueño y entrenamientos anteriores')}</Primary><Button onClick={()=>{reload();refreshHealthWorkouts()}}>{t('Refresh received data')}</Button>{!manageOnly&&<Button variant="ghost" onClick={start}>{L('Reconfigure connection','Reconfigurar conexión')}</Button>}<Help>{L('HealthySync sends data when iOS allows it. To send now, use Sync Last 24 Hours in HealthySync.','HealthySync envía datos cuando iOS lo permite. Para enviar ahora, pulsa Sync Last 24 Hours en HealthySync.')}</Help><Button disabled={busy} onClick={()=>task(async()=>{await request('/disconnect','POST');if(valid()){setCredential(null);update(null);reload();grantChanged()}})}>{t('Disconnect')}</Button></>}
    {!manageOnly&&<GuideVideo/>}
    {!manageOnly&&!data?.connected&&<Primary onClick={start}>{L('Connect Apple Health','Conectar Apple Salud')}</Primary>}
    {(data?.connected||data?.disconnected||data?.lastSync)&&<Button variant="ghost" disabled={busy} onClick={()=>setDeleteCheck(v=>!v)}>{t('Delete imported health data')}</Button>}
    {deleteCheck&&<div className="vhs-panel" role="group" aria-label={t('Delete imported health data')}><p>{manageOnly?L('This deletes all imported Apple Health data from every connector and revokes their credentials.','Esto elimina todos los datos de Apple Salud importados desde cualquier conector y revoca sus credenciales.'):t('This removes the Apple Health data in VANT and revokes the token.')}</p><Button disabled={busy} onClick={()=>task(async()=>{await request('','DELETE');if(valid()){setDeleteCheck(false);setCredential(null);update(manageOnly?null:{step:'intro',baseline:null,pasted:false});refreshHealthWorkouts();reload();grantChanged()}})}>{t('Delete')}</Button><Button variant="ghost" onClick={()=>setDeleteCheck(false)}>{t('Cancel')}</Button></div>}
    {error&&<p role="alert">{error}</p>}<Button variant="ghost" disabled={busy} onClick={close}>{t('Close')}</Button>
  </section>
  const titles = {
    intro: L('All your effort.\nOne place.', 'Todo tu esfuerzo.\nEn un solo lugar.'),
    device: L('Get your iPhone ready', 'Prepara tu iPhone'),
    install: L('Install HealthySync', 'Instala HealthySync'),
    open: L('Open HealthySync', 'Abre HealthySync'),
    destination: L('Choose the destination', 'Elige el destino'),
    consent: L('Choose what to share', 'Elige qué compartir'),
    url: L('Copy the VANT address', 'Copia la dirección de VANT'),
    token: L('Copy your private code', 'Copia tu código privado'),
    test: L('Test the configuration', 'Prueba la configuración'),
    accepted: L('Test accepted', 'Prueba aceptada'),
    fitness: L('Select your health data', 'Selecciona tus datos'),
    access: L('Open permissions', 'Abre los permisos'),
    permissions: L('Allow read access', 'Autoriza la lectura'),
    'access-history': L('Choose how much history to share', 'Elige el alcance del historial'),
    routes: L('Turn off GPS routes', 'Desactiva las rutas GPS'),
    sync: L('Send your first data', 'Envía tus primeros datos'),
    verify: L('Waiting for data', 'Esperando datos'),
    success: L('All set', 'Todo listo'),
  }
  const context = {
    device: L('Your device', 'Tu dispositivo'),
    install: 'App Store',
    url: 'VANT → HealthySync',
    token: 'VANT → HealthySync',
    permissions: L('Apple Health', 'Apple Salud'),
    'access-history': L('Apple Health', 'Apple Salud'),
  }
  const app = context[step] ?? (['intro','consent','verify','success'].includes(step) ? 'VANT Connect' : 'HealthySync')
  let content
  let title = titles[step]
  let action = L('Continue', 'Continuar')
  let onAction = next
  let disabled = busy
  let awaitingCopy = false

  if (!scopeGate && !needsReconnect) switch (step) {
    case 'intro':
      content = <>
        <p>{L('Bring your workouts, sleep and recovery into VANT with HealthySync.', 'Reúne tus entrenamientos, sueño y recuperación en VANT con HealthySync.')}</p>
        <Hero kind="intro" label="Apple Health · HealthySync · VANT"/><p className="vhs-note"><Icon name="shield" size={20}/>{L('You choose what to share. Disconnect at any time.','Tú eliges qué datos compartir. Puedes desconectarte en cualquier momento.')}</p><GuideVideo />
      </>
      action = L('Get started', 'Comenzar')
      break
    case 'device':
      content = <><p>{L('HealthySync is a free iPhone app. It requires iOS 17 or later and internet access.', 'Necesitas un iPhone con iOS 17 o posterior y acceso a internet.')}</p><Hero kind="device" label="iPhone"/><p className="vhs-note">{L('HealthySync connects Apple Health to VANT.','HealthySync funciona como puente entre Apple Salud y VANT.')}</p></>
      break
    case 'install':
      content = <>
        <p>{L('Find HealthySync by Yash Garg in the App Store.', 'Busca HealthySync de Yash Garg en App Store.')}</p>
        <Hero kind="install" label={L('Official HealthySync icon','Icono oficial de HealthySync')}/><a className="btn tinted vhs-store" href={STORE} target="_blank" rel="noreferrer">{L('Open App Store', 'Abrir App Store')}</a>
      </>
      action = L('HealthySync is installed', 'Ya instalé HealthySync')
      break
    case 'open':
      content = <>
        <p>{L('Tap Continue if HealthySync shows a welcome screen.', 'Si ves la pantalla de bienvenida de HealthySync, pulsa Continue.')}</p>
        <Crop name="welcome" label="Continue" />
      </>
      break
    case 'destination':
      content = <>
        <p>{L('Tap My own backend to set up sending data to VANT.', 'Pulsa My own backend para preparar el envío a VANT.')}</p>
        <Crop name="destination" label="My own backend" />
        <Help>{L('If you already configured the app, go to Settings → Storage Destination.', 'Si ya configuraste la app, abre Settings → Storage Destination.')}</Help>
      </>
      action = L('I selected it', 'Ya lo seleccioné')
      break
    case 'consent':
      content = <>
        <p>{L('Select the data you want VANT to save in your private profile.', 'Selecciona los datos que quieres que VANT guarde en tu perfil privado.')}</p>
        <fieldset className="vhs-scopes" disabled={busy}>
          <legend>{L('Data categories', 'Categorías de datos')}</legend>
          {Object.entries(scopeLabels()).map(([id,[label,description]])=>(
            <label key={id}>
              <input type="checkbox" checked={consentScopes.includes(id)}
                onChange={event=>{
                  const checked = event.target.checked
                  setEditedScopes(old => {
                    const selection = old ?? consentScopes
                    return checked ? [...selection,id] : selection.filter(scope=>scope!==id)
                  })
                }} />
              <span className="vhs-scope-icon"><Icon name={{workouts:'figureRun',recovery:'heart',activity:'chart',body:'scale',advanced:'bolt'}[id]} size={20}/></span><span><strong>{label}</strong><small>{description}</small></span>
            </label>
          ))}
        </fieldset>
        <Button variant="ghost" disabled={busy} onClick={()=>setEditedScopes(Object.keys(scopeLabels()))}>{L('Select complete fitness connection','Seleccionar conexión deportiva completa')}</Button>
        <p>{L('You can disconnect or delete your imported data at any time.', 'Puedes desconectar o borrar los datos importados cuando quieras.')}</p>
        {(data?.connected || credential) && <p className="vhs-warning">{L('Accepting creates a new private code and invalidates the previous one.', 'Al aceptar se crea un código privado nuevo y el anterior deja de funcionar.')}</p>}
        {DEMO && <p>{L('A VANT account is required to connect Apple Health.', 'Para conectar Apple Salud necesitas una cuenta de VANT.')}</p>}
      </>
      action = L('Accept and continue', 'Aceptar y continuar')
      onAction = issue
      disabled = busy || DEMO || !consentScopes.length
      break
    case 'url':
    case 'token': {
      const isUrl = step === 'url'
      const field = isUrl ? 'url' : 'token'
      const canCopy = !DEMO && !!credential
      awaitingCopy = canCopy && copyResult!=='ok'
      content = <>
        {canCopy && <CredentialCopyCard field={field} result={copyResult} onCopy={()=>copy(field)}/>}
        <p className="vhs-paste-instruction">{isUrl
          ? L('In HealthySync, paste the VANT address into the Backend URL field.', 'En HealthySync, pega la dirección de VANT en el campo Backend URL.')
          : L('In HealthySync, paste your code into the Auth token field.', 'En HealthySync, pega tu código en el campo Auth token.')}</p>
        <Crop name={field} label={isUrl ? 'Backend URL' : 'Auth token'} />
        {!canCopy && <div className="vhs-panel">
          <p>{L('VANT only shows the private code when created. If you need it again, generate a new code after confirming consent.', 'VANT solo muestra el código al crearlo. Si lo necesitas, genera otro tras confirmar el consentimiento.')}</p>
          <Button onClick={()=>go('consent')}>{L('Generate a new code','Generar un código nuevo')}</Button>
        </div>}
      </>
      action = canCopy || !isUrl
        ? isUrl ? L('Address pasted','Ya pegué la dirección') : L('Code pasted','Ya pegué el código')
        : L('Both values are pasted','Ya pegué ambos valores')
      onAction = ()=>go(canCopy && isUrl ? 'token' : 'test', { pasted: !isUrl || !canCopy })
      break
    }
    case 'test':
      content = <>
        <p>{L('Tap Save and Test in HealthySync.', 'Pulsa Save and Test en HealthySync.')}</p>
        <Crop name="test" label="Save and Test" />
        <Help>
          <p>{L('If HealthySync shows an error, check your internet connection, Backend URL and Auth token, then try again.', 'Si HealthySync muestra un error, revisa tu conexión a internet, Backend URL y Auth token, y vuelve a intentar.')}</p>
          {credential && <Button onClick={()=>go('url')}>{L('Review the address', 'Revisar la dirección')}</Button>}
          {!credential && <p>{L('If you need a new code, you can create one after confirming what to share.', 'Si necesitas otro código, puedes crearlo después de confirmar qué compartir.')}</p>}
          {!credential && <Button onClick={()=>go('consent')}>{L('Review consent', 'Revisar consentimiento')}</Button>}
        </Help>
      </>
      action = L('The green confirmation appeared', 'Apareció el mensaje verde')
      onAction = ()=>{setCredential(null);next()}
      break
    case 'accepted':
      content = <>
        <p>{L('When the green test confirmation appears, tap Continue.', 'Cuando aparezca la confirmación verde, pulsa Continue.')}</p>
        <Crop name="accepted" label="Continue" />
        <div className="vhs-panel">{L('HealthySync accepted the configuration. VANT checks for health records after the first sync.', 'HealthySync aceptó la configuración. VANT comprueba la recepción de registros después del primer envío.')}</div>
      </>
      break
    case 'fitness': {
      const fullFitness = Object.keys(scopeLabels()).every(id => authorizedScopes.includes(id))
      content = <>
        {fullFitness ? <>
          <p>{L('Choose Fitness (43 types) for the complete fitness connection, or Core for essential data. Scroll down.', 'Elige Fitness (43 tipos) para la conexión deportiva completa o Core para los datos esenciales. Desliza hacia abajo.')}</p>
          <Illustration name="fitness" allowFull reference={<details className="vhs-original"><summary tabIndex={0}>{L('See real screen','Ver pantalla real')}</summary><img className="vhs-full" src={fitness} alt="Fitness · 43 types" loading="lazy"/></details>}/>
        </> : <>
          <p>{L('Manually select only the Health Data categories you authorized in VANT.', 'Selecciona manualmente solo los datos que autorizaste en VANT.')}</p>
          <Illustration name="fitness" scopes={scopeRows(authorizedScopes)}/>
        </>}
        <Help>{L('On an existing setup, open Settings → Health Data to edit your selections.', 'Si ya configuraste la app, abre Settings → Health Data para editar tu selección.')}</Help>
      </>
      action = L('I selected the data', 'Ya seleccioné los datos')
      break
    }
    case 'access':
      content = <>
        <p>{L('After choosing Core or Fitness (or individual allowed types), scroll to the bottom and tap Allow Health Access.', 'Una vez seleccionado Core o Fitness (o los tipos autorizados), desliza hasta la parte inferior y pulsa Allow Health Access.')}</p>
        <Crop name="accessButton" label="Allow Health Access" />
      </>
      break
    case 'permissions': {
      const fullFitness = Object.keys(scopeLabels()).every(id => authorizedScopes.includes(id))
      content = <>
        <p>{fullFitness
          ? L('In Apple Health, tap Select All Topics if all topics match your authorized categories. Scroll down and tap Continue or Allow.', 'En Apple Salud, pulsa Select All Topics si todos pertenecen a las categorías autorizadas. Desliza hasta abajo y toca Continue o Allow.')
          : L('In Apple Health, authorize only the individual topics that match the categories below. Scroll down and tap Continue or Allow.', 'En Apple Salud, autoriza individualmente solo los temas de las categorías siguientes. Desliza hasta abajo y toca Continue o Allow.')}</p>
        <Illustration name="permissions" allowFull={fullFitness} scopes={scopeRows(authorizedScopes)} reference={fullFitness?<details className="vhs-original"><summary tabIndex={0}>{L('See real screen','Ver pantalla real')}</summary><img className="vhs-full" src={access} alt={L('Apple Health read permissions','Permisos de lectura de Apple Salud')} loading="lazy"/><img className="vhs-full" src={accessConfirm} alt="Continue" loading="lazy"/></details>:null}/>
        {fullFitness&&<p className="vhs-note">{L('The number of topics varies (19 is an example). If any types were not authorized in VANT, select only the authorized ones individually.', 'El número de temas varía (19 es un ejemplo). Si aparecen tipos no autorizados en VANT, selecciónalos individualmente.')}</p>}
        <Help>{L('Review your access in Apple Health → profile → Apps → HealthySync.', 'Puedes revisar el acceso desde tu perfil en Apple Salud, en Apps → HealthySync.')}</Help>
      </>
      action = L('I allowed access', 'Ya concedí los permisos')
      break
    }
    case 'access-history':
      content = <>
        <p>{L('If iOS asks, select Past 30 Days and Future Data, then tap Allow.', 'Si iOS lo pregunta, elige Past 30 Days and Future Data y pulsa Allow.')}</p>
        <Crop name="historyPermission" label="Past 30 Days and Future Data / Allow" />
        <p className="vhs-note">{L('If this screen did not appear, continue.','Si no apareció esta pantalla, continúa.')}</p>
      </>
      break
    case 'routes':
      content = <><p>{L('In HealthySync, go to Settings → Health Data. Keep Include workout GPS routes off, then tap Save selection if you made changes.', 'En HealthySync, abre Settings → Health Data. Mantén desactivado Include workout GPS routes y pulsa Save selection si hiciste cambios.')}</p>
        <Crop name="routes" label="Include workout GPS routes · Off" /></>
      break
    case 'sync':
      content = <>
        <p>{L('In HealthySync, open Dashboard and tap Sync Last 24 Hours. Keep the app open until the sync finishes.', 'En HealthySync, abre Dashboard y pulsa Sync Last 24 Hours. Mantén la app abierta hasta que termine.')}</p>
        <Illustration name="sync"/><GuideReference src={syncLast24h} label="Sync Last 24 Hours" />
        <p>{L('Return to VANT when the sync finishes. You can import earlier records after verifying the connection.', 'Regresa a VANT cuando termine. Puedes importar registros anteriores después de verificar la conexión.')}</p>
        <Help>
          <Crop name="progress" label={L('Sync in progress', 'Sincronización en curso')} />
          <p>{L('You do not need a large historical import to verify your connection. Start with the last 24 hours.', 'No necesitas importar un historial amplio para verificar tu conexión. Empieza con las últimas 24 horas.')}</p>
        </Help>
      </>
      action = L('Check in VANT', 'Comprobar en VANT')
      break
    case 'verify': {
      const verified = authorizedScopes && Number.isFinite(data.verifiedAt)
      const rejected = authorizedScopes && !verified && data.latestRejectedBatch?.discarded > 0 ? data.latestRejectedBatch : null
      if (state?.pending) title = L('Checking your connection', 'Comprobando tu conexión')
      else if (state?.error) title = L('Could not check the connection', 'No se pudo comprobar la conexión')
      else if (inactive) title = L('Connection inactive', 'Conexión inactiva')
      else if (verified && checked && !received(data,draft?.baseline)) title = L('No new records yet', 'Todavía no recibimos datos nuevos')
      else if (verified) title = L('Connection verified', 'Conexión verificada')
      else if (rejected) title = L('Records received, not usable', 'Registros recibidos, no utilizables')
      else if (checked && authorizedScopes) title = L('No data received yet', 'Todavía no recibimos datos')
      const failed = !state?.pending && (state?.error || inactive || rejected || (checked && authorizedScopes && !received(data,draft?.baseline)))
      content = <>
        <Hero kind={failed?'failure':'waiting'} label="" caption={failed?L('Connection not verified','Conexión aún no verificada'):L('Waiting for data','Esperando datos')}/>
        <p role={state?.error && !state.pending ? 'alert' : 'status'}>{state?.pending
          ? L('Checking whether VANT received your records…', 'Consultando si VANT recibió tus registros…')
          : state?.error
            ? L('VANT could not retrieve the connection status. Try again.', 'VANT no pudo consultar el estado de la conexión. Intenta otra vez.')
            : inactive
              ? L('There is no active code for this connection.', 'Esta conexión no tiene un código activo.')
              : !authorizedScopes
                ? L('VANT could not confirm the categories allowed on your account.', 'VANT no pudo confirmar las categorías autorizadas en tu cuenta.')
                : verified
                  ? L('VANT verified an Apple Health connection on your account. We are checking for a later receipt on the account.', 'VANT verificó una conexión de Apple Salud en tu cuenta. Estamos comprobando si hay una recepción posterior en la cuenta.')
                  : rejected
                    ? L('VANT received records, but none were usable. Your connection is not verified yet.', 'VANT recibió registros, pero ninguno fue utilizable. Tu conexión aún no está verificada.')
                    : checked ? L('The configuration may be correct, but VANT has not yet received usable records.', 'La configuración puede estar correcta, pero VANT aún no ha recibido registros utilizables.') : L('Your account has an active code. VANT is waiting for usable Apple Health records.', 'Tu cuenta tiene un código activo. VANT espera registros utilizables de Apple Salud.')}</p>
        {failed && authorizedScopes && !rejected && <div className="vhs-panel"><strong>{L('Return to HealthySync','Vuelve a HealthySync')}</strong><p>{L('Open Dashboard, tap Sync Last 24 Hours and wait until it finishes. Then return to VANT.', 'Abre Dashboard, pulsa Sync Last 24 Hours y espera a que termine. Después regresa a VANT.')}</p><Button onClick={()=>go('sync')}>{L('Review first sync','Revisar el primer envío')}</Button></div>}
        {rejected && <div className="vhs-panel">
          {rejected.reasons?.scope_disabled > 0 && <p>{L('Some records were outside the categories allowed in VANT.', 'Algunos registros no pertenecen a las categorías autorizadas en VANT.')}</p>}
          {rejected.reasons?.unsupported_metric > 0 && <p>{L('Some metric types are not supported by VANT.', 'VANT no admite algunos de los tipos de datos enviados.')}</p>}
          <p>{L('Match your HealthySync selection to the categories allowed in VANT:', 'Ajusta la selección de HealthySync a las categorías autorizadas en VANT:')} {authorizedScopes.map(id => scopeLabels()[id]?.[0]).filter(Boolean).join(' · ')}.</p>
          <p>{L('Then try Sync Last 24 Hours in HealthySync and check again here.', 'Después utiliza Sync Last 24 Hours en HealthySync y vuelve a comprobar aquí.')}</p>
        </div>}
        {inactive && <Button onClick={()=>go('consent')}>{L('Review consent', 'Revisar consentimiento')}</Button>}
        {authorizedScopes && <Help detailsRef={verifyHelpRef}>
          <p>{L('Check that the selected types have recent records in Apple Health and that HealthySync can read them.', 'Revisa que los tipos elegidos tengan registros recientes en Apple Salud y que HealthySync tenga permiso para leerlos.')}</p>
          <Button onClick={()=>go('permissions')}>{L('Review permissions', 'Revisar permisos')}</Button>
          <Button onClick={()=>go('sync')}>{L('Review first sync', 'Revisar el primer envío')}</Button>
        </Help>}
      </>
      action = state?.error && !state.pending ? L('Retry', 'Reintentar') : L('Check again', 'Volver a comprobar')
      onAction = ()=>{setChecked(true);reload()}
      disabled = busy || !!state?.pending
      break
    }
    case 'success':
      content = <>
        <Hero kind="success" label=""/>
        <p role="status">{L('Your VANT account received usable Apple Health data.', 'Tu cuenta de VANT recibió datos utilizables de Apple Salud.')}</p>
        {received(data,draft?.baseline) && <GuideReference src={verifiedConnection}
          label={L('Example of a verified connection', 'Ejemplo de conexión verificada')}
          caption={L('Example of the confirmation, not your account data.', 'Ejemplo de confirmación, no son datos de tu cuenta.')} />}
        <StatusRows data={data} scopes={authorizedScopes} />
        <Button onClick={openHistory}>{L('Import history (optional)','Importar historial (opcional)')}</Button>
        {autoSync && <AutoSyncSettings />}
        <Help>{L('HealthySync → Settings → Sync Controls → Background Sync → Hourly best-effort. iOS determines when background sync runs.', 'HealthySync → Settings → Sync Controls → Background Sync → Hourly best-effort. iOS decide cuándo se ejecuta la sincronización.')}</Help>
      </>
      action = L('Back to VANT','Volver a VANT')
      onAction = finish
      break
  }
  if (scopeGate) {
    const checking = !!state?.pending || (!data && !state?.error)
    content = <p role={checking ? 'status' : 'alert'}>{checking
      ? L('Checking your connection and allowed categories…', 'Comprobando tu conexión y las categorías autorizadas…')
      : L('VANT could not confirm your allowed categories. Try again.', 'VANT no pudo confirmar tus categorías autorizadas. Intenta otra vez.')}</p>
    action = checking ? null : L('Retry', 'Reintentar')
    onAction = reload
  } else if (needsReconnect) {
    title = L('Connection inactive', 'Conexión inactiva')
    content = <p role="status">{L('There is no active code for this connection. Review consent to create a new one.', 'Esta conexión no tiene un código activo. Revisa el consentimiento para crear uno nuevo.')}</p>
    action = L('Review consent', 'Revisar consentimiento')
    onAction = ()=>go('consent', { pasted: false })
  }
  const phase = index<4?0:index<10?1:index<15?2:index<17?3:4
  const phaseNames=[L('Prepare','Preparar'),L('Connect','Conectar'),L('Authorize','Autorizar'),L('Sync','Sincronizar'),L('Ready','Listo')]
  const progressText = L('Step','Paso') + ' ' + (index+1) + '/' + STEPS.length
  return <section className="vhs vhs-guided">
    <div className="vhs-guide-top"><strong>VANT <span>CONNECT</span></strong><button type="button" className="vhs-guide-close" onClick={close} disabled={busy} aria-label={L('Save and exit','Guardar y salir')}><Icon name="xmark" size={22}/></button></div>
    <div className="vhs-progress" role="progressbar" aria-label={L('Setup progress','Progreso de configuración')}
      aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={index+1} aria-valuetext={progressText}>
      {[[0,3],[4,9],[10,14],[15,16],[17,17]].map(([a,b])=><span key={a}><b style={{width:index<a?'0%':index>=b?'100%':((index-a+1)/(b-a+1)*100)+'%'}}/></span>)}
    </div>
    <div className="vhs-phase"><strong>{phaseNames[phase]} · {phase+1} {L('of','de')} 5</strong><span>{app}</span></div>
    <div className="vhs-scroll" ref={scroll} data-nodrag>
      <div className="vhs-screen" data-step={step} data-direction={direction} key={step}>
        <header className="vhs-header">

          <h3 tabIndex={-1} ref={heading} onKeyDown={fromHeading}>{title}</h3>
        </header>
        <div className="vhs-content">{content}</div>
        {error && <p role="alert" className="vhs-warning">{error}</p>}
        {((step==='intro' && (data?.connected || data?.disconnected || data?.lastSync!=null)) ||
          (step==='open' && authorizedScopes && received(data,null))) &&
          <Button variant="ghost" disabled={busy} onClick={manageExisting}>{L('Manage existing connection','Administrar conexión existente')}</Button>}

      </div>
    </div>
    {step === 'success' && !needsReconnect && !scopeGate
      ? <GuidedFooter><Primary onClick={finish}>{action}</Primary></GuidedFooter>
      : <GuidedFooter back={index>0&&!needsReconnect?back:null} busy={busy}>
        {action &&
          <Primary disabled={disabled} data-await-copy={awaitingCopy||undefined} onClick={onAction}>{busy?L('Please wait…','Procesando…'):action}</Primary>}
      </GuidedFooter>}
  </section>
}
