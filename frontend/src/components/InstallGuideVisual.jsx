// Original, inert browser/system illustrations based on the approved full-device V4.
// Home image: the actual local QA frontend with an empty synthetic guest, no account,
// no staging banner/hostname, no personal data. System icons are original vector geometry.
import {useId} from 'react'
import {baseLang,getLang} from '../lib/i18n.js'
import homeEs from '../assets/install-guide/home-es.jpg'
import homeEn from '../assets/install-guide/home-en.jpg'
import vantIcon from '../assets/vant/vant-symbol-app-icon.svg'

const dark='#101317',ink='#202124',teal='#00b7ac'
const txt=(x,y,children,props={})=><text x={x} y={y} fill={ink} fontFamily="-apple-system,BlinkMacSystemFont,Arial,sans-serif" fontSize="15" {...props}>{children}</text>
const line=(x1,y1,x2,y2,stroke='#d0d0d4')=><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth="1"/>
const box=(x,y,w,h,r,fill,props={})=><rect x={x} y={y} width={w} height={h} rx={r} fill={fill} {...props}/>
const focus=(x,y,w,h,r=10)=><rect x={x} y={y} width={w} height={h} rx={r} fill="#1fd1c2" fillOpacity=".12" stroke={teal} strokeWidth="2.5"/>
const iconPath={
  back:'M13 4 5 12l8 8',forward:'m9 5 7 7-7 7',
  share:'M7 8H4v13h16V8h-3M12 16V2m-4 4 4-4 4 4',
  plus:'M3 3h18v18H3zM12 7v10m-5-5h10',
  refresh:'M20 5v6h-6m6 0a8 8 0 1 0-3 8',
  home:'m3 10 9-7 9 7v11h-6v-7H9v7H3z',
  book:'M6 3h12v18l-6-4-6 4z',
  copy:'M7 7h12v14H7zM4 17H3V3h12v2',
  glasses:'M11 12h2M11 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0zm12 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  star:'m12 2 3.2 6.4 7 1-5.1 5 1.2 7-6.3-3.3L5.7 21l1.2-7-5.1-5 7-1z',
  note:'M3 3h18v18H3zM6 14l3-4 3 4 4-5',
  search:'M5 3h10v8M5 3v18h10m-7-14h4m5 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8m3 7 2 2',
  print:'M5 7V2h14v5M3 8h18v10h-4m-10 0H3zM7 15h10v7H7z',
  download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
  x:'M5 5l14 14M5 19 19 5',
  tune:'M3 7h6m4 0h8M3 17h11m4 0h3M9 4v6m5 4v6',
  info:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8h.01',
}
function Glyph({name,x,y,size=22,color=ink}) {
  if(name==='dots'||name==='menu')return <g transform={`translate(${x} ${y}) scale(${size/24})`} fill={color}>{[5,12,19].map(k=><circle key={k} cx={name==='dots'?k:12} cy={name==='dots'?12:k} r="1.8"/>)}</g>
  if(name==='page')return <g transform={`translate(${x} ${y}) scale(${size/20})`} fill={color}>{[1,6.4,11.8].map((n,i)=><rect key={n} x="1" y={n} rx="1.15" height="2.3" width={i===2?12:18}/>)}</g>
  return <path transform={`translate(${x} ${y}) scale(${size/24})`} d={iconPath[name]||''} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
}
function Status({android=false,light=false,transparent=false}){
  const c=light?'#171717':'#fff'
  const bg=transparent?'none':light?(android?'#e4e6eb':'#f6f6f8'):'#090a0c'
  return <g>
    {box(6,6,378,android?28:39,0,bg)}
    {txt(28,android?25:33,android?'9:30':'9:41',{fill:c,fontSize:android?14:15,fontWeight:android?500:650})}
    {android?<circle cx="195" cy="18" r="5.5" fill="#050607"/>:box(149.5,13,91,25,13,'#000')}
    {android?<g fill={c}><path d="M319 16a12 12 0 0 1 15 0l-7.5 9z"/><path d="M337 25l12-12v12z"/>{box(354,13,8,12,1,c)}{box(356,11,4,3,0.5,c)}</g>
      :<g fill={c}><rect x="303" y="27" width="3.8" height="4.2" rx="1"/><rect x="308.2" y="24" width="3.8" height="7.2" rx="1"/><rect x="313.4" y="21" width="3.8" height="10.2" rx="1"/><rect x="318.6" y="18" width="3.8" height="13.2" rx="1"/><g transform="translate(328 18)"><path d="M.5 3.8C5-.4 13-.4 17.5 3.8l-2 2.1a10 10 0 0 0-13 0z"/><path d="M4 7.4a7.5 7.5 0 0 1 10 0l-2 2a4.5 4.5 0 0 0-6 0z"/><path d="M7 11a3 3 0 0 1 4 0l-2 2z"/></g><rect x="349" y="19" width="23" height="12" rx="3" fill="none" stroke={c} strokeOpacity=".6" strokeWidth="1.1"/>{box(351,21,19,8,1.6,c)}{box(374,23,2,4,1,c,{opacity:.65})}</g>}
  </g>
}
const NativeApp=({x=18,y=54,size=52})=><image href={vantIcon} x={x} y={y} width={size} height={size}/>
const gesture=(light=false)=>box(134,827,122,4,2,light?'#191919':'#eee')
const actionRow=(y,label,icon,selected=false)=> <g key={label}>{selected&&focus(23,y-4,344,43,10)}<Glyph name={icon} x={36} y={y+5} size={23}/>{txt(71,y+23,label,{fontSize:15})}{line(71,y+41,360,y+41)}</g>
function hostText(){
  // Never embed a deployment host in the asset. Only the current document's hostname is shown.
  const h=String(globalThis.location?.hostname||'VANT')
  return h.length>28?h.slice(0,25)+'…':h
}
function IOSBrowser({step,T}){
  const bg=homeEs
  return <>
    <image href={baseLang(getLang())==='es'?bg:homeEn} x="6" y="45" width="378" height="734" preserveAspectRatio="xMidYMid meet"/>
    <Status/>
    {box(14,781,39,39,20,'#aeb9c1')}{box(61,781,268,39,20,'#aeb9c1')}{box(337,781,39,39,20,'#aeb9c1')}
    <Glyph name="back" x={23} y={789} size={22}/><Glyph name="page" x={74} y={793} size={16}/>{txt(97,805,hostText(),{fontSize:12,fontWeight:600})}<Glyph name="refresh" x={301} y={790} size={20}/><Glyph name="dots" x={344} y={789} size={24}/>
    {step===1&&<>
      {focus(70,788,26,25,6)}{box(14,618,260,153,20,'#ebebee')}
      {txt(48,651,T('Website settings'),{fontSize:15})}<Glyph name="page" x={26} y={636} size={18}/>{line(24,665,264,665)}
      <Glyph name="glasses" x={26} y={678} size={18}/>{txt(48,693,T('Show Reader'),{fontSize:15})}{line(24,707,264,707)}
      {focus(19,713,250,44,10)}<Glyph name="share" x={26} y={722} size={21}/>{txt(52,739,T('Share'),{fontSize:15})}
    </>}
    {gesture()}
  </>
}
function ShareAppGlyph({symbol,x,y}){
  return <g transform={`translate(${x} ${y})`}>
    {symbol==='air'?<g fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"><circle cx="17.5" cy="14" r="3" fill="#fff"/><path d="M9 22a12 12 0 1 1 17 0M5 26a17 17 0 1 1 25 0M17.5 17l-8 15h16z" fill="none"/><path d="m17.5 17-8 15h16z" fill="#fff" stroke="none"/></g>:symbol==='msg'?<path d="M33 15a15 15 0 0 1-15 13 16 16 0 0 1-7-1.5L3 32l3-9a12 12 0 0 1-3-8 15 15 0 0 1 30 0z" fill="#fff"/>:symbol==='mail'?<g><rect x="0" y="5" width="35" height="25" rx="4" fill="#fff"/><path d="m1 7 16.5 13L34 7M1 28l11-9m22 9-11-9" stroke="#86b4eb" strokeWidth="1.6" fill="none"/></g>:<g><rect x="0" y="0" width="35" height="35" rx="3" fill="#fff"/><rect x="0" y="0" width="35" height="9" rx="2" fill="#f6c82f"/>{[14,20,26].map(n=><line key={n} x1="5" y1={n} x2="30" y2={n} stroke="#b5b5ba"/>)}</g>}
  </g>
}
function IOSShare({T}){
  const apps=[['AirDrop','#087df0','air'],[T('Messages'),'#1bd24c','msg'],['Mail','#0a9deb','mail'],[T('Notes'),'#f5cf32','notes']]
  return <>
    {box(6,6,378,832,42,'#f6f6f8')}<Status light/>
    <NativeApp x={21} y={62} size={56}/>{txt(92,84,'VANT',{fontSize:19,fontWeight:700})}{txt(92,103,hostText(),{fontSize:12,fill:'#777'})}
    {box(335,61,36,36,19,'#e7e8eb')}<Glyph name="x" x={343} y={69} size={20}/>
    {line(24,136,366,136)}
    {apps.map(([label,color,symbol],n)=><g key={label}>{box(32+n*92,151,55,55,13,color)}<ShareAppGlyph symbol={symbol} x={42+n*92} y={161}/>{txt(59.5+n*92,224,label,{fontSize:12,textAnchor:'middle'})}</g>)}
    {line(24,240,366,240)}
    {[['copy',T('Copy')],['book',T('Bookmarks')],['glasses',T('Reading List')],['forward',T('View less')]].map(([glyph,label],n)=><g key={glyph}>{box(32+n*92,256,53,53,27,'#e6e6e9')}<Glyph name={glyph} x={46+n*92} y={270} size={25}/>{txt(58+n*92,327,label,{fontSize:11,textAnchor:'middle'})}</g>)}
    {box(18,349,354,236,18,'#e8e8eb')}
    {actionRow(359,T('Add bookmark'),'book')}{actionRow(405,T('Add to Favorites'),'star')}{actionRow(451,T('Add to Quick Note'),'note')}{actionRow(497,T('Find on Page'),'search')}{actionRow(543,T('Add to Home Screen'),'plus',true)}
    {box(18,600,354,100,18,'#e8e8eb')}{actionRow(610,T('Markup'),'note')}{actionRow(656,T('Print'),'print')}
    {gesture(true)}
  </>
}
function IOSConfirm({T}){
  return <>{box(6,6,378,832,42,'#f2f2f6')}<Status light/>
    {txt(25,79,T('Cancel'),{fill:'#007aff',fontSize:16})}{focus(303,53,68,40,9)}{txt(359,79,T('Add'),{textAnchor:'end',fill:'#007aff',fontSize:16,fontWeight:650})}
    {txt(22,133,T('Add to Home Screen'),{fontSize:26,fontWeight:760})}
    {box(20,158,350,78,15,'#fff')}<NativeApp x={31} y={170} size={54}/>{txt(100,190,'VANT',{fontSize:18,fontWeight:700})}{txt(100,213,hostText(),{fontSize:13,fill:'#808084'})}
    {box(20,253,350,58,15,'#fff')}{focus(20,253,350,58,15)}{txt(32,287,T('Open as Web App'),{fontSize:16})}{box(308,268,48,29,15,'#34c759')}{box(331,272,21,21,11,'#fff')}
    {txt(28,340,T('Open VANT as an app from Home.'),{fontSize:12,fill:'#777'})}{gesture(true)}
  </>
}
function AndroidBrowser({step,T}){
  return <>
    {box(6,6,378,832,38,'#e4e6eb')}<Status android light/>
    <image href={baseLang(getLang())==='es'?homeEs:homeEn} x="6" y="83" width="378" height="730" preserveAspectRatio="xMidYMid meet"/>
    <Glyph name="home" x={18} y={45} size={22}/>
    {box(46,39,277,36,18,'#f8f9fa')}<Glyph name="tune" x={57} y={47} size={20}/>{txt(82,62,hostText(),{fontSize:13})}
    {box(330,48,20,20,4,'none',{stroke:ink,strokeWidth:1.7})}{txt(340,62,'1',{fontSize:12,textAnchor:'middle'})}<Glyph name="menu" x={357} y={44} size={25}/>
    {step===1&&focus(353,40,29,33,8)}
    {step===2&&<>
      {box(99,33,279,264,10,'#f7f8fa')}
      {['forward','star','download','info','refresh'].map((g,i)=><Glyph key={g} name={g} x={115+i*50} y={46} size={22}/>)}
      {line(105,81,371,81)}
      {[['plus',T('New tab')],['share',T('Share…')],['download',T('Install and create shortcut')],['menu',T('Settings')]].map(([glyph,label],i)=><g key={glyph}>{i===2&&focus(105,89+i*48,267,43,8)}<Glyph name={glyph} x={116} y={97+i*48} size={23}/>{txt(149,116+i*48,label,{fontSize:label.length>32?12:15})}</g>)}
    </>}
    {step===3&&<>
      {box(6,83,378,730,0,'#000',{opacity:.48})}
      {box(6,710,378,103,23,'#f6f7fb')}{box(177,719,36,4,2,'#c1c4c8')}<NativeApp x={23} y={740} size={48}/>{txt(82,760,'VANT',{fontSize:17,fontWeight:700})}{txt(82,780,hostText(),{fontSize:11,fill:'#666'})}
      {box(270,746,100,41,22,'#0b57d0')}{focus(267,743,106,47,22)}{txt(320,772,T('Install'),{fontSize:15,textAnchor:'middle',fontWeight:650,fill:'#fff'})}
    </>}
    {box(6,813,378,25,0,'#e4e6eb')}{gesture(true)}
  </>
}
function Home({android,T}){
  return <>{box(6,6,378,832,38,'#182941')}<Status android={android} transparent/>
    <NativeApp x={32} y={82} size={63}/>{focus(29,79,69,69,15)}{txt(63.5,160,'VANT',{fontSize:13,textAnchor:'middle',fill:'#fff'})}
    {Array.from({length:3},(_,i)=>box(120+i*88,82,63,63,14,'#20354f',{key:i,stroke:'#fff',strokeOpacity:.08}))}
    {box(24,724,342,88,30,'#c3d7e9',{opacity:.13})}{gesture()}
  </>
}
export default function InstallGuideVisual({platform,step,T}){
  const clip=useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const android=platform==='android'
  return <figure className="vig-illustration" data-guide-illustration aria-label={T('Noninteractive illustration of the full phone')}>
    <svg viewBox="0 0 390 844" role="img" aria-label={T('Noninteractive illustration of the full phone')} focusable="false">
      <defs><clipPath id={clip}><rect x="6" y="6" width="378" height="832" rx={android?34:43}/></clipPath></defs>
      {box(1,1,388,842,android?41:50,dark,{stroke:'#717681',strokeWidth:2})}
      <g clipPath={`url(#${clip})`}>
        {box(6,6,378,832,0,'#090a0b')}
        {step===4?<Home android={android} T={T}/>:android?<AndroidBrowser step={step} T={T}/>:step===2?<IOSShare T={T}/>:step===3?<IOSConfirm T={T}/>:<IOSBrowser step={step} T={T}/>}
      </g>
    </svg>
    <figcaption>{step===4?T('Example of Home. The icon position can vary.'):T('Illustration only. Follow the steps on your device.')}</figcaption>
  </figure>
}
