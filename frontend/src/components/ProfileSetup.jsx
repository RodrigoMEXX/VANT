import {useEffect,useId,useRef,useState} from 'react'
import {getLang,t as translate,useLang} from '../lib/i18n.js'
import {api,apiUpload} from '../lib/api.js'
import {avatarOf} from '../lib/avatar.js'
import {useStore} from '../store/useStore.js'
import Icon from './Icon.jsx'
import {Button} from './ui.jsx'
import {AvatarCropSheet,AvatarFace} from './Avatar.jsx'
import './MorningCheckin.css'
import './ProfileSetup.css'

const es = {
  'Profile setup progress':'Progreso del perfil',
  'What should we call you?':'¿Cómo quieres que te llamemos?',
  'Choose the name we use to address you in VANT.':'Elige el nombre con el que quieres que nos dirijamos a ti en VANT.',
  'Your name':'Tu nombre',
  'Your profile, your identity.':'Tu perfil, tu identidad.',
  'Add a profile photo to make VANT feel more like you.':'Añade una foto de perfil para hacer VANT más tuyo.',
  'Add a profile photo so your coach can recognize you, if you choose to share it.':'Añade una foto de perfil para que tu coach pueda reconocerte, si decides compartirla.',
  'Add photo':'Añadir foto',
  'Change photo':'Cambiar foto',
  'Skip for now':'Omitir por ahora',
  'Continue':'Continuar',
  'Back':'Atrás',
  'All set, {0}!':'¡Todo listo, {0}!',
  'Your profile is updated. Keep training and giving your best.':'Tu perfil está actualizado. Ya puedes seguir entrenando y dando lo mejor de ti.',
  'Enter VANT':'Entrar a VANT',
  'Could not save your profile. Try again.':'No se pudo guardar tu perfil. Inténtalo de nuevo.',
  'Saving…':'Guardando…',
  'Finish your profile':'Termina tu perfil',
  'Your previous photo choice was submitted. Retry to finish or continue without that photo.':'Tu elección de foto anterior se recibió. Intenta finalizar de nuevo o continúa sin esa foto.',
  'Try again':'Reintentar',
  'Continue without photo':'Continuar sin foto',
}
const t=(key,...args)=>translate(getLang()==='es'&&Object.hasOwn(es,key)?es[key]:key,...args)
const clean=value=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim()
const valid=value=>!!clean(value)&&[...clean(value)].length<=10
const initialName=user=>valid(user.preferredName)?clean(user.preferredName):valid(user.name)?clean(user.name):''
export function profileSetupEligible({user,ready,settled,online,active,overlay}) {
  return !!(ready&&settled&&online&&!active&&!overlay&&user?.profileSetupRequired===true&&
    user.managedAccess?.role==='athlete'&&user.managedAccess.required===false)
}

// Uses the exact existing upload and sync paths. No custom state document or shared avatar grant.
export async function completeProfileSetup(uid,{name,photo,resume=false,skipPhoto=false}) {
  const check=()=>{
    const st=useStore.getState()
    if(st.user?.id!==uid||st.user.managedAccess?.required!==false||!st.ownsDeviceCopy(uid)||st.sync?.held)throw new Error('account-changed')
    return st
  }
  const headers={'X-OpenGym-Account':String(uid)}
  check()
  const {user:latest}=await api('/api/me',{cache:'no-store'})
  check()
  if(latest?.id!==uid||latest.managedAccess?.required!==false||latest.managedAccess.role!=='athlete')throw new Error('account-changed')
  if(latest.profileSetupRequired===false)return latest
  if(latest.profileSetupRequired!==true)throw new Error('setup-unavailable')
  if(latest.profileSetupPending&&!resume)throw Object.assign(new Error('pending setup'),{code:'profile-setup-pending'})
  if(photo&&!resume) {
    const {media,blob}=photo
    await apiUpload('/api/media/'+media.hash,blob,media.mime,{headers:{...headers,'X-Vant-Media-Purpose':'avatar'}})
    check()
  }
  // The final account-bound endpoint attaches the uploaded blob and completes the setup.
  // No full-document state PUT or pull is initiated by this flow; normal revision polling
  // brings the avatar to each signed-in device.
  const body=resume?{resume:true,skipPhoto}:{name,...(photo?{avatarHash:photo.media.hash,avatarEdge:photo.media.width}:{})}
  const {user:result}=await api('/api/account/profile-setup',{method:'POST',headers,body:JSON.stringify(body)})
  check()
  if(result?.id!==uid||result.profileSetupRequired!==false)throw new Error('unconfirmed')
  return result
}

