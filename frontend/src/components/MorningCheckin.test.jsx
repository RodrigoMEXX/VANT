// @vitest-environment happy-dom
import {act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import MorningCheckin from './MorningCheckin.jsx'
import VantStatus from './VantStatus.jsx'
import {setLang} from '../lib/i18n.js'
import {readFileSync} from 'node:fs'
import {Window} from 'happy-dom'

let host,root
const morning={local_date:'2026-12-17',input_revision:0,sleep_minutes:null,sleep:{value:null,source:null},
  readiness:{score:null,mode:'unavailable',revision:1},pending_questions:['sleep','recovery']}
const metrics={readiness:{status:'missing'},sleep:{status:'missing'},demand:{status:'partial',value:20.37,max:21,unit:'index_0_21'}}
const mount=props=>act(async()=>root.render(<MorningCheckin morning={morning} metrics={metrics} onClose={()=>{}} {...props}/>))
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text)
const click=b=>act(async()=>b.click())
beforeEach(async()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true; vi.spyOn(window,'matchMedia').mockReturnValue({matches:false}); await setLang('en')
  host=document.createElement('div');document.body.append(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks()})
it('starts at six hours without writing; explicit zero and skipping preserve partial inputs',async()=>{
  const save=vi.fn(async()=>true)
  await mount({onSave:save})
  expect(button('Continue').disabled).toBe(false)
  expect(host.querySelector('input[type=range]').value).toBe('360')
  expect(host.querySelector('.morning-duration').textContent).toContain('6 h 00 min')
  expect(host.querySelector('.morning-stepper')).toBeNull()
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuemax')).toBe('3')
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('1')
  expect(save).not.toHaveBeenCalled()
  // The six-hour suggestion is not saved until explicit confirmation; zero is a real selection.
  const slider=host.querySelector('input[type=range]')
  await act(async()=>{slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}))})
  await click(button('Continue'))
  expect(save).toHaveBeenCalledWith({sleep_minutes:0})
  expect(host.textContent).toContain('How recovered do you feel?')
  expect(host.querySelector('.morning-symbol[data-icon=bolt]')).not.toBeNull()
  expect(host.querySelectorAll('.morning-choices button')).toHaveLength(5)
  expect(host.querySelectorAll('.morning-bars')).toHaveLength(5)
  expect(host.querySelectorAll('.morning-bars i[data-filled=true]')).toHaveLength(15)
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('2')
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
  expect(host.textContent).not.toContain('Partial')
  const demand=host.querySelectorAll('.vs-metric')[2]
  expect(demand.getAttribute('aria-label')).toContain('Partial')
  expect(demand.title).toBe('Partial')
  expect(demand.querySelector('.vs-note').hidden).toBe(true)
  // Missing data in the other rings remains visible.
  expect(host.textContent).toContain('No data')
  await act(async()=>root.render(<VantStatus metrics={{...metrics,demand:{value:203.7,max:210}}}/>))
  expect(host.textContent).toContain('20.37')
  expect(host.querySelectorAll('.vs-metric')[2].hasAttribute('title')).toBe(false)
})

it('uses Spanish labels and preserves the native slider keyboard semantics',async()=>{
  await setLang('es')
  await mount({onSave:vi.fn()})
  expect(host.textContent).toContain('¿Cuánto dormiste anoche?')
  expect(button('Continuar').disabled).toBe(false)
  const range=host.querySelector('input[type=range]')
  expect(range.min).toBe('0')
  expect(range.max).toBe('720')
  expect(range.step).toBe('15')
  expect(range.value).toBe('360')
  expect(range.getAttribute('aria-valuetext')).toContain('6 h')
})

