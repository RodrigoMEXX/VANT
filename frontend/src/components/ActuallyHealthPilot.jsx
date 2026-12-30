import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { getLang } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { isHealthSyncIPhone } from '../lib/healthsync-freshness.js'
import { PILOT_HOST } from '../lib/connect-sync-pilot.js'
import './ConnectSyncPilot.css'

const ROOT='/api/healthsync/actually-pilot'
const L=(en,es)=>/^es(?:-|$)/i.test(getLang()||'')?es:en

export function ActuallyHealthPilot(){
  const owner=useStore(s=>s.user?.id), healthsync=useStore(s=>s.config?.healthsync===true)
  if(!owner||!healthsync||!isHealthSyncIPhone()||globalThis.location?.hostname!==PILOT_HOST)return null
  return <Pilot key={owner} owner={owner}/>
}
function Pilot({owner}){
  const [status,setStatus]=useState(null),[credential,setCredential]=useState(null),[consent,setConsent]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(false),[copied,setCopied]=useState('')
  const alive=useRef(true), epoch=useRef(0), changing=useRef(false), credentialRef=useRef(null)
  const rememberCredential=value=>{credentialRef.current=value;setCredential(value)}
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  const valid=()=>alive.current&&useStore.getState().user?.id===owner
  useEffect(()=>{
    let stopped=false, timer, controller
    const poll=async()=>{
      if(stopped)return
      if(!document.hidden&&!changing.current){
        controller=new AbortController()
        const generation=epoch.current
        try{
          const s=await api(ROOT+'/status',{signal:controller.signal})
          const current=()=>!stopped&&valid()&&generation===epoch.current
          if(current()){
            setStatus(s)
            if(!s.active)rememberCredential(null)
            else if(!credentialRef.current||credentialRef.current.expiresAt!==s.expiresAt){
              rememberCredential(null)
              const restored=await api(ROOT+'/credentials',{method:'POST',signal:controller.signal})
              if(current()&&restored.expiresAt===s.expiresAt){rememberCredential(restored);setError(false)}
            }
          }
        }catch{if(!stopped&&valid()&&generation===epoch.current)setError(true)}
      }
      if(!stopped)timer=setTimeout(poll,3000)
    }
    poll()
    return()=>{stopped=true;clearTimeout(timer);controller?.abort()}
  },[owner])
  const post=async(path,body)=>{
    if(changing.current)return
    changing.current=true;epoch.current++;setBusy(true);setError(false)
    try{
      const r=await api(ROOT+path,{method:'POST',...(body?{body:JSON.stringify(body)}:{})})
      if(!valid())return
      if(path==='/start'){
        rememberCredential(r);setStatus({active:true,verified:false,receipt:null,expiresAt:r.expiresAt});setCopied('')
      }else if(path==='/stop'){rememberCredential(null);setStatus({active:false});setConsent(false);setCopied('')}
      else setStatus(r)
    }catch{if(valid())setError(true)}
    finally{changing.current=false;epoch.current++;if(valid())setBusy(false)}
  }
  const copy=async(field)=>{
    if(!credential)return
    try{await navigator.clipboard.writeText(field==='url'?credential.url:'Bearer '+credential.token);if(valid())setCopied(field)}
    catch{if(valid())setError(true)}
  }
  const waiting=status?.observingSince!=null&&!status.receipt&&Date.now()-status.observingSince<5*60_000
  const receipt=status?.receipt
  return <section className="connect-pilot" data-actually-pilot>
    <h4>{L('Actually Free Health Data · test','Actually Free Health Data · prueba')}</h4>
    <p>{L('Independent Staging test. No changes to HealthySync or your workout history.','Prueba independiente de Staging. No modifica HealthySync ni tu historial.')}</p>
    {!status?.active?<>
      <label className="connect-pilot-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{L('Allow temporary workout-only test receipts. No routes, sleep or other data.','Autorizo recibos temporales solo de entrenamientos. Sin rutas, sueño ni otros datos.')}</label>
      <button className="btn primary" data-start disabled={!consent||busy} onClick={()=>post('/start',{consent:true,zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'})}>{L('Generate private test credentials','Generar credenciales privadas de prueba')}</button>
    </>:<>
      {credential?<>
        <p>{L('In Actually, add a custom Webhook destination, not Agent Office. Select Workouts only; GPS off; from today.','En Actually, añade un destino Webhook personalizado, no Agent Office. Selecciona solo Workouts, GPS apagado y fecha desde hoy.')}</p>
        <button className="btn tinted" onClick={()=>copy('url')}>{copied==='url'?L('Copied','Copiado'):L('Copy webhook URL','Copiar URL del webhook')}</button>
        <p>{L('Add header named Authorization, then paste the value below (includes Bearer).','Agrega un header llamado Authorization y pega el valor de abajo (incluye Bearer).')}</p>
        <button className="btn tinted" onClick={()=>copy('token')}>{copied==='token'?L('Copied','Copiado'):L('Copy authorization','Copiar autorización')}</button>
        <p>{L('Save and Send test. Enable the destination. Leave Actually in the background. Credentials expire in 45 minutes.','Guarda y pulsa Send test. Activa el destino. Deja Actually en segundo plano. Las credenciales vencen en 45 minutos.')}</p>
      </>:<p>{L('Restoring your private test credentials…','Recuperando tus credenciales privadas de prueba…')}</p>}
      <p role="status">{status.verified?L('Webhook verified','Webhook verificado'):L('Waiting for webhook test','Esperando prueba del webhook')}</p>
      <button className="btn primary" disabled={busy||!status.verified} onClick={()=>post('/observe')}>{L('Start new latency test','Iniciar nueva prueba de latencia')}</button>
      {waiting&&<p role="status">{L('Waiting for a new workout… Finish a workout on the watch and stay in VANT.','Esperando un nuevo entrenamiento… Finaliza en el reloj y quédate en VANT.')}</p>}
      {status.observingSince!=null&&!waiting&&!receipt&&<p role="status">{L('No fresh workout arrived in five minutes.','No llegó ningún entrenamiento nuevo en cinco minutos.')}</p>}
      {receipt&&<div role="status" className="connect-pilot-feedback">
        <p>{L('Workout end → server','Fin del entrenamiento → servidor')}: {receipt.endToServerSeconds.toFixed(1)} s</p>
        <p>{L('Duration','Duración')}: {Math.round(receipt.durationSeconds)} s{receipt.distanceMeters!=null?' · '+(receipt.distanceMeters/1000).toFixed(2)+' km':''}{receipt.avgHr!=null?' · '+Math.round(receipt.avgHr)+' bpm':''}</p>
        {receipt.count>1&&<p>{L('Several workouts arrived; timing is ambiguous.','Llegaron varios entrenamientos; tiempo ambiguo.')}</p>}
      </div>}
      <button className="btn plain" disabled={busy} onClick={()=>post('/stop')}>{L('Revoke test credentials','Revocar credenciales de prueba')}</button>
    </>}
    {error&&<p role="alert">{L('Could not complete the request. Try again.','No se pudo completar. Intenta de nuevo.')}</p>}
  </section>
}
