import Icon from './Icon.jsx'
import officialIcon from '../assets/healthsync-guide/healthysync-official.jpg'
import connectArt from '../assets/healthsync-guide/connect-art.svg'
import phoneArt from '../assets/healthsync-guide/phone-art.svg'

// The same device/heart palette and ring language as connect-art.svg.
// Decorative: connection status remains the server-verified text outside the art.
function SyncDeviceArt() {
  return <svg className="vhs-sync-art" data-vhs-sync="waiting" viewBox="0 0 176 146" aria-hidden="true" focusable="false">
    <circle cx="88" cy="73" r="66" className="vhs-sync-track"/>
    <g className="vhs-sync-orbit">
      <circle cx="88" cy="73" r="66" fill="none" stroke="var(--acc-ink)" strokeWidth="2.5" strokeDasharray="70 345" strokeLinecap="round"/>
      <circle cx="154" cy="73" r="3.6" fill="var(--acc-ink)"/>
    </g>
    <rect x="61" y="20" width="54" height="106" rx="13" fill="#141d28" stroke="#8094a6" strokeWidth="1.5"/>
    <rect x="65" y="24" width="46" height="98" rx="10" fill="#283b4b"/>
    <rect x="80" y="28" width="16" height="3.6" rx="1.8" fill="#0b1017"/>
    <circle cx="88" cy="72" r="17" fill="#fa315d" fillOpacity=".14" stroke="#fa5278" strokeOpacity=".65"/>
    <path className="vhs-sync-heart" d="M88 81c-2-2-12-8-12-14 0-7 8-10 12-3 4-7 12-4 12 3 0 6-10 12-12 14Z" fill="#fa5278"/>
    <path d="M69 97h38M73 104h30" stroke="#8094a6" strokeOpacity=".48" strokeWidth="1.5" strokeLinecap="round"/>
    <rect x="80" y="116" width="16" height="2" rx="1" fill="#9baab8"/>
  </svg>
}

export function GuideHero({kind, label, caption}) {
  return <figure className="vhs-hero-figure"><div className="vhs-hero">
    {kind === 'install' ? <div className="vhs-app-art"><img src={officialIcon} alt={label}/><strong>HealthySync</strong><small>Yash Garg</small></div>
      : kind === 'syncing' ? <SyncDeviceArt/>
      : kind === 'success' || kind === 'failure' || kind === 'waiting'
        ? <div className={'vhs-result-disc '+kind} data-vhs-result={kind} aria-hidden="true"><Icon name={kind==='success'?'check':kind==='failure'?'xmark':'link'} size={58}/></div>
        : <img className={kind==='device'?'vhs-phone-art':'vhs-connect-art'} src={kind==='device'?phoneArt:connectArt} alt={label}/>}
  </div>{caption && <figcaption>{caption}</figcaption>}</figure>
}
const NativeButton=({children,pink=false})=><div className={'vhs-native-button'+(pink?' pink':'')}>{children}</div>
const Row=({children,sub,selected=false,icon='check',tail='chevronRight'})=><div className={'vhs-native-row'+(selected?' selected':'')}><Icon name={icon} size={23}/><span><strong>{children}</strong>{sub&&<small>{sub}</small>}</span><Icon name={tail} size={18}/></div>
const Field=({label,value,selected})=><div className="vhs-native-field-wrap"><small>{label}</small><div className={'vhs-native-field'+(selected?' selected':'')}>{value}</div></div>
const Credentials=({field})=><><Field label="Backend URL" value="https://…" selected={field==='url'}/><Field label="Auth token" value="••••••••••••" selected={field==='token'}/></>
const ScrollHint=({text})=><div className="vhs-native-hint"><Icon name="chevronDown" size={18}/>{text}</div>
export function GuideVisual({name,caption,scrollHint,allowFull=false,scopes=[],reference}) {
  let title,body
  switch(name){
    case 'welcome': title='Welcome to HealthySync';body=<><div className="vhs-native-heart"><Icon name="heart" size={62}/></div><p className="vhs-native-sub">Your health data, your choice.</p><NativeButton pink>Continue</NativeButton></>;break
    case 'destination':title='Storage Destination';body=<Row selected icon="link">My own backend</Row>;break
    case 'url':case 'token':case 'test':title='My own backend';body=<><Credentials field={name}/>{name==='test'&&<NativeButton>Save and Test</NativeButton>}</>;break
    case 'accepted':title='Connection test';body=<><Row selected sub="Backend accepted the configuration.">Connection successful</Row><NativeButton>Continue</NativeButton></>;break
    case 'fitness':title='Choose Health data';body=<>{allowFull?<><Row sub="7 types · essential data" icon="heart">Core</Row><Row selected sub="43 types" icon="figureRun" tail="check">Fitness</Row></>:scopes.map(([id,label,description])=><Row key={id} selected tail="check" sub={description}>{label}</Row>)}<ScrollHint text={scrollHint}/></>;break
    case 'accessButton':title='Choose Health data';body=<><ScrollHint text={scrollHint}/><p className="vhs-native-sub">Health data selected</p><NativeButton pink>Allow Health Access</NativeButton></>;break
    case 'permissions':title='Health Access';body=<><div className="vhs-native-apps"><Icon name="heart" size={34}/><Icon name="chevronRight" size={24}/><img src={officialIcon} alt="HealthySync"/></div><p className="vhs-native-sub">Allow “HealthySync” to access your Health data?</p>{allowFull?<div className="vhs-native-select">Select All 19 Topics</div>:scopes.map(([id,label,description])=><Row key={id} selected tail="check" sub={description}>{label}</Row>)}<ScrollHint text={scrollHint}/><NativeButton>Continue / Allow</NativeButton></>;break
    case 'historyPermission':title='Health Data Access';body=<><Row selected tail="check" icon="shield">Past 30 Days and Future Data</Row><Row icon="calendar">All historical data</Row><NativeButton>Allow</NativeButton></>;break
    case 'routes':title='Health Data';body=<><div className="vhs-native-row"><span><strong>Include workout GPS routes</strong><small>Off</small></span><span className="vhs-native-toggle"/></div><NativeButton>Save selection</NativeButton></>;break
    case 'sync':title='Dashboard';body=<><Row selected icon="clock">Sync Last 24 Hours</Row><Row icon="calendar">Sync historical data</Row></>;break
    case 'progress':title='Sync in progress';body=<><Row selected icon="clock">Syncing health data…</Row><div className="vhs-native-progress"><span/></div></>;break
    case 'history':title='Dashboard';body=<Row selected icon="calendar">Sync historical data</Row>;break
    case 'dates':title='Sync historical data';body=<><Field label="Start Date" value="…" selected/><Field label="End Date" value="…" selected/></>;break
    case 'historical':title='Sync historical data';body=<NativeButton>Keep Screen On &amp; Sync</NativeButton>;break
    default:return null
  }
  return <figure className="vhs-native-figure"><div className="vhs-native-preview" data-guide-illustration aria-label={caption}><h4>{title}</h4>{body}</div>{reference}</figure>
}