it('confirms the six-hour suggestion only on Continue; skipping never writes it', async()=>{
  const save=vi.fn(async()=>true)
  await mount({onSave:save})
  expect(save).not.toHaveBeenCalled()
  await click(button('Continue'))
  expect(save).toHaveBeenCalledExactlyOnceWith({sleep_minutes:360})
})
it('preserves previously confirmed manual sleep when editing, including zero', async()=>{
  const save=vi.fn(async()=>true)
  await mount({morning:{...morning,sleep_minutes:0},manual:true,onSave:save})
  expect(host.querySelector('input[type=range]').value).toBe('0')
  expect(host.textContent).toContain('Continue to confirm that you did not sleep.')
  await click(button('Skip for today'))
  expect(save).not.toHaveBeenCalled()
})
it('shows the calculated readiness base prominently in a single ring below the heart',async()=>{
  await mount({morning:{...morning,sleep:{source:'wearable',value:90},readiness:{score:75,base:65,classification:'favorable',mode:'wearable',revision:3},pending_questions:['relative']},onSave:vi.fn()})
  const preview=host.querySelector('.morning-relative-preview')
  expect(preview).not.toBeNull()
  expect(host.querySelector('.morning-symbol[data-icon=heart] + .morning-relative-preview')).toBe(preview)
  expect(preview.querySelectorAll('.vs-metric')).toHaveLength(1)
  expect(preview.querySelector('.vs-value').textContent).toBe('65%')
  expect(preview.querySelector('.vs-arc').getAttribute('stroke')).toBe('#F5C451')
  expect(preview.querySelector('.vs-metric').getAttribute('aria-label')).toContain('65%')
  expect(host.querySelector('.morning-relative-preview + h2')).not.toBeNull()
  expect(host.querySelector('input[type=range]')).toBeNull()
  expect(host.querySelectorAll('.morning-choices button')).toHaveLength(3)
})
it('does not fabricate a percentage if the relative reading is missing',async()=>{
  await mount({morning:{...morning,readiness:{score:null,base:null,mode:'wearable',revision:3},pending_questions:['relative']},onSave:vi.fn()})
  expect(host.querySelector('.morning-relative-preview .vs-value')?.textContent).toBe('—')
  expect(host.textContent).not.toMatch(/NaN%|null%|0%/)
})

it('shows the verdict only on the final screen using the confirmed classification', async()=>{
  await mount({morning:{...morning,readiness:{score:82,mode:'adaptive',classification:'favorable',confidence:'medium'},pending_questions:['recovery']},onSave:vi.fn(async()=>true)})
  expect(host.querySelector('.morning-verdict')).toBeNull()
  await click(button('Well'))
  expect(host.querySelector('.morning-verdict').textContent).toContain('Favorable readiness')
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('2')
})
it('does not encourage increased intensity when data is insufficient or confidence is low',async()=>{
  await mount({morning:{...morning,readiness:{score:92,classification:'optimal',confidence:'low'},pending_questions:['recovery']},onSave:vi.fn(async()=>true)})
  await click(button('Well'))
  expect(host.querySelector('.morning-verdict').textContent).toContain('Limited data')
  expect(host.querySelector('.morning-verdict').textContent).not.toContain('push')
})
it('keeps progress stable when navigating backward without saving a new response',async()=>{
  const save=vi.fn(async()=>true)
  await mount({onSave:save})
  await click(button('Continue'))
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('2')
  await click(host.querySelector('button[aria-label=Back]'))
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('1')
  expect(host.querySelector('input[type=range]').value).toBe('360')
  expect(save).toHaveBeenCalledTimes(1)
})

