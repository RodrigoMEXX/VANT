import {useEffect,useId,useRef,useState} from 'react'
import {baseLang,getLang,t as translate,useLang} from '../lib/i18n.js'
import {installMode} from '../lib/install-guide.js'
import {Button} from './ui.jsx'
import Icon from './Icon.jsx'
import vantIcon from '../assets/vant/vant-symbol-app-icon.svg'
import InstallGuideVisual from './InstallGuideVisual.jsx'
import './InstallGuide.css'

const ES={
 'Install VANT':'Instala VANT','VANT, always at hand.':'Tu VANT, siempre a mano.','Install VANT on your Home screen. Choose your device and we will guide you step by step.':'Instala VANT en la pantalla de inicio de tu celular. Elige tu dispositivo y te guiamos paso a paso.',
 'Installation guide':'Guía de instalación','Install from Safari':'Instalación desde Safari','Install from Chrome':'Instalación desde Chrome','Choose device':'Elegir dispositivo','Back':'Atrás','Close':'Cerrar','Not now':'Ahora no','Do not show again':'No volver a mostrar',
 'Open VANT in Safari.':'Abre VANT en Safari.','Use Safari on your iPhone. If you came from another app, open the VANT link in Safari first.':'Usa Safari en tu iPhone. Si llegaste desde otra app, abre el enlace de VANT en Safari primero.','I am in Safari':'Ya estoy en Safari',
 'Open the Share menu.':'Abre el menú Compartir.','In Safari, tap the page menu beside the address and choose Share. If you already see the Share icon, tap it.':'En Safari, toca el menú de página junto a la dirección y elige Compartir. Si ya ves el ícono de compartir, tócalo.','I opened Share':'Ya abrí Compartir',
 'Add VANT to Home.':'Agrega VANT a Inicio.','Scroll down through the options and choose Add to Home Screen.':'Desliza hacia abajo en las opciones y elige Agregar a Inicio.','If it is missing, scroll down to Edit Actions and add it.':'Si no aparece, baja hasta Editar acciones y agrega la opción.','I found the option':'Ya encontré la opción',
 'Install as a web app.':'Instala como app web.','If available, turn on Open as Web App. Keep the name VANT and tap Add.':'Activa Abrir como app web si aparece esa opción. Conserva el nombre VANT y toca Agregar.','I tapped Add':'Ya toqué Agregar',
 'Open VANT from Home.':'Entra desde tu Inicio.','Find the new VANT icon on your Home screen and open it. You may need to sign in again.':'Busca el nuevo ícono de VANT en tu pantalla de inicio y ábrelo. Es posible que debas iniciar sesión de nuevo.','I opened VANT':'Ya abrí VANT',
 'Open VANT in Chrome.':'Abre VANT en Chrome.','Open VANT directly in Google Chrome on Android, not in another app’s embedded browser.':'Abre VANT desde Google Chrome en Android, no desde el navegador integrado de otra app.','I am in Chrome':'Ya estoy en Chrome',
 'Open Chrome’s options.':'Abre las opciones de Chrome.','Tap the three dots next to the address bar.':'Toca los tres puntos junto a la barra de direcciones.','I opened the menu':'Ya abrí el menú',
 'Find the installation.':'Encuentra la instalación.','Look for Install and create shortcut, or Add to Home Screen, depending on your Chrome version.':'Busca Instalar y crear acceso directo, o Agregar a pantalla principal, según tu versión de Chrome.',
 'Install the app.':'Instala la app.','Choose Install and accept the confirmation. If you only see Create shortcut, the icon may open Chrome instead of VANT as a separate app.':'Elige Instalar y acepta la confirmación. Si solo aparece Crear acceso directo, ese ícono podría abrir Chrome en lugar de VANT como app independiente.','I confirmed':'Ya confirmé',
 'Find the VANT icon on your Home screen or app drawer. Open it from there.':'Busca el ícono VANT en tu pantalla de inicio o en el cajón de apps. Ábrelo desde allí.',
 'Check that it is ready.':'Comprueba que quedó listo.','We cannot verify installation from this browser tab.':'No podemos verificar la instalación desde esta pestaña.','Open VANT from the new Home icon. If it launches as an app, this guide will not appear there.':'Abre VANT desde el nuevo ícono de Inicio. Si se abre como app, esta guía no aparecerá allí.','I cannot find the icon':'No encuentro el ícono','Close guide':'Cerrar guía',
 'Check the installation.':'Revisa la instalación.','If VANT does not appear on Home, review the browser options and try again.':'Si VANT no aparece en Inicio, revisa las opciones del navegador e inténtalo de nuevo.','Review the guide':'Volver a la guía',
 'Installation detected':'Instalación detectada','Your browser reported the installation or this window is running as an installed app. Open VANT from Home whenever you need it.':'El navegador confirmó la instalación o esta ventana está en modo de app instalada. Abre VANT desde Inicio cuando lo necesites.','Done':'Terminar',
 'Noninteractive illustration of the full phone':'Ilustración no interactiva del teléfono completo','Example of Home. The icon position can vary.':'Ejemplo de Inicio. La posición del ícono puede variar.','Illustration only. Follow the steps on your device.':'Ilustración. Sigue los pasos en tu dispositivo.',
 'Website settings':'Ajustes del sitio web','Show Reader':'Mostrar lector','Share':'Compartir','Messages':'Mensajes','Notes':'Notas','Copy':'Copiar','Bookmarks':'Marcadores','Reading List':'Lista de lectura','View less':'Ver menos','Add bookmark':'Agregar marcador','Add to Favorites':'Agregar a Favoritos','Add to Quick Note':'Agregar a nota rápida','Find on Page':'Buscar en página','Add to Home Screen':'Agregar a Inicio','Markup':'Marcación','Print':'Imprimir','Cancel':'Cancelar','Add':'Agregar','Open as Web App':'Abrir como app web','Open VANT as an app from Home.':'Abre VANT como app desde Inicio.','New tab':'Nueva pestaña','Share…':'Compartir…','Install and create shortcut':'Instalar y crear acceso directo','Settings':'Configuración','Install':'Instalar',
}
const T=(key,...args)=>translate(baseLang(getLang())==='es'&&Object.hasOwn(ES,key)?ES[key]:key,...args)
const IOS=[
 ['Open VANT in Safari.','Use Safari on your iPhone. If you came from another app, open the VANT link in Safari first.','I am in Safari'],
 ['Open the Share menu.','In Safari, tap the page menu beside the address and choose Share. If you already see the Share icon, tap it.','I opened Share'],
 ['Add VANT to Home.','Scroll down through the options and choose Add to Home Screen.','I found the option','If it is missing, scroll down to Edit Actions and add it.'],
 ['Install as a web app.','If available, turn on Open as Web App. Keep the name VANT and tap Add.','I tapped Add'],
 ['Open VANT from Home.','Find the new VANT icon on your Home screen and open it. You may need to sign in again.','I opened VANT'],
]
const ANDROID=[
 ['Open VANT in Chrome.','Open VANT directly in Google Chrome on Android, not in another app’s embedded browser.','I am in Chrome'],
 ['Open Chrome’s options.','Tap the three dots next to the address bar.','I opened the menu'],
 ['Find the installation.','Look for Install and create shortcut, or Add to Home Screen, depending on your Chrome version.','I found the option'],
 ['Install the app.','Choose Install and accept the confirmation. If you only see Create shortcut, the icon may open Chrome instead of VANT as a separate app.','I confirmed'],
 ['Open VANT from Home.','Find the VANT icon on your Home screen or app drawer. Open it from there.','I opened VANT'],
]
function PlatformMark({android}){
  return android?<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.4 10.3 2.5 6.8a.65.65 0 0 1 1.14-.63l1.99 3.59A12.4 12.4 0 0 1 12 8a12.4 12.4 0 0 1 6.37 1.76l1.99-3.59a.65.65 0 0 1 1.14.63l-1.9 3.5A10.5 10.5 0 0 1 23 18.1H1a10.5 10.5 0 0 1 3.4-7.8z"/><circle cx="7.25" cy="13.7" r="1" fill="#fff"/><circle cx="16.75" cy="13.7" r="1" fill="#fff"/></svg>
    :<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.15 12.65c.02-1.61.85-2.83 2.38-3.76-.85-1.26-2.14-1.96-3.83-2.09-1.61-.13-3.37.94-4.02.94-.68 0-2.26-.89-3.49-.89C5.65 6.88 3 8.92 3 12.96c0 1.22.22 2.48.68 3.78.62 1.74 2.84 6 5.16 5.93 1.21-.03 2.06-.86 3.63-.86 1.52 0 2.33.86 3.68.86 2.34-.03 4.35-3.91 4.93-5.66-3-.95-3.96-3.76-3.93-4.36zM14.7 5.14c1.23-1.46 1.12-2.79 1.09-3.14-1.11.07-2.46.78-3.21 1.65-.81.96-1.3 1.97-1.19 3.1 1.2.09 2.3-.52 3.31-1.61z"/></svg>
}
export default function InstallGuide({onClose,detected=false}){
  useLang()
  const [platform,setPlatform]=useState(null),[step,setStep]=useState(0),[result,setResult]=useState(null),[direction,setDirection]=useState('forward')
  const dialog=useRef(null),heading=useRef(null),scroll=useRef(null),titleId=useId()
  const verified=detected||installMode()
  const guides=platform==='android'?ANDROID:IOS
  const active=!!platform&&!result&&!verified
  const copy=active?guides[step]:null
  const resultType=verified?'detected':result
  const title=verified?'Installation detected':result==='repair'?'Check the installation.':result==='verify'?'Check that it is ready.':copy?.[0]||'VANT, always at hand.'
  useEffect(()=>{
    const el=dialog.current,previous=document.activeElement
    if(!el.open){if(typeof el.showModal==='function')el.showModal();else el.open=true}
    return()=>{if(el.open)el.close?.();if(previous?.isConnected)previous.focus?.()}
  },[])
  useEffect(()=>{heading.current?.focus({preventScroll:true});if(scroll.current)scroll.current.scrollTop=0},[platform,step,resultType])
  const choose=p=>{setDirection('forward');setPlatform(p);setStep(0);setResult(null)}
  const next=()=>{setDirection('forward');if(step<4)setStep(n=>n+1);else setResult('verify')}
  const back=()=>{setDirection('back');if(step>0)setStep(n=>n-1);else {setPlatform(null);setResult(null)}}
  return <dialog ref={dialog} className="vant-install-guide" aria-modal="true" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();onClose(false)}}>
    <header className="vig-header"><span className="vig-brand">VANT <small>{T('Installation guide')}</small></span><button type="button" className="vig-close" aria-label={T('Close')} onClick={()=>onClose(false)}><Icon name="xmark"/></button></header>
    {active&&<div className="vig-progress" role="progressbar" aria-label={T('Installation guide')} aria-valuemin={0} aria-valuemax={5} aria-valuenow={step+1}>{guides.map((_,i)=><span key={i} data-filled={i<=step}/>)}</div>}
    {active&&<div className="vig-counter"><strong>{platform==='ios'?'iPhone':'Android'}</strong><span>{String(step+1).padStart(2,'0')} / 05</span></div>}
    <main className="vig-scroll" ref={scroll}>
      <div className={'vig-content '+(active?'vig-device-step':'')} data-direction={direction} key={platform+'/'+step+'/'+resultType}>
        {!platform&&!verified&&!result&&<div className="vig-hero"><img src={vantIcon} alt="VANT"/><strong>VANT</strong></div>}
        <div className="vig-copy"><h2 id={titleId} ref={heading} tabIndex={-1}>{T(title)}</h2>
          {active?<p>{T(copy[1])}</p>:verified?<p>{T('Your browser reported the installation or this window is running as an installed app. Open VANT from Home whenever you need it.')}</p>:result==='repair'?<p>{T('If VANT does not appear on Home, review the browser options and try again.')}</p>:result==='verify'?<><p>{T('We cannot verify installation from this browser tab.')}</p><p>{T('Open VANT from the new Home icon. If it launches as an app, this guide will not appear there.')}</p></>:<p>{T('Install VANT on your Home screen. Choose your device and we will guide you step by step.')}</p>}
          {active&&copy[3]&&<div className="vig-hint"><Icon name="info"/><span>{T(copy[3])}</span></div>}
        </div>
        {active&&<InstallGuideVisual platform={platform} step={step} T={T}/>}
        {!platform&&!verified&&!result&&<div className="vig-platforms">{[['ios','iPhone','Install from Safari'],['android','Android','Install from Chrome']].map(([os,name,sub])=><button className="vig-platform" key={os} type="button" onClick={()=>choose(os)}><span className={'vig-platform-icon '+os}><PlatformMark android={os==='android'}/></span><span><strong>{name}</strong><small>{T(sub)}</small></span><Icon name="chevronRight"/></button>)}</div>}
        {resultType&&<div className={'vig-result '+(verified?'detected':'')} aria-hidden="true"><Icon name={verified?'checkCircle':'info'}/></div>}
      </div>
    </main>
    <footer className="vig-footer">
      {active?<><Button type="button" variant="primary" className="vig-primary" onClick={next}>{T(copy[2])}</Button><Button type="button" variant="ghost" onClick={back}>{T(step?'Back':'Choose device')}</Button></>
        :verified?<Button type="button" variant="primary" className="vig-primary" onClick={()=>onClose(false)}>{T('Done')}</Button>
        :result==='verify'?<><Button type="button" variant="primary" className="vig-primary" onClick={()=>onClose(false)}>{T('Close guide')}</Button><Button type="button" variant="ghost" onClick={()=>setResult('repair')}>{T('I cannot find the icon')}</Button></>
        :result==='repair'?<><Button type="button" variant="primary" className="vig-primary" onClick={()=>choose(platform)}>{T('Review the guide')}</Button><Button type="button" variant="ghost" onClick={()=>onClose(false)}>{T('Not now')}</Button></>
        :<Button type="button" variant="ghost" onClick={()=>onClose(false)}>{T('Not now')}</Button>}
      {!verified&&<button className="vig-never" type="button" onClick={()=>onClose(true)}>{T('Do not show again')}</button>}
    </footer>
  </dialog>
}
