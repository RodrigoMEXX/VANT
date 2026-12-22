// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {setLang} from '../lib/i18n.js'
import ProfileSetup, {profileSetupEligible} from './ProfileSetup.jsx'

let host,root
const user={id:'synthetic',name:'Long Athlete Name',profileSetupRequired:true,managedAccess:{role:'athlete',required:false}}
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text)
const click=b=>act(async()=>b.click())
const type=async v=>{const input=host.querySelector('input[type=text]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,v);input.dispatchEvent(new Event('input',{bubbles:true}))})}
beforeEach(async()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;vi.spyOn(window,'matchMedia').mockReturnValue({matches:false});await setLang('en');host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks()})
const mount=props=>act(async()=>root.render(<ProfileSetup user={user} onFinish={()=>{}} onComplete={async({name})=>({...user,preferredName:name,profileSetupRequired:false})} {...props}/>))
it('requires valid name, shows three progress steps, allows only optional photo to be skipped',async()=>{
  const onComplete=vi.fn(async({name})=>({...user,preferredName:name,profileSetupRequired:false}))
  const onFinish=vi.fn()
  await mount({onComplete,onFinish})
  expect(button('Continue').disabled).toBe(true)
  expect(button('Skip for now')).toBeUndefined()
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuemax')).toBe('3')
  const dialog=host.querySelector('dialog')
  await act(async()=>dialog.dispatchEvent(new Event('cancel',{cancelable:true})))
  expect(onFinish).not.toHaveBeenCalled()
  await type('Anita')
  expect(button('Continue').disabled).toBe(false)
  await click(button('Continue'))
  expect(host.textContent).toContain('Your profile, your identity.')
  expect(button('Add photo')).toBeDefined()
  await click(button('Skip for now'))
  expect(onComplete).toHaveBeenCalledWith({name:'Anita',photo:null})
  expect(host.textContent).toContain('All set, Anita!')
  await click(button('Enter VANT'))
  expect(onFinish).toHaveBeenCalledWith(expect.objectContaining({preferredName:'Anita',profileSetupRequired:false}))
})
it('does not claim success on failed persistence and preserves name on back',async()=>{
  const complete=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({...user,preferredName:'Ana',profileSetupRequired:false})
  await mount({user:{...user,preferredName:'Ana'},onComplete:complete})
  expect(host.querySelector('input').value).toBe('Ana')
  await click(button('Continue'))
  await click(button('Skip for now'))
  expect(host.querySelector('[role=alert]')).not.toBeNull()
  expect(button('Enter VANT')).toBeUndefined()
  await click(button('Skip for now'))
  expect(host.textContent).toContain('All set, Ana!')
})
it('only opens for an eligible, settled online athlete without an active workout or overlay',()=>{
 const valid={user,ready:true,settled:true,online:true,active:false,overlay:false}
 expect(profileSetupEligible(valid)).toBe(true)
 for(const change of [{user:{...user,profileSetupRequired:false}},{user:{...user,managedAccess:{role:'coach',required:false}}},{active:true},{overlay:true},{online:false},{settled:false},{ready:false}])
   expect(profileSetupEligible({...valid,...change})).toBe(false)
})
it('preserves edited name when the dialog pauses for an offline workout and resumes',async()=>{
  await mount({})
  await type('Anita')
  await mount({paused:true})
  expect(host.querySelector('dialog').open).toBe(false)
  await mount({paused:false})
  expect(host.querySelector('dialog').open).toBe(true)
  expect(host.querySelector('input[type=text]').value).toBe('Anita')
})
it('shows explicit interrupted intent recovery, never pretends a pending photo was skipped',async()=>{
  const complete=vi.fn(async fields=>({...user,preferredName:'Ana',profileSetupRequired:false}))
  await mount({user:{...user,profileSetupPending:true},onComplete:complete})
  expect(host.textContent).toContain('Finish your profile')
  expect(button('Skip for now')).toBeUndefined()
  await click(button('Continue without photo'))
  expect(complete).toHaveBeenCalledWith({name:'',photo:null,resume:true,skipPhoto:true})
  expect(host.textContent).toContain('All set, Ana!')
})
