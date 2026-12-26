// @vitest-environment happy-dom
import React,{act,Component} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {createLazyScreen,scheduleScreenWarmup} from './lazy-screen.jsx'
let host,root
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.useRealTimers()})
const view=()=> <h1>Actual view</h1>
class TestBoundary extends Component {
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){return this.state.failed?<span>Route error</span>:this.props.children}
}
describe('premium deferred screen presentation',()=>{
 it('shows a visible, accessible, noninteractive placeholder until the real view resolves',async()=>{
  let finish;const Screen=createLazyScreen(()=>new Promise(res=>{finish=res}),'Plan')
  await act(async()=>root.render(<Screen/>))
  expect(host.querySelector('.route-loading[aria-busy="true"]')).toBeTruthy()
  expect(host.querySelector('[role=status]').textContent).toContain('Loading')
  expect(host.querySelector('button,input,a')).toBeNull()
  await act(async()=>{finish({default:view});await Promise.resolve()})
  expect(host.querySelector('.route-loading')).toBeNull()
  expect(host.textContent).toContain('Actual view')
 })
 it('joins a route load already warming up and renders immediately after it finishes',async()=>{
  let finish;const loader=vi.fn(()=>new Promise(res=>{finish=res}))
  const Screen=createLazyScreen(loader,'Stats')
  const p=Screen.preload();await Promise.resolve()
  await act(async()=>root.render(<Screen/>))
  expect(loader).toHaveBeenCalledTimes(1)
  await act(async()=>{finish({default:view});await p})
  expect(host.textContent).toContain('Actual view')
  await act(async()=>root.render(<Screen/>))
  expect(host.querySelector('.route-loading')).toBeNull()
 })
 it('keeps a cold view mounted once when the parent renders after loading',async()=>{
  let finish
  const mounted=vi.fn(),unmounted=vi.fn()
  function StatefulView(){
   const [count,setCount]=React.useState(0)
   React.useEffect(()=>{mounted();return unmounted},[])
   return <button onClick={()=>setCount(count+1)}>{count}</button>
  }
  const loader=vi.fn(()=>new Promise(res=>{finish=res}))
  const Screen=createLazyScreen(loader,'Plan')
  await act(async()=>root.render(<Screen revision={0}/>))
  expect(host.querySelector('.route-loading')).toBeTruthy()
  await act(async()=>{finish({default:StatefulView});await Promise.resolve()})
  const button=host.querySelector('button')
  await act(async()=>button.click())
  await act(async()=>root.render(<Screen revision={1}/>))
  expect(mounted).toHaveBeenCalledTimes(1)
  expect(unmounted).not.toHaveBeenCalled()
  expect(host.querySelector('button')).toBe(button)
  expect(button.textContent).toBe('1')
  expect(loader).toHaveBeenCalledTimes(1)
 })
 it('warms only one view at a time, then cancels when leaving the eligible page',async()=>{
  vi.useFakeTimers()
  let finish;const first={preload:vi.fn(()=>new Promise(res=>{finish=res}))},second={preload:vi.fn(async()=>{})}
  const cancel=scheduleScreenWarmup([first,second],{initialDelay:5,betweenDelay:5,idle:false})
  await vi.advanceTimersByTimeAsync(5)
  expect(first.preload).toHaveBeenCalledTimes(1)
  expect(second.preload).not.toHaveBeenCalled()
  cancel();finish();await vi.advanceTimersByTimeAsync(100)
  expect(second.preload).not.toHaveBeenCalled()
 })
 it('retries an actual route after it shared an unsuccessful speculative import',async()=>{
  let reject
  const loader=vi.fn().mockImplementationOnce(()=>new Promise((_,rej)=>{reject=rej})).mockResolvedValueOnce({default:view})
  const Screen=createLazyScreen(loader,'Stats')
  const pending=Screen.preload().catch(()=>{})
  await act(async()=>root.render(<TestBoundary><Screen/></TestBoundary>))
  expect(host.querySelector('.route-loading')).toBeTruthy()
  const err=vi.spyOn(console,'error').mockImplementation(()=>{})
  try{
    await act(async()=>{reject(new Error('test connection failed'));await pending})
    expect(host.textContent).toContain('Route error')
    await act(async()=>root.render(<div/>))
    await act(async()=>root.render(<TestBoundary><Screen/></TestBoundary>))
    expect(loader).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('Actual view')
  }finally{err.mockRestore()}
 })
 it('persists a page marker after a loading scaffold resolves, preventing a restarted page fade',async()=>{
  let finish;const Screen=createLazyScreen(()=>new Promise(res=>{finish=res}),'Plan')
  await act(async()=>root.render(<div className="page"><Screen/></div>))
  expect(host.querySelector('.page').hasAttribute('data-route-placeholder')).toBe(true)
  await act(async()=>{finish({default:view});await Promise.resolve()})
  expect(host.querySelector('.route-loading')).toBeNull()
  expect(host.querySelector('.page').hasAttribute('data-route-placeholder')).toBe(true)
 })
 it('stops speculative imports if data saver is enabled after the first view',async()=>{
  vi.useFakeTimers()
  const old=Object.getOwnPropertyDescriptor(navigator,'connection')
  const connection={saveData:false,effectiveType:'4g'}
  Object.defineProperty(navigator,'connection',{configurable:true,value:connection})
  let finish;const first={preload:vi.fn(()=>new Promise(res=>{finish=res}))},second={preload:vi.fn(async()=>{})}
  try{
    const cancel=scheduleScreenWarmup([first,second],{initialDelay:5,betweenDelay:5,idle:false})
    await vi.advanceTimersByTimeAsync(5)
    expect(first.preload).toHaveBeenCalledTimes(1)
    connection.saveData=true;finish();await vi.advanceTimersByTimeAsync(20)
    expect(second.preload).not.toHaveBeenCalled()
    cancel()
  }finally{if(old)Object.defineProperty(navigator,'connection',old);else delete navigator.connection}
 })
 it('does not block navigation on a failed speculative load; it may be retried',async()=>{
  const loader=vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({default:view})
  const Screen=createLazyScreen(loader)
  await expect(Screen.preload()).rejects.toThrow('network')
  await Screen.preload()
  expect(loader).toHaveBeenCalledTimes(2)
 })
})
