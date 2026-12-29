// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import {setLang} from '../lib/i18n.js'
import InstallGuide from './InstallGuide.jsx'

let root,host
const button=txt=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===txt)
const click=b=>act(async()=>b.click())
const mount=props=>act(async()=>root.render(<InstallGuide onClose={()=>{}} detected={false} {...props}/>))
beforeEach(async()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;await setLang('en');host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks()})
it('chooses iPhone directly and renders five inert full-device steps',async()=>{
  await mount({})
  expect(host.textContent).not.toContain('Quick access')
  await click(button('iPhoneInstall from Safari'))
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuemax')).toBe('5')
  for(const label of ['I am in Safari','I opened Share','I found the option','I tapped Add','I opened VANT']){
    expect(host.querySelector('[data-guide-illustration] svg').getAttribute('viewBox')).toBe('0 0 390 844')
    expect(host.querySelector('[data-guide-illustration] button')).toBeNull()
    await click(button(label))
  }
  expect(host.textContent).toContain('We cannot verify installation from this browser tab.')
  expect(host.textContent).not.toContain('Installation detected')
})
it('Android goes directly to manual Chrome steps, not an automatic prompt',async()=>{
  await mount({})
  await click(button('AndroidInstall from Chrome'))
  expect(host.textContent).toContain('Open VANT in Chrome')
  expect(host.textContent).not.toContain('Simulate installation')
  for(const label of ['I am in Chrome','I opened the menu','I found the option','I confirmed','I opened VANT'])await click(button(label))
  await click(button('I cannot find the icon'))
  expect(host.textContent).toContain('Check the installation')
  await click(button('Review the guide'))
  expect(host.textContent).toContain('Open VANT in Chrome')
})
it('only a real browser installation signal claims success',async()=>{
  const close=vi.fn();await mount({onClose:close,detected:false})
  await click(button('AndroidInstall from Chrome'))
  await mount({onClose:close,detected:true})
  expect(host.textContent).toContain('Installation detected')
  await click(button('Done'));expect(close).toHaveBeenCalledWith(false)
})
it('explicit opt-out is the only permanent close and Escape dismisses for this visit',async()=>{
  const close=vi.fn();await mount({onClose:close})
  await click(button('Not now'));expect(close).toHaveBeenLastCalledWith(false)
  await click(button('Do not show again'));expect(close).toHaveBeenLastCalledWith(true)
  await act(async()=>host.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true})))
  expect(close).toHaveBeenLastCalledWith(false)
})