it('keeps the submitted page visible until confirmation even when the pending list changes',async()=>{
  let resolve
  const save=vi.fn(()=>new Promise(done=>{resolve=done}))
  await mount({onSave:save})
  await click(button('Continue'))
  await mount({morning:{...morning,sleep_minutes:360,pending_questions:['recovery']},onSave:save})
  expect(host.querySelector('input[type=range]')).not.toBeNull()
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuemax')).toBe('3')
  expect(button('Continue').disabled).toBe(true)
  await act(async()=>resolve(true))
  expect(host.querySelector('input[type=range]')).toBeNull()
  expect(host.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('2')
  expect(save).toHaveBeenCalledExactlyOnceWith({sleep_minutes:360})
})
it('does not invent a readiness verdict when the available score is absent',async()=>{
  await mount({morning:{...morning,pending_questions:['recovery']},onSave:vi.fn()})
  await click(button('Skip for today'))
  expect(host.querySelector('.morning-verdict').textContent).toContain('Readiness being estimated')
})

it('shows the compact result and unboxed verdict without redundant source or medical footnotes', async()=>{
  await mount({morning:{...morning,sleep:{source:'manual',value:75},readiness:{score:65,mode:'adaptive',classification:'moderate',confidence:'medium'},pending_questions:['recovery']},onSave:vi.fn(async()=>true)})
  expect(button('Skip for today').classList.contains('morning-skip')).toBe(true)
  await click(button('Moderately'))
  const result=host.querySelector('.morning-result')
  expect(result).not.toBeNull()
  expect(result.querySelector('.morning-verdict h3').textContent).toBe('Moderate readiness')
  expect(result.textContent).not.toMatch(/Adaptive estimate|Manual sleep|Estimates are not medical measurements/)
  expect(result.querySelector('.vs-card')).not.toBeNull()
  expect(result.querySelector('.morning-symbol[data-icon=checkCircle]')).not.toBeNull()
  expect(button('Go to Home').matches('.btn.primary.morning-home')).toBe(true)
})

it('keeps recovery and result colors correct even when the app button styles load last', async()=>{
  // Use an isolated DOM with actual source CSS in the problematic production order.
  const cssWindow=new Window()
  const doc=cssWindow.document
  for(const path of ['./MorningCheckin.css','../index.css']){
    const el=doc.createElement('style');el.textContent=readFileSync(new URL(path,import.meta.url),'utf8');doc.head.append(el)
  }
  const html=doc.documentElement
  const style=el=>cssWindow.getComputedStyle(el)
  try {
    html.dataset.accent='brand'
    await mount({morning:{...morning,readiness:{score:78,mode:'adaptive',classification:'favorable',confidence:'medium'},pending_questions:['recovery']},onSave:vi.fn(async()=>true)})
    doc.body.innerHTML=host.innerHTML
    for (const [theme,color] of [['dark','#ffffff'],['light','#000000']]){
      html.dataset.theme=theme
      const labels=[...doc.querySelectorAll('.morning-choice-label')]
      expect(labels).toHaveLength(5)
      for(const label of labels)expect(style(label).color).toBe(color)
    }
    html.dataset.theme='dark'
    await click(button('Well'))
    doc.body.innerHTML=host.innerHTML
    const verdict=doc.querySelector('.morning-verdict')
    const home=doc.querySelector('.morning-home')
    expect(style(verdict).backgroundColor).toBe('transparent')
    expect(style(verdict.querySelector('h3')).fontWeight).toBe('700')
    expect(style(home).backgroundColor).toBe('#1fd1c2')
    expect(style(home).minHeight).toBe('64px')
    expect(style(home).marginTop).toBe('0px')
    const group=doc.querySelector('.morning-result-group')
    expect(group).not.toBeNull()
    expect(group.querySelector('h2').textContent).toBe('All set')
    expect(group.nextElementSibling).toBe(verdict)
    expect(group.contains(verdict)).toBe(false)
    expect(group.contains(home)).toBe(false)
    expect(style(group).justifyContent).toBe('center')
    expect(style(verdict).textAlign).toBe('left')
    expect(style(doc.querySelector('.morning-result .morning-symbol')).width).toBe('60px')
    expect(style(doc.querySelector('.morning-result')).maxWidth).toBe('420px')
    expect(style(doc.querySelector('.morning-symbol')).color).toBe('#ffffff')
  } finally {await cssWindow.happyDOM.close()}
})

it('suppresses native scrolling for steps that fit but keeps overflow accessible',async()=>{
  const height=vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockImplementation(function(){return this.classList?.contains('morning-scroll')?600:0})
  const scrollHeight=vi.spyOn(HTMLElement.prototype,'scrollHeight','get').mockImplementation(function(){return this.classList?.contains('morning-scroll')?600:0})
  await mount({onSave:vi.fn()})
  const scroll=host.querySelector('.morning-scroll')
  expect(scroll.dataset.fits).toBe('true')
  scrollHeight.mockImplementation(function(){return this.classList?.contains('morning-scroll')?780:0})
  await click(button('Skip for today'))
  expect(scroll.dataset.fits).toBe('false')
  height.mockRestore();scrollHeight.mockRestore()
})

it('uses the same 60px icon size as the result in the upper wearable content',async()=>{
  const cssWindow=new Window()
  const doc=cssWindow.document
  try{
    for(const path of ['./MorningCheckin.css','../index.css']){const el=doc.createElement('style');el.textContent=readFileSync(new URL(path,import.meta.url),'utf8');doc.head.append(el)}
    await mount({morning:{...morning,sleep:{source:'wearable',value:90},readiness:{base:94,score:84,mode:'wearable',revision:3},pending_questions:['relative']},onSave:vi.fn()})
    doc.body.innerHTML=host.innerHTML
    const step=doc.querySelector('.morning-step')
    expect(step.classList.contains('morning-relative-step')).toBe(true)
    expect(cssWindow.getComputedStyle(step).justifyContent).toBe('flex-start')
    expect(cssWindow.getComputedStyle(doc.querySelector('.morning-relative-heart')).width).toBe('60px')
  } finally {await cssWindow.happyDOM.close()}
})

it('centers the single readiness ring regardless of the shared card stylesheet load order',async()=>{
  await mount({morning:{...morning,sleep:{source:'wearable',value:90},readiness:{base:94,score:84,mode:'wearable',revision:3},pending_questions:['relative']},onSave:vi.fn()})
  const cssWindow=new Window()
  const doc=cssWindow.document
  try {
    doc.body.innerHTML=host.innerHTML
    for(const files of [['./MorningCheckin.css','./VantStatus.css'],['./VantStatus.css','./MorningCheckin.css']]){
      doc.head.replaceChildren()
      for(const path of files){const el=doc.createElement('style');el.textContent=readFileSync(new URL(path,import.meta.url),'utf8');doc.head.append(el)}
      const grid=doc.querySelector('.morning-relative-preview .vs-grid')
      expect(cssWindow.getComputedStyle(grid).gridTemplateColumns.replace(/\s/g,'')).toBe('minmax(0,1fr)')
      expect(cssWindow.getComputedStyle(grid.querySelector('.vs-metric')).alignItems).toBe('center')
      // The normal VANT Status card must retain three columns.
      const normal=grid.closest('.vs-card').cloneNode(true)
      doc.body.append(normal)
      expect(cssWindow.getComputedStyle(normal.querySelector('.vs-grid')).gridTemplateColumns.replace(/\s/g,'')).toBe('repeat(3,minmax(0,1fr))')
      normal.remove()
    }
  } finally {await cssWindow.happyDOM.close()}
})

it('gives only the Home status card a 1:1.4:1 ring grid while preserving the assessment grid',async()=>{
  await act(async()=>root.render(<><VantStatus className="home-status-slot" metrics={metrics}/><VantStatus metrics={metrics}/></>))
  const cssWindow=new Window()
  try {
    const doc=cssWindow.document
    doc.body.innerHTML=host.innerHTML
    const css=doc.createElement('style')
    const path='./VantStatus.css'
    css.textContent=readFileSync(new URL(path,import.meta.url),'utf8')
    doc.head.append(css)
    const home=doc.querySelector('.home-status-slot .vs-grid')
    const assessment=[...doc.querySelectorAll('.vs-grid')][1]
    expect(cssWindow.getComputedStyle(home).gridTemplateColumns.replace(/\s/g,'')).toBe('minmax(0,1fr)minmax(0,1.4fr)minmax(0,1fr)')
    expect(cssWindow.getComputedStyle(assessment).gridTemplateColumns.replace(/\s/g,'')).toBe('repeat(3,minmax(0,1fr))')
  } finally {await cssWindow.happyDOM.close()}
})
