// @vitest-environment happy-dom
// /api/config is what tells a client whether the server offers the Coach (and guest mode).
// loadConfig() caches it for a boot; refreshConfig() always asks — the Coach setup screen on a
// paired phone relies on that, because the admin may have switched the Coach on since boot.
// The bug this pins: the phone never fetched it at all, and said "your server has no Coach
// enabled" to a server whose admin was looking at a green test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

import { api } from '../lib/api.js'
import { useStore } from './useStore.js'

beforeEach(() => { api.mockReset(); useStore.setState({ user: null, config: null }) })
afterEach(() => { useStore.setState({ user: null, config: null }) })

describe('server config', () => {
  it('loadConfig fetches once and then answers from the cache', async () => {
    useStore.setState({ user: {id:'coach-test'} })
    api.mockResolvedValue({ invite_only: true, allow_guest: false, coach: { enabled: true } })
    expect(await useStore.getState().loadConfig()).toEqual({ invite_only: true, allow_guest: false, coach: { enabled: true } })
    expect(await useStore.getState().loadConfig()).toMatchObject({ coach: { enabled: true } })
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith('/api/config')
  })

  it('refreshConfig always asks the server, so a Coach switched on after boot is seen', async () => {
    useStore.setState({ user: {id:'coach-test'} })
    api.mockResolvedValueOnce({ invite_only: true, allow_guest: false })
    await useStore.getState().loadConfig()
    expect(useStore.getState().config.coach).toBeUndefined()

    api.mockResolvedValueOnce({ invite_only: true, allow_guest: false, coach: { enabled: true, provider: 'anthropic' } })
    await useStore.getState().refreshConfig()
    expect(useStore.getState().config.coach.enabled).toBe(true)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('a sign-in re-asks only when the held copy was fetched without a session', async () => {
    // GET /api/config carries a `coach` key only for a session — the block, or null on an
    // instance with no Coach (api/server.js). So no key means the copy came back
    // unauthenticated, and coachAvailable() hangs every Coach entry point off that block.
    localStorage.clear()
    api.mockResolvedValueOnce({ invite_only: false, allow_guest: true })
    await useStore.getState().loadConfig()
    expect(useStore.getState().config.coach).toBeUndefined()

    api.mockResolvedValueOnce({ invite_only: false, allow_guest: true, coach: { enabled: true, provider: 'compatible' } })
    useStore.getState().setUser({ id: 'u1', name: 'A' })
    await vi.waitFor(() => expect(useStore.getState().config.coach.enabled).toBe(true))
    expect(api).toHaveBeenCalledTimes(2)

    // A copy that carries the key was made for a session and is already the right answer.
    useStore.getState().setUser({ id: 'u1', name: 'A' })
    expect(api).toHaveBeenCalledTimes(2)

    // Including on an instance with no Coach at all, where the key is null — this is the case
    // that used to re-ask on every sign-in, and on every boot of a signed-in browser.
    useStore.setState({ config: { invite_only: false, allow_guest: true, coach: null } })
    useStore.getState().setUser({ id: 'u1', name: 'A' })
    expect(api).toHaveBeenCalledTimes(2)
    useStore.setState({ user: null })
    localStorage.clear()
  })

  it('two callers asking at once make one request', async () => {
    // Signing in re-asks and the pairing flow awaits a refresh of its own right after it, so
    // both used to go out. It is one answer.
    api.mockResolvedValue({ invite_only: false, allow_guest: true, coach: null })
    const [a, b] = await Promise.all([useStore.getState().refreshConfig(), useStore.getState().refreshConfig()])
    expect(api).toHaveBeenCalledTimes(1)
    expect(a).toEqual(b)

    // Not a cache, though: the next caller gets a fresh answer, which is the whole point of
    // refreshConfig — an admin can switch the Coach on while a phone sits on the setup screen.
    await useStore.getState().refreshConfig()
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('an unreachable server leaves the cached config alone', async () => {
    useStore.setState({ user: {id:'coach-test'} })
    useStore.setState({ config: { coach: { enabled: true } } })
    api.mockRejectedValueOnce(new Error('offline'))
    expect(await useStore.getState().refreshConfig()).toBeNull()
    expect(useStore.getState().config.coach.enabled).toBe(true)
  })
})

describe('PWA sign-out keeps the public login methods without keeping account config', () => {
  beforeEach(()=>localStorage.clear())
  afterEach(()=>{localStorage.clear();useStore.setState({user:null,config:null})})
  it('immediately retains password and registration policy, then refreshes as anonymous', async()=>{
    useStore.setState({user:{id:'athlete-a',name:'A'},config:{
      signed_in:true,password_login:true,allow_guest:false,registration_open:false,managed_access:true,
      account_benefits:{advanced:true},adaptive_status_v2:true,coach:{enabled:true},api_tokens:true,healthsync:true,
    }})
    api.mockResolvedValueOnce({signed_in:false,password_login:true,allow_guest:false,registration_open:false,managed_access:true})
    useStore.getState().setUser(null)
    expect(useStore.getState().config).toMatchObject({password_login:true,allow_guest:false,registration_open:false})
    for(const key of ['coach','adaptive_status_v2','account_benefits','api_tokens','healthsync'])expect(useStore.getState().config[key]).toBeUndefined()
    await vi.waitFor(()=>expect(useStore.getState().config?.signed_in).toBe(false))
    expect(api).toHaveBeenCalledTimes(1)
  })
  it('does not expose scoped data if logout races with an old authenticated config response',async()=>{
    useStore.setState({user:{id:'athlete-b',name:'B'},config:{signed_in:true,password_login:true,coach:{enabled:true}}})
    let resolve
    api.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
    const pending=useStore.getState().refreshConfig()
    api.mockResolvedValueOnce({signed_in:true,password_login:true,coach:{enabled:true},adaptive_status_v2:true,account_benefits:{advanced:true}})
    useStore.getState().setUser(null)
    expect(useStore.getState().config?.password_login).toBe(true)
    resolve({signed_in:true,password_login:true,coach:{enabled:true}})
    await pending
    await vi.waitFor(()=>expect(api).toHaveBeenCalledTimes(2))
    await vi.waitFor(()=>expect(useStore.getState().config?.password_login).toBe(true))
    expect(useStore.getState().config.coach).toBeUndefined()
    expect(useStore.getState().config.adaptive_status_v2).toBeUndefined()
    expect(useStore.getState().config.account_benefits).toBeUndefined()
  })
  it('every subsequent signed-out refresh discards account data even when another tab has signed in', async()=>{
    const publicConfig = {password_login:true,registration_open:true,allow_guest:false,
      media:{imageMB:10,builtin:true},oidc:{label:'SSO',only:true},default_lang:'es'}
    const privateConfig = {...publicConfig,signed_in:true,account_benefits:{advanced:true},adaptive_status_v2:true,
      coach:{enabled:true},trainers:{roles:['owner']},healthsync:true,healthsync_history:true,
      api_tokens:true,api_tokens_create:true,integrations:{providers:['webhook']},legacy_webhooks:true,
      asyncContextualSmartSync:true,shared:{enabled:true}}
    useStore.setState({user:{id:'athlete-a',name:'A'},config:privateConfig})
    api.mockResolvedValueOnce(privateConfig)
    useStore.getState().setUser(null)
    await vi.waitFor(()=>expect(api).toHaveBeenCalledTimes(1))
    api.mockResolvedValue(privateConfig)
    const result = await useStore.getState().refreshConfig()
    expect(result).toEqual(publicConfig)
    expect(useStore.getState().config).toEqual(publicConfig)
    expect(useStore.getState().user).toBeNull()
    expect(localStorage.getItem('gym_logout_owed')).toBeNull()
    expect(api.mock.calls.length).toBeGreaterThanOrEqual(2)
  })
  it('a fresh web tab without a local account never holds authenticated account config before /api/me', async()=>{
    useStore.setState({user:null,config:null})
    api.mockResolvedValueOnce({signed_in:true,password_login:true,coach:{enabled:true},api_tokens:true})
    expect(await useStore.getState().loadConfig()).toEqual({password_login:true})
    expect(useStore.getState().config).toEqual({password_login:true})
  })
  it('fresh public server policy can turn off password login; offline sign-out preserves only public capabilities',async()=>{
    useStore.setState({user:{id:'athlete-c',name:'C'},config:{password_login:true,allow_guest:false,coach:{enabled:true}}})
    api.mockRejectedValueOnce(new Error('offline'))
    useStore.getState().setUser(null)
    await vi.waitFor(()=>expect(api).toHaveBeenCalledTimes(1))
    expect(useStore.getState().config.password_login).toBe(true)
    expect(useStore.getState().config.coach).toBeUndefined()
    api.mockResolvedValueOnce({signed_in:false,allow_guest:false})
    await useStore.getState().refreshConfig()
    expect(useStore.getState().config.password_login).toBeUndefined()
  })
})
