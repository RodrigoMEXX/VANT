// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import MorningCheckin from './MorningCheckin.jsx'
import VantStatus from './VantStatus.jsx'
import {setLang} from '../lib/i18n.js'

let host,root
const morning={local_date:'2026-12-17',input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},
  readiness:{score:null,mode:'unavailable',revision:1},pending_questions:['sleep','recovery']}
const metrics={readiness:{status:'missing'},sleep:{status:'missing'},demand:{status:'partial',value:20.37,max:21,unit:'index_0_21'}}
const mount=props=>act(async()=>root.render(<MorningCheckin morning={morning} metrics={metrics} onClose={()=>{}} {...props}/>))
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text)
const click=b=>act(async()=>b.click())
beforeEach(async()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true; await setLang('en')
  host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove()})
it('does not record untouched sleep; explicit zero and skipping preserve partial inputs',async()=>{
  const save=vi.fn(async()=>true)
  await mount({onSave:save})
  expect(button('Continue').disabled).toBe(true)
  expect(save).not.toHaveBeenCalled()
  // The slider starts visually at eight hours but zero requires an explicit selection.
  const slider=host.querySelector('input[type=range]')
  await act(async()=>{slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}))})
  await click(button('Continue'))
  expect(save).toHaveBeenCalledWith({sleep_minutes:0})
  expect(host.textContent).toContain('How recovered do you feel?')
  await click(button('Skip for today'))
  expect(save).toHaveBeenCalledTimes(1)
  expect(host.textContent).toContain('All set')
})
it('offers only the needed relative question and sends its assessment revision',async()=>{
  const save=vi.fn(async()=>true)
  await mount({morning:{...morning,sleep:{source:'wearable',value:90},readiness:{score:82,base:82,mode:'wearable',revision:3},pending_questions:['relative']},onSave:save})
  expect(host.querySelector('input[type=range]')).toBeNull()
  expect(host.textContent).toContain('82%')
  await click(button('I feel better'))
  expect(save).toHaveBeenCalledWith({relative_feedback:'better',assessment_revision:3})
})
it('retains the response on network failure, then allows explicit retry',async()=>{
  const save=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true)
  await mount({morning:{...morning,pending_questions:['recovery']},onSave:save})
  await click(button('Well'))
  expect(host.textContent).toContain('Your response could not be confirmed.')
  expect(button('Well')).toBeDefined()
  await click(button('Well'))
  expect(save).toHaveBeenCalledTimes(2)
})
it('renders the new index without dividing by ten and retains legacy AU display',async()=>{
  await act(async()=>root.render(<VantStatus metrics={metrics}/>))
  expect(host.textContent).toContain('20.37')
  expect(host.textContent).toContain('Partial')
  await act(async()=>root.render(<VantStatus metrics={{...metrics,demand:{value:203.7,max:210}}}/>))
  expect(host.textContent).toContain('20.37')
})

it('uses Spanish labels and preserves the native slider keyboard semantics',async()=>{
  await setLang('es')
  await mount({onSave:vi.fn()})
  expect(host.textContent).toContain('¿Cuánto dormiste anoche?')
  expect(button('Continuar').disabled).toBe(true)
  const range=host.querySelector('input[type=range]')
  expect(range.min).toBe('0')
  expect(range.max).toBe('720')
  expect(range.step).toBe('15')
  await click(button('Seleccionar 8 horas'))
  expect(button('Continuar').disabled).toBe(false)
  expect(range.getAttribute('aria-valuetext')).toContain('8 h')
})