export default function ProfileSetup({user,onFinish,paused=false,onComplete=fields=>completeProfileSetup(user.id,fields)}) {
  useLang()
  const avatarRef=useStore(s=>s.S.avatar)
  const avatar=avatarOf({avatar:avatarRef})
  const dialog=useRef(null),scroll=useRef(null),title=useRef(null),file=useRef(null)
  const titleId=useId(),busyRef=useRef(false),alive=useRef(false)
  const [name,setName]=useState(()=>initialName(user))
  const [step,setStep]=useState(()=>user.profileSetupPending?1:0),[direction,setDirection]=useState('forward')
  const [pending,setPending]=useState(!!user.profileSetupPending)
  const [selected,setSelected]=useState(null),[cropping,setCropping]=useState(null),[preview,setPreview]=useState(null)
  const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  useEffect(()=>{
    const el=dialog.current
    if(paused){if(el.open)el.close?.();return}
    if(!el.open){if(typeof el.showModal==='function')el.showModal();else el.open=true}
    return()=>{if(el.open)el.close?.()}
  },[paused])
  useEffect(()=>{if(user.profileSetupPending){setPending(true);setStep(1);setCropping(null)}},[user.profileSetupPending])
  useEffect(()=>{
    if(!selected){setPreview(null);return}
    const url=URL.createObjectURL(selected.blob);setPreview(url)
    return()=>URL.revokeObjectURL(url)
  },[selected])
  useEffect(()=>{
    const node=scroll.current,content=node?.firstElementChild
    if(!node||!content)return
    node.scrollTop=0;title.current?.focus({preventScroll:true})
    const measure=()=>{if(node.clientHeight>0)node.dataset.fits=String(node.scrollHeight<=node.clientHeight+1)}
    measure()
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null
    observer?.observe(node);observer?.observe(content);window.addEventListener('resize',measure)
    return()=>{observer?.disconnect();window.removeEventListener('resize',measure)}
  },[step,cropping,paused])
  function go(next,dir='forward') {setDirection(dir);setError('');setStep(next)}
  async function finish(photo,options={}) {
    if(busyRef.current||(!options.resume&&!valid(name)))return
    busyRef.current=true;setBusy(true);setError('')
    try {
      const confirmed=await onComplete({name:clean(name),photo,...options})
      if(!confirmed?.preferredName||confirmed.profileSetupRequired!==false)throw new Error('unconfirmed')
      if(alive.current){setPending(false);setResult(confirmed);go(2)}
    }catch(e){if(alive.current){
      if(e?.code==='profile-setup-pending'){setPending(true);setStep(1);setCropping(null)}
      setError(t('Could not save your profile. Try again.'))
    }}
    finally{busyRef.current=false;if(alive.current)setBusy(false)}
  }
  function advanceName(event) {event.preventDefault();if(valid(name)){setName(clean(name));go(1)}}
  const pick=()=>file.current?.click()
  const hasPhoto=avatar?.type==='photo'
  return <dialog ref={dialog} className="morning-checkin profile-setup" aria-modal="true" aria-labelledby={titleId}
    onCancel={e=>e.preventDefault()}>
    <header className="morning-header">
      {step===1&&!cropping&&!pending?<button type="button" className="iconbtn" aria-label={t('Back')} disabled={busy} onClick={()=>go(0,'back')}><Icon name="chevronLeft"/></button>:<span className="profile-setup-spacer"/>}
      <span className="morning-brand">VANT</span><span className="profile-setup-spacer"/>
    </header>
    <div className="morning-progress" role="progressbar" aria-label={t('Profile setup progress')} aria-valuemin={0} aria-valuemax={3} aria-valuenow={step+1}>
      {[0,1,2].map(i=><span key={i} data-filled={i<=step}/>)}
    </div>
    <main ref={scroll} className="morning-scroll">
      <div key={cropping?'crop':step} className="morning-content morning-step profile-setup-content" data-direction={direction}>
        {step===0?<form onSubmit={advanceName} className="profile-setup-form">
          <div className="profile-setup-center">
            <Icon name="personCircle" className="morning-symbol"/>
            <h2 ref={title} id={titleId} tabIndex={-1}>{t('What should we call you?')}</h2>
            <p className="muted">{t('Choose the name we use to address you in VANT.')}</p>
            <label className="profile-setup-field">
              <input type="text" autoComplete="nickname" aria-label={t('Your name')} placeholder={t('Your name')}
                value={name} onChange={e=>setName([...e.target.value].slice(0,10).join(''))} aria-describedby={titleId+'-count'}/>
              <span id={titleId+'-count'}>{[...name].length}/10</span>
            </label>
          </div>
          <Button type="submit" variant="primary" className="profile-setup-primary" disabled={!valid(name)}>{t('Continue')}</Button>
        </form>:step===1&&pending?<>
          <div className="profile-setup-center">
            <Icon name="camera" className="morning-symbol"/>
            <h2 ref={title} id={titleId} tabIndex={-1}>{t('Finish your profile')}</h2>
            <p className="muted">{t('Your previous photo choice was submitted. Retry to finish or continue without that photo.')}</p>
          </div>
          {error&&<p role="alert" className="small profile-setup-error">{error}</p>}
          <Button type="button" variant="primary" className="profile-setup-primary" disabled={busy} onClick={()=>finish(null,{resume:true})}>{t(busy?'Saving…':'Try again')}</Button>
          <Button type="button" variant="ghost" className="morning-skip" disabled={busy} onClick={()=>finish(null,{resume:true,skipPhoto:true})}>{t('Continue without photo')}</Button>
        </>:step===1&&cropping?<div className="profile-setup-crop" id={titleId}>
          <AvatarCropSheet file={cropping} close={()=>setCropping(null)} onPrepared={out=>{setSelected(out);setError('')}} onError={setError}/>
          {error&&<p role="alert" className="small profile-setup-error">{error}</p>}
        </div>:step===1?<>
          <div className="profile-setup-center">
            <button type="button" className="profile-setup-photo" aria-label={t(selected||hasPhoto?'Change photo':'Add photo')} onClick={pick} disabled={busy}>
              {preview?<img src={preview} alt=""/>:hasPhoto?<AvatarFace name={name} className="sp-avatar"/>:<Icon name="camera"/>}
              {(hasPhoto||preview)&&<span className="profile-setup-camera-badge"><Icon name="camera"/></span>}
            </button>
            <h2 ref={title} id={titleId} tabIndex={-1}>{t('Your profile, your identity.')}</h2>
            <p className="muted">{t(user.managedAccess?.coach?'Add a profile photo so your coach can recognize you, if you choose to share it.':'Add a profile photo to make VANT feel more like you.')}</p>
            <input ref={file} type="file" accept="image/*" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f){setError('');setCropping(f)}}}/>
          </div>
          {error&&<p role="alert" className="small profile-setup-error">{error}</p>}
          <Button type="button" variant="primary" className="profile-setup-primary" disabled={busy} onClick={()=>selected||hasPhoto?finish(selected):pick()}>{t(busy?'Saving…':selected||hasPhoto?'Continue':'Add photo')}</Button>
          <Button type="button" variant="ghost" className="morning-skip" disabled={busy} onClick={()=>finish(null)}>{t('Skip for now')}</Button>
        </>:<>
          <div className="profile-setup-center">
            <Icon name="checkCircle" className="morning-symbol"/>
            <h2 ref={title} id={titleId} tabIndex={-1}>{t('All set, {0}!',result?.preferredName)}</h2>
            <p className="muted">{t('Your profile is updated. Keep training and giving your best.')}</p>
          </div>
          <Button type="button" variant="primary" className="profile-setup-primary" onClick={()=>onFinish(result)}>{t('Enter VANT')}</Button>
        </>}
      </div>
    </main>
  </dialog>
}
