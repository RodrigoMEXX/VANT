// @vitest-environment happy-dom
// The trainer dashboard: the list with its flags and weekly counts, the detail with only what was
// shared, assigning to several at once, the gym lead's view, and nobody else getting in.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { coachTeam } from '../../../api/trainers/coach-status.js'
let TrainerPage
let DirectoryNavigationScope

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({ realRouter: false, owner: 'u_marco', answers: {}, calls: [], posts: [], sheets: [], toasts: [], navs: [], params: {}, search: '', config: null }))
vi.mock('../lib/api.js', () => ({
  api: (path, opts) => {
    const key = path.split('?')[0]
    mocks.calls.push(path)
    if (opts?.method === 'POST') { mocks.posts.push([key, JSON.parse(opts.body)]); return Promise.resolve(mocks.answers['POST ' + key] || { ok: true }) }
    return key in mocks.answers ? Promise.resolve(typeof mocks.answers[key] === 'function' ? mocks.answers[key](path) : mocks.answers[key]) : Promise.reject(Object.assign(new Error('nope'), { data: { code: 'not-found' } }))
  }
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ user: mocks.owner ? { id: mocks.owner, name: 'Marco' } : null, config: mocks.config, S: { lang: 'en', routines: [{ id: 'm1', name: 'Strong 5x5', ex: [{ id: '0025' }] }] } })
  const useStore = selector => selector ? selector(snap()) : snap()
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: m => mocks.toasts.push(m), openSheet: render => mocks.sheets.push(render) })
  const useUI = selector => selector ? selector(snap()) : snap()
  useUI.getState = snap
  useUI.setState = patch => { if (patch.sheets) mocks.sheets.splice(0) }
  return { useUI }
})
vi.mock('react-router-dom', async importOriginal => {
  const router = await importOriginal()
  return {
    ...router,
    useLocation: () => mocks.realRouter ? router.useLocation() : { search: mocks.search, pathname: '/trainer' },
    useNavigate: () => mocks.realRouter ? router.useNavigate() : to => mocks.navs.push(to),
    useParams: () => mocks.realRouter ? router.useParams() : mocks.params,
    Navigate: props => {
      if (mocks.realRouter) return <router.Navigate {...props} />
      mocks.navs.push('redirect:' + props.to)
      return null
    },
  }
})
vi.mock('../sheets.jsx', () => ({ confirmSheet: vi.fn() }))

const mounted = []
function render(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(mocks.realRouter ? el : <MemoryRouter>{el}</MemoryRouter>))
  return host
}
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const byText = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
function KeyedDirectoryRoutes() {
  const location = useLocation()
  const navigate = useNavigate()
  return <>
    <button onClick={() => navigate(-1)}>Browser Back</button>
    <button onClick={() => navigate('/trainer/athletes/u_lea?tab=plan')}>Open profile link</button>
    <Routes key={location.pathname}>
      <Route path="/trainer/athletes" element={<TrainerPage />} />
      <Route path="/trainer/athletes/:id" element={<TrainerPage />} />
    </Routes>
  </>
}
function renderDirectory(path) {
  mocks.realRouter = true
  return render(<MemoryRouter initialEntries={[path]}>
    <DirectoryNavigationScope><KeyedDirectoryRoutes /></DirectoryNavigationScope>
  </MemoryRouter>)
}
const today = new Date().toISOString().slice(0, 10)
const lv = (o = {}) => ({ metrics: 'view', workouts: 'view', plans: 'apply', bodyweight: 'off', measurements: 'off', photos: 'off', notes: 'off', nutrition: 'off', ...o })

beforeEach(async () => {
  vi.resetModules()
  TrainerPage = (await import('./Trainer.jsx')).default
  DirectoryNavigationScope = (await import('../trainer/dashboard/directory-navigation.jsx')).DirectoryNavigationScope
  mocks.realRouter = false
  mocks.owner = 'u_marco'
  document.body.innerHTML = ''
  for (const k of ['calls', 'posts', 'sheets', 'toasts', 'navs']) mocks[k].length = 0
  mocks.params = {}; mocks.search = ''
  mocks.config = { trainers: { on: true, roles: { trainer: true, lead: false } } }
  mocks.answers = {
    '/api/trainer/members': { today, leads: [], requests: 0, members: [
      { grantId: 'g1', member: { id: 'u_lea', name: 'Lea Sommer' }, gym: null, levels: lv(), paused: null, since: 1, exNames: [],
        summary: { shares: ['metrics'], lastWorkout: today, streak: 11, week: { done: 2, planned: 4 }, flags: [{ kind: 'pr', n: 2 }] } },
      { grantId: 'g2', member: { id: 'u_tim', name: 'Tim Roth' }, gym: null, levels: lv({ plans: 'suggest' }), paused: null, since: 1, exNames: [],
        summary: { shares: ['metrics'], lastWorkout: '2026-10-01', streak: 0, week: { done: 0, planned: 2 }, flags: [{ kind: 'inactive', days: 30 }] } },
      { grantId: 'g3', member: { id: 'u_jo', name: 'Jo Keller' }, gym: null, levels: lv({ plans: 'off' }), paused: 'left-gym', since: 1, exNames: [], summary: { flags: [] } },
    ] },
    '/api/trainer': { gyms: [], canInviteFree: true, codes: [], requests: [{ id: 'gr9', member: { id: 'u_mia', name: 'Mia' }, scopes: { metrics: 'view' } }], members: [] },
    '/api/trainer/member': { member: { id: 'u_lea', name: 'Lea Sommer' }, today, levels: lv(), grants: [{ id: 'g1', kind: 'trainer', gym: null }],
      shared: ['metrics', 'workouts', 'plans'], unit: 'kg', customEx: [],
      metrics: { lastWorkout: today, streak: 11, week: { done: 2, planned: 4 }, perWeek: 2.5, flags: [], stats: { weeks: [{ week: today, sessions: 2 }] } },
      workouts: { list: [{ id: 'w1', d: today, name: 'Push A', entries: [], prs: [], volume: 900, sets: 6, mins: 45 }], next: null },
      plans: { routines: [{ id: 'tr_1', name: 'Strong 5x5', ex: [{ id: '0025' }], _by: { kind: 'trainer', name: 'Marco' }, origin: { kind: 'trainer' } }], week: { 1: ['tr_1'] }, dayPlan: {}, weekStart: 1 },
      comments: [{ id: 'c1', workoutId: 'w1', text: 'Lovely bench', at: 1, seen: true }], suggestions: [], changes: [] },
  }
})
afterEach(() => { for (const r of mounted.splice(0)) act(() => r.unmount()) })

describe('the trainer list', () => {
  it('lists people, who needs a nudge first, paused last, with flags and independent weekly counts', async () => {
    const host = render(<TrainerPage />)
    await settle()
    const names = [...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)
    expect(names).toEqual(['Tim Roth', 'Lea Sommer', 'Jo Keller'])
    expect(host.textContent).toContain('Quiet for 30 days')
    expect(host.textContent).toContain('2 new PRs')
    expect(host.querySelector('.tr-week-counts').textContent).toBe('0 recorded2 planned days')
    expect(host.textContent).toContain('Paused for now')
    // The connection request waits on top.
    expect(host.textContent).toContain('Mia')
    await click(byText(host, 'Confirm'))
    expect(mocks.posts).toContainEqual(['/api/trainer/requests/answer', { id: 'gr9', accept: true }])
  })
  it('silently updates the directory after a schedule decision without reopening requests', async () => {
    const request = { id: 'qa', routineName: 'QA Strength', member: { id: 'u_lea', name: 'Lea Sommer' },
      sourceDate: '2026-12-01', targetDate: '2026-12-02', status: 'pending', sameWeek: true, canApply: true }
    mocks.answers['/api/trainer/schedule-requests'] = { requests: [request] }
    const host = render(<TrainerPage />)
    await settle()
    const row = host.querySelector('[data-member-id="u_lea"]')
    const details = host.querySelector('.tr-schedule-requests')
    const input = host.querySelector('[aria-label="Search members"]')
    const roster = mocks.answers['/api/trainer/members']
    const pending = Promise.withResolvers()
    mocks.answers['/api/trainer/members'] = () => pending.promise
    await act(async () => byText(host, 'Reject').click())
    expect(host.querySelector('[data-member-id="u_lea"]')).toBe(row)
    expect(host.querySelector('.tr-schedule-requests')).toBe(details)
    expect(host.querySelector('[aria-label="Search members"]')).toBe(input)
    expect(details.open).toBe(true)
    expect(details.textContent).toContain('No pending requests.')
    expect(host.textContent).not.toContain('Loading…')
    expect(mocks.calls.filter(path => path === '/api/trainer')).toHaveLength(1)
    await act(async () => pending.resolve({ ...roster, members: [...roster.members].reverse() }))
    expect(host.querySelector('.tr-schedule-requests')).toBe(details)
    expect(details.textContent).toContain('No pending requests.')
    expect(details.open).toBe(true)
    expect(mocks.calls.filter(path => path === '/api/trainer/schedule-requests')).toHaveLength(1)
  })

  it('searches and filters', async () => {
    const host = render(<TrainerPage />)
    await settle()
    await click(byText(host, 'PRs'))
    expect([...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)).toEqual(['Lea Sommer'])
    const input = host.querySelector('[aria-label="Search members"]')
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(() => { set.call(input, 'Tim'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(input.value).toBe('Tim')
    expect(host.querySelectorAll('.tr-row-t')).toHaveLength(0)
    await click(byText(host, 'Clear filters'))
    await act(() => { set.call(input, 'Tim'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    expect([...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)).toEqual(['Tim Roth'])
  })
  it('renders a desktop table with available follow-up and a bounded next session', async () => {
    const media = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} })
    const roster = mocks.answers['/api/trainer/members']
    mocks.answers['/api/trainer/members'] = path => {
      const { searchParams } = new URL(path, 'https://test.invalid')
      const from = searchParams.get('agendaFrom')
      const to = searchParams.get('agendaTo')
      expect((Date.parse(to) - Date.parse(from)) / 86400000).toBe(6)
      return { ...roster, agenda: [
        { id: 'later', memberId: 'u_lea', date: to, name: 'Later swim', status: 'scheduled' },
        { id: 'first', memberId: 'u_lea', date: from, name: 'Next swim', status: 'rescheduled' },
        { id: 'paused', memberId: 'u_jo', date: from, name: 'Do not display', status: 'scheduled' },
        { id: 'proposal', memberId: 'u_tim', date: from, name: 'Unaccepted proposal', status: 'pending', pending: true },
      ] }
    }
    try {
      const host = render(<TrainerPage />)
      await settle()
      const table = host.querySelector('table')
      expect([...table.querySelectorAll('thead th[scope=col]')].map(th => th.textContent)).toEqual(
        ['Athlete', 'Athlete readiness', 'Follow-up', 'Adherence · 7 days', 'Next session', 'Actions'])
      expect(table.querySelectorAll('tbody th[scope=row]')).toHaveLength(3)
      expect(host.querySelector('.tr-directory-mobile')).toBeNull()
      const [, lea, paused] = table.querySelectorAll('tbody tr')
      const leaColumns = lea.querySelectorAll('td')
      expect(leaColumns[0].textContent).toBe('Unavailable')
      expect(leaColumns[2].textContent).toBe('Unavailable')
      expect(leaColumns[3].textContent).toContain('Next swim')
      expect(leaColumns[3].textContent).not.toContain('Later swim')
      expect(paused.querySelectorAll('td')[3].textContent).toBe('Unavailable')
      expect(table.textContent).not.toContain('Unaccepted proposal')
      expect(mocks.calls.filter(path => path.startsWith('/api/trainer/members?'))).toHaveLength(1)
    } finally {
      media.mockRestore()
    }
  })
  it.each(['profile Back', 'browser Back'])('restores the directory filters and focused opener after %s remounts it', async method => {
    const host = renderDirectory('/trainer/athletes?sort=name')
    await settle()
    await click(byText(host, 'PRs'))
    const input = host.querySelector('[aria-label="Search members"]')
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(() => { set.call(input, 'Lea'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    const opener = host.querySelector('.tr-row-b')
    opener.focus()
    expect(document.activeElement).toBe(opener)
    await act(async () => opener.click())
    expect(host.querySelector('.tr-dh h2').textContent).toBe('Lea Sommer')
    expect(opener.isConnected).toBe(false)
    await click(method === 'browser Back' ? byText(host, 'Browser Back') : host.querySelector('button[aria-label="Back"]'))
    await settle()
    const restored = host.querySelector('[data-member-id="u_lea"]')
    expect(restored).toBeTruthy()
    expect(document.activeElement === restored).toBe(true)
    expect(host.querySelector('[aria-label="Search members"]').value).toBe('Lea')
    expect(byText(host, 'PRs').getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('button[aria-label="Sort: Name"]')).toBeTruthy()
  })

  it.each(['profile Back', 'browser Back'])('drops private directory state on account switch at the same entry before %s', async method => {
    const view = <MemoryRouter initialEntries={['/trainer/athletes']}>
      <DirectoryNavigationScope><KeyedDirectoryRoutes /></DirectoryNavigationScope>
    </MemoryRouter>
    mocks.realRouter = true
    const host = render(view)
    await settle()
    const input = host.querySelector('[aria-label="Search members"]')
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(() => { set.call(input, 'Lea'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await click(byText(host, 'PRs'))
    await click(host.querySelector('.tr-row-b'))
    mocks.owner = 'other-coach'
    await act(async () => mounted.at(-1).render(React.cloneElement(view)))
    await click(method === 'browser Back' ? byText(host, 'Browser Back') : host.querySelector('button[aria-label="Back"]'))
    expect(host.querySelector('[aria-label="Search members"]').value).toBe('')
    expect(byText(host, 'All').getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement.closest('.tr-athlete-row')).toBeNull()
  })

  it.each([true, false])('restores only the exact directory link when it remains present (%s)', async keepOpener => {
    const roster = mocks.answers['/api/trainer/members']
    const active = roster.members[0]
    const paused = { ...active, grantId: 'second', gym: { id: 'gym2', name: 'Second Gym' }, paused: 'left-gym' }
    roster.members = [active, paused]
    const host = renderDirectory('/trainer/athletes?sort=name')
    await settle()
    const opener = [...host.querySelectorAll('.tr-row-b')].find(button => button.textContent.includes('Second Gym'))
    await click(opener)
    if (!keepOpener) roster.members = [active]
    await click(byText(host, 'Browser Back'))
    const focused = document.activeElement.closest('.tr-athlete-row')
    if (keepOpener) expect(focused?.textContent).toContain('Second Gym')
    else expect(focused).toBeNull()
  })

  it('refreshes an open directory in one batch, clears old rows during focus verification and fails closed', async () => {
    const host = render(<TrainerPage />)
    await settle()
    expect(host.textContent).toContain('Lea Sommer')
    let finish
    mocks.answers['/api/trainer/members'] = () => new Promise(resolve => { finish = resolve })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(host.textContent).not.toContain('Lea Sommer')
    expect(mocks.calls.filter(path => path.startsWith('/api/trainer/members?'))).toHaveLength(2)
    await act(async () => finish({ members: null }))
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(host.textContent).not.toContain('Lea Sommer')
  })

  it('leaves directory row focus alone after a separate profile link to the same athlete', async () => {
    const host = renderDirectory('/trainer/athletes')
    await settle()
    await act(async () => host.querySelector('[data-member-id="u_lea"]').click())
    await act(async () => byText(host, 'Open profile link').click())
    await act(async () => host.querySelector('button[aria-label="Back"]').click())
    expect(host.querySelector('[data-member-id="u_lea"]')).toBeTruthy()
    expect(document.activeElement.closest('.tr-athlete-row')).toBeNull()
  })

  it('leaves other athletes unfocused when the opener is absent from the returning roster', async () => {
    const host = renderDirectory('/trainer/athletes')
    await settle()
    await act(async () => host.querySelector('[data-member-id="u_lea"]').click())
    const roster = mocks.answers['/api/trainer/members']
    mocks.answers['/api/trainer/members'] = { ...roster, members: roster.members.filter(row => row.member.id !== 'u_lea') }
    await act(async () => host.querySelector('button[aria-label="Back"]').click())
    expect(host.querySelector('[data-member-id="u_lea"]')).toBeNull()
    expect(host.querySelector('[data-member-id="u_tim"]')).toBeTruthy()
    expect(document.activeElement.closest('.tr-athlete-row')).toBeNull()
  })

  it('distinguishes loading, failure with retry, and an empty roster', async () => {
    let reject
    mocks.answers['/api/trainer/members'] = () => new Promise((_, fail) => { reject = fail })
    const host = render(<TrainerPage />)
    expect(host.querySelector('[role=status]').textContent).toBe('Loading…')
    expect(host.textContent).not.toContain('Nobody connected yet')
    await act(async () => reject(new Error('offline')))
    expect(host.querySelector('[role=alert]').textContent).toBe('Could not load athletes.')
    expect(host.textContent).not.toContain('Nobody connected yet')

    mocks.answers['/api/trainer/members'] = { today, leads: [], members: [] }
    mocks.answers['/api/trainer/schedule-requests'] = { requests: [] }
    await click(byText(host, 'Retry'))
    await settle()
    expect(host.querySelector('[role=alert]')).toBeNull()
    expect(host.textContent).toContain('Nobody connected yet')
    expect([...host.querySelectorAll('button')].filter(button => button.textContent.trim() === 'Connect a member')).toHaveLength(1)
  })

  it('opens a member, and assigns to several at once', async () => {
    const host = render(<TrainerPage />)
    await settle()
    await click(host.querySelectorAll('.tr-row-b')[1])
    expect(mocks.navs).toContain('/trainer/athletes/u_lea')
    await click(byText(host.querySelectorAll('.tr-athlete-row')[1], 'Open program'))
    expect(mocks.navs).toContain('/trainer/programs/assigned/u_lea')
    expect(mocks.sheets).toHaveLength(0)
    await click(byText(host, 'Select'))
    for (const b of host.querySelectorAll('.tr-row .chk')) await click(b)
    expect(host.querySelector('.tr-bulk').textContent).toContain('3 selected')
    await click(byText(host, 'Assign a routine'))
    expect(mocks.sheets.length).toBe(1)
    // The sheet says per person how it will land, before anything is sent.
    const sheet = render(mocks.sheets[0](() => {}))
    expect(sheet.textContent).toContain('Added directly')
    expect(sheet.textContent).toContain('As a suggestion')
    expect(sheet.textContent).toContain('Skipped, plans not shared')
    await click(byText(sheet, 'Send to 2'))
    expect(mocks.posts.find(p => p[0] === '/api/trainer/assign')[1]).toMatchObject({ routineId: 'm1' })
    expect(mocks.posts.find(p => p[0] === '/api/trainer/assign')[1].memberIds.sort()).toEqual(['u_jo', 'u_lea', 'u_tim'])
  })
  it('nobody else: no roles, no dashboard', async () => {
    mocks.config = { trainers: { on: true, roles: { trainer: false, lead: false } } }
    render(<TrainerPage />)
    expect(mocks.navs).toContain('redirect:/home')
    expect(mocks.calls.length).toBe(0)
  })
})

describe('one member', () => {
  it('shows only the shared tabs, the comments, and who assigned what', async () => {
    mocks.params = { id: 'u_lea' }
    const host = render(<TrainerPage />)
    await settle()
    expect(mocks.calls.some(c => c.startsWith('/api/trainer/member?id=u_lea'))).toBe(true)
    const tabs = [...host.querySelectorAll('.tr-tabs button')].map(b => b.textContent)
    expect(tabs).toEqual(['Overview', 'Performance', 'Workouts', 'Plan', 'You'])
    expect(host.textContent).toContain('Not shared: Body weight, Body measurements, Progress photos, Profile picture, Notes, Nutrition.')
    await click(byText(host, 'Workouts'))
    expect(host.textContent).toContain('Lovely bench')
    await click(byText(host, 'Plan'))
    expect(host.textContent).toContain('from Marco')
    expect(host.textContent).toContain('Assign a routine')
  })
  it('clears the open workouts and sheets when membership access is revoked', async () => {
    mocks.params = { id: 'u_lea' }
    const host = render(<TrainerPage />)
    await settle()
    await click(byText(host, 'Workouts'))
    expect(host.textContent).toContain('Push A')
    mocks.sheets.push('existing coach sheet')
    mocks.answers['/api/trainer/member'] = () => Promise.reject(Object.assign(new Error('ended'), { status: 403 }))
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(host.textContent).not.toContain('Push A')
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(mocks.sheets).toHaveLength(0)
  })

  it.each(['plans', 'workouts'])('replaces the open profile when %s is revoked but metrics still returns 200', async category => {
    mocks.params = { id: 'u_lea' }
    const host = render(<TrainerPage />)
    await settle()
    const tab = category === 'plans' ? 'Plan' : 'Workouts'
    const secret = category === 'plans' ? 'Strong 5x5' : 'Push A'
    await click(byText(host, tab))
    expect(host.textContent).toContain(secret)
    let finish
    const prior = mocks.answers['/api/trainer/member']
    const projected = { ...prior, levels: lv({ [category]: 'off' }), shared: prior.shared.filter(key => key !== category) }
    delete projected[category]
    mocks.answers['/api/trainer/member'] = () => new Promise(resolve => { finish = resolve })
    mocks.sheets.push('existing coach sheet')
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(host.textContent).not.toContain(secret)
    expect(host.querySelector('button[aria-label="Back"]')).toBeTruthy()
    await act(async () => finish(projected))
    expect(host.textContent).toContain('Lea Sommer')
    expect(byText(host, tab)).toBeUndefined()
    expect(host.textContent).not.toContain(secret)
    expect(mocks.sheets).toHaveLength(0)
  })

  it('ignores a delayed old account profile and roster at the same route', async () => {
    mocks.params = { id: 'u_lea' }
    const old = mocks.answers['/api/trainer/member']
    let finishProfile, finishRoster
    mocks.answers['/api/trainer/member'] = () => new Promise(resolve => { finishProfile = resolve })
    mocks.answers['/api/trainer/members'] = () => new Promise(resolve => { finishRoster = resolve })
    const host = render(<TrainerPage />)
    await settle()
    mocks.owner = 'other-coach'
    mocks.answers['/api/trainer/member'] = { ...old, member: { id: 'u_lea', name: 'Current projection' } }
    mocks.answers['/api/trainer/members'] = { today, members: [], agenda: [] }
    await act(async () => mounted.at(-1).render(<MemoryRouter><TrainerPage /></MemoryRouter>))
    await act(async () => { finishProfile(old); finishRoster({ members: [{ member: old.member, levels: lv() }] }) })
    expect(host.textContent).toContain('Current projection')
    expect(host.textContent).not.toContain('Lea Sommer')
  })

  it('hides Performance when metrics or workouts are not shared', async () => {
    mocks.params = { id: 'u_lea' }
    const profile = mocks.answers['/api/trainer/member']
    mocks.answers['/api/trainer/member'] = { ...profile, levels: lv({ metrics: 'off' }), shared: ['workouts', 'plans'] }
    const host = render(<TrainerPage />)
    await settle()
    expect(byText(host, 'Performance')).toBeUndefined()
    expect(byText(host, 'Workouts')).toBeTruthy()
  })
  it('corrects a workout, logs one and a check-in, each as the member allows', async () => {
    mocks.params = { id: 'u_lea' }
    const m = mocks.answers['/api/trainer/member']
    mocks.answers['/api/trainer/member'] = { ...m, levels: lv({ workouts: 'apply', measurements: 'suggest' }), shared: ['metrics', 'workouts', 'plans', 'measurements'],
      measurements: { entries: [], custom: [] },
      workouts: { list: [{ ...m.workouts.list[0], entries: [{ id: '0025', sets: [{ w: 60, r: 5, done: true }, { w: 60, r: 3, done: true }] }], _edit: { kind: 'trainer', name: 'Marco' } }], next: null } }
    mocks.answers['POST /api/trainer/ops'] = { ok: true, applied: 1, suggested: 0 }
    const host = render(<TrainerPage />)
    await settle()
    await click(byText(host, 'Workouts'))
    expect(host.textContent).toContain('Corrected by Marco')
    await click(byText(host, 'Correct'))
    const sheet = render(mocks.sheets.at(-1)(() => {}))
    expect(sheet.textContent).toContain('Correct this workout')
    const save = byText(sheet, 'Save')
    expect(save.disabled).toBe(true)                            // nothing changed yet
    const reps = sheet.querySelector('[aria-label="Set 2: reps"]')
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(() => { set.call(reps, '5'); reps.dispatchEvent(new Event('input', { bubbles: true })) })
    await click(byText(sheet, 'Save'))
    expect(mocks.posts.at(-1)).toEqual(['/api/trainer/ops', { memberId: 'u_lea', ops: [{ op: 'workout.edit', id: 'w1', sets: [{ e: 0, s: 1, ex: '0025', r: 5 }] }] }])
    // Log a workout: the button is there at "Change directly".
    await click(byText(host, 'Log a workout'))
    const add = render(mocks.sheets.at(-1)(() => {}))
    expect(add.textContent).toContain('For a session you ran together.')
    expect([...add.querySelectorAll('.tr-pick-i')].length).toBe(1)   // her recent exercise as a quick pick
    // Measurements at "Suggest": the button says so.
    await click(byText(host, 'Body'))
    await click(byText(host, 'Suggest a check-in'))
    const ms = render(mocks.sheets.at(-1)(() => {}))
    const waist = ms.querySelector('[aria-label="Waist"]')
    await act(() => { set.call(waist, '80'); waist.dispatchEvent(new Event('input', { bubbles: true })) })
    await click(byText(ms, 'Send'))
    expect(mocks.posts.at(-1)[1].ops[0]).toMatchObject({ op: 'measurement.put', values: { waist: 80 } })
  })
  const historyPage = (athleteId, list, nextCursor = null) => ({
    history: { athleteId, nextCursor, from: '2026-11-01', to: '2026-11-30', coverage: { status: 'available' } },
    workouts: { list, next: null }, customEx: [], comments: [],
  })
  const historyWorkout = (name, key, start = null) => ({
    id: key, historyKey: key, name, d: '2026-11-26', start, entries: [],
  })
  const requestQuery = path => new URL(path, 'http://test').searchParams

  it('retains range and rows while loading, retries a failed page and renders the final double session only once', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.search = '?tab=workouts&historyFrom=2026-11-01&historyTo=2026-11-30'
    const profile = mocks.answers['/api/trainer/member']
    const morning = historyWorkout('Morning', 'am', Date.parse('2026-11-26T10:00:00Z'))
    const evening = historyWorkout('Evening', 'pm')
    let attempts = 0
    let reject
    mocks.answers['/api/trainer/member'] = path => {
      const q = requestQuery(path)
      if (q.get('history') === 'profile') return { ...profile, ...historyPage('u_lea', [morning], 'first') }
      expect(q.get('cursor')).toBe('first')
      expect(q.get('from')).toBe('2026-11-01')
      expect(q.get('to')).toBe('2026-11-30')
      if (!attempts++) return new Promise((_, fail) => { reject = fail })
      return historyPage('u_lea', [morning, evening])
    }
    const host = render(<TrainerPage />)
    await settle()
    expect(host.querySelector('input[name=from]').value).toBe('2026-11-01')
    await click(byText(host, 'Show older'))
    expect(host.textContent).toContain('Loading older workouts…')
    expect(host.textContent).toContain('Morning')
    await act(async () => reject(new Error('offline')))
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    await click(byText(host, 'Retry'))
    await settle()
    expect([...host.querySelectorAll('.tr-wo-n')].map(node => node.textContent)).toEqual(['Morning', 'Evening'])
    expect(host.textContent).toContain('Time not recorded')
    expect(host.textContent).toContain('End of workout history')
    expect(byText(host, 'Show older')).toBeUndefined()
  })

  it('clears a pending page on athlete change and ignores its late response', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.search = '?tab=workouts'
    const profile = mocks.answers['/api/trainer/member']
    let finishPage
    mocks.answers['/api/trainer/member'] = path => {
      const q = requestQuery(path)
      if (q.get('id') === 'u_tim') return {
        ...profile, member: { id: 'u_tim', name: 'Tim Roth' },
        ...historyPage('u_tim', [historyWorkout('New athlete', 'tim')]),
      }
      if (q.get('cursor')) return new Promise(resolve => { finishPage = resolve })
      return { ...profile, ...historyPage('u_lea', [historyWorkout('Old athlete', 'lea')], 'cursor') }
    }
    const host = render(<TrainerPage />)
    await settle()
    await click(byText(host, 'Show older'))
    mocks.params = { id: 'u_tim' }
    await act(async () => mounted.at(-1).render(<TrainerPage />))
    await act(async () => finishPage(historyPage('u_lea', [historyWorkout('Stale workout', 'stale')])))
    expect(host.textContent).toContain('New athlete')
    expect(host.textContent).not.toContain('Old athlete')
    expect(host.textContent).not.toContain('Stale workout')
  })

  it.each([
    [403, 'not-shared'],
    [409, 'stale-history-cursor'],
  ])('clears already rendered records on a %s continuation and keeps the tab when restarted', async (status, code) => {
    mocks.params = { id: 'u_lea' }
    const profile = mocks.answers['/api/trainer/member']
    let authorized = true
    mocks.answers['/api/trainer/member'] = path => {
      if (requestQuery(path).get('cursor')) {
        authorized = false
        return Promise.reject(Object.assign(new Error(code), { status, data: { code } }))
      }
      return { ...profile, ...historyPage('u_lea', [historyWorkout(authorized ? 'Prior history' : 'Refreshed history', 'one')],
        authorized ? 'cursor' : null) }
    }
    const host = render(<TrainerPage />)
    await settle()
    await click(byText(host, 'Workouts'))
    await click(byText(host, 'Show older'))
    await settle()
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(host.textContent).not.toContain('Prior history')
    await click(byText(host, 'Retry'))
    await settle()
    expect(host.textContent).toContain('Refreshed history')
  })

  it('opens a standalone profile on desktop and routes back with directory filters', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} })
    mocks.params = { id: 'u_lea' }
    mocks.search = '?filter=pr&q=Lea&sort=name'
    try {
      const host = render(<TrainerPage />)
      await settle()
      expect(host.querySelector('.tr-list')).toBeNull()
      expect(host.querySelector('.tr-dh h2').textContent).toBe('Lea Sommer')
      await click(host.querySelector('button[aria-label="Back"]'))
      expect(mocks.navs.at(-1)).toBe('/trainer/athletes?filter=pr&q=Lea&sort=name')
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('renders the authorized sleep series and removes it after consent is revoked', async () => {
    mocks.params = { id: 'u_lea' }
    let sharing = true
    const profile = mocks.answers["/api/trainer/member"]
    mocks.answers["/api/trainer/member"] = () => sharing ? { ...profile, coachStatus: {
      date: '2026-12-26', evaluatedAt: '2026-12-26T06:00:00Z', sleepMinutes: 0,
      metrics: { sleep: { value: 0 }, readiness: { value: 75, band: 'high' }, demand: { status: 'missing' } },
      physiology: { hrvMs: 38, restingHeartRateBpm: null },
      days: Array.from({ length: 7 }, (_, i) => ({ date: '2026-12-' + (20 + i), sleepMinutes: i === 6 ? 0 : i === 4 ? 480 : null })),
    } } : profile
    const host = render(<TrainerPage />)
    await settle()
    const health = host.querySelector('[data-profile-health]')
    expect(health.querySelector('select').disabled).toBe(false)
    expect([...host.querySelectorAll('[data-profile-status] .vs-value')].map(node => node.textContent)).toEqual(['0%', '75%', '–'])
    expect(health.textContent).toContain('38 ms')
    expect(health.querySelectorAll('button[data-date]')).toHaveLength(7)
    await act(async () => {
      health.querySelector('select').value = '3'
      health.querySelector('select').dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(health.querySelectorAll('button[data-date]')).toHaveLength(3)
    sharing = false
    act(() => window.dispatchEvent(new Event('focus')))
    await settle()
    expect(host.querySelector('[data-profile-health]').textContent).not.toContain('38 ms')
  })

  it('keeps private health and Status unavailable and exposes only existing plan and adherence actions', async () => {
    mocks.params = { id: 'u_lea' }
    const host = render(<TrainerPage />)
    await settle()
    const health = host.querySelector('[data-profile-health]')
    expect(health?.textContent).toContain('Health and VANT Status data are not shared here.')
    expect(health.querySelector('svg')).toBeNull()
    expect(health.querySelector('select[aria-label="Sleep period"]').disabled).toBe(true)
    expect(health.textContent).toContain('Resting heart rate')
    expect(health.textContent).toContain('HRV')
    const status = host.querySelector('[data-profile-status]')
    expect([...status.querySelectorAll('.vs-label')].map(label => label.textContent)).toEqual(['Sleep', 'Readiness', 'Demand'])
    expect([...status.querySelectorAll('.vs-value')].map(value => value.textContent)).toEqual(['–', '–', '–'])
    expect(host.querySelector('a[href="/trainer/calendar?athlete=u_lea"]')).toBeTruthy()
    expect(byText(host, 'View adherence')).toBeTruthy()
    expect(mocks.calls.filter(path => path.startsWith('/api/trainer/member/performance'))).toHaveLength(2)
  })

  it('filters the agenda strip to the profile athlete and selected date using one roster request', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.search = '?date=2026-12-23'
    mocks.answers['/api/trainer/members'] = path => {
      const { searchParams } = new URL(path, 'https://test.invalid')
      const from = searchParams.get('agendaFrom')
      expect(from).toBe('2026-12-21')
      expect(searchParams.get('agendaTo')).toBe('2026-12-27')
      return { today: '2026-12-23', members: [{ member: { id: 'u_lea' }, levels: lv() }], agenda: [
        { id: 'mine', memberId: 'u_lea', date: from, name: 'Lea interval session', status: 'scheduled', routineId: 'r1', revision: 'r2' },
        { id: 'other', memberId: 'u_tim', date: from, name: 'Another athlete’s run', status: 'scheduled' },
      ] }
    }
    const host = render(<TrainerPage />)
    await settle()
    const card = host.querySelector('[data-profile-agenda]')
    const days = card.querySelectorAll('button[data-date]')
    expect(days).toHaveLength(7)
    expect(days[2].getAttribute('aria-pressed')).toBe('true')
    expect(card.textContent).not.toContain('Lea interval session')
    await click(days[0])
    expect(days[0].getAttribute('aria-pressed')).toBe('true')
    expect(card.textContent).toContain('Lea interval session')
    expect(card.querySelector('[data-agenda-item]').getAttribute('href')).toContain('/trainer/calendar/session/u_lea?')
    expect(card.textContent).not.toContain('Another athlete’s run')
    expect(mocks.calls.filter(path => path.startsWith('/api/trainer/members?'))).toHaveLength(1)
  })

  it('keeps a roster entry unavailable when the profile athlete has no active direct plan grant', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.search = '?date=2026-12-23'
    mocks.answers['/api/trainer/members'] = { today: '2026-12-23',
      members: [{ member: { id: 'u_lea' }, paused: 'left-gym', levels: lv() }],
      agenda: [{ id: 'stale', memberId: 'u_lea', date: '2026-12-23', name: 'Stale roster session', status: 'scheduled' }] }
    const host = render(<TrainerPage />)
    await settle()
    const card = host.querySelector('[data-profile-agenda]')
    expect(card.textContent).toContain('The shared agenda is unavailable.')
    expect(card.textContent).not.toContain('Stale roster session')
    expect(card.querySelector('button[data-date]')).toBeNull()
  })

  it('charts authorized closed occurrences by day, without counting open or excused sessions', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.answers['/api/trainer/member/performance'] = path => {
      const { searchParams } = new URL(path, 'https://test.invalid')
      const from = searchParams.get('from'), to = searchParams.get('to')
      const closed = coachTeam([{ status: null, adherence: null }], Date.now()).adherence
      const isClosedRange = from === closed.from && to === closed.to
      const done = { id: 'done', date: from, closed: true, state: 'completed' }
      const recent = { athleteId: 'u_lea', range: { from, to }, coverage: { status: 'partial', sessions: 2 },
        summary: { sessions: { value: 2 }, durationSeconds: { value: 0, observed: 1, eligible: 2 },
          strengthVolume: { value: 840, observed: 1, eligible: 2 }, workSets: { value: 6 } },
        trainingLoad: { status: 'subtotal', load: 120, observed: 1, recorded: 2,
          daily: [{ from, to: from, load: null }, { from: to, to, load: 120 }] },
        adherence: { coverage: { status: 'available', trackedFrom: from },
          summary: { adherence: { completed: 0, eligible: 0, percent: null } }, rows: [],
        } }
      if (!isClosedRange) return recent
      return { athleteId: 'u_lea', range: { from, to },
        adherence: {
          coverage: { status: 'available', trackedFrom: from },
          summary: { adherence: { completed: 1, eligible: 2, percent: 50 } },
          rows: [done, done, { id: 'miss', date: to, closed: true, state: 'missed' },
            { id: 'e', date: to, closed: true, state: 'excused' }, { id: 'o', date: from, closed: false, state: 'completed' }],
        } }
    }
    const host = render(<TrainerPage />)
    await settle()
    const card = host.querySelector('[data-profile-adherence]')
    expect(card.textContent).toContain('1 / 2')
    const ring = card.querySelector('[data-adherence-ring]')
    expect(ring?.getAttribute('aria-valuenow')).toBe('50')
    expect(ring?.textContent).toContain('50%')
    expect(host.querySelector('[data-profile-recovery] [data-profile-status]')).toBeTruthy()
    expect(host.querySelector('[data-profile-recovery] [data-profile-health]')).toBeTruthy()
    expect(host.querySelector('[data-profile-period] [data-profile-performance-summary]')).toBeTruthy()
    expect(host.querySelector('[data-profile-period] [data-profile-training-load]')).toBeTruthy()
    expect(host.querySelector('[data-coach-stack=profile-health] [data-profile-health]')).toBeTruthy()
    expect(host.querySelector('[data-coach-stack=profile-performance] [data-profile-adherence]')).toBeTruthy()
    expect(host.querySelector('[data-coach-stack=profile-performance] [data-profile-training-load]')).toBeTruthy()
    expect(host.querySelector('[data-profile-performance-summary]').textContent).toContain('840 kg')
    expect(host.querySelector('[data-profile-performance-summary]').textContent).toContain('0 min')
    expect(host.querySelector('[data-profile-training-load]').textContent).toContain('120 AU')
    expect(host.querySelector('[data-profile-training-load]').textContent).toContain('Observed load subtotal')
    expect(mocks.calls.filter(path => path.startsWith('/api/trainer/member/performance'))).toHaveLength(2)
    const days = card.querySelectorAll('button[data-date]')
    expect(days).toHaveLength(7)
    const expectedClosed = coachTeam([{ status: null, adherence: null }], Date.now()).adherence
    expect(days[0].getAttribute('data-date')).toBe(expectedClosed.from)
    expect(days[6].getAttribute('data-date')).toBe(expectedClosed.to)
    // Period activity retains its latest-seven-day request; it must not be moved
    // back to the conservative closed adherence period.
    const queries = mocks.calls.filter(path => path.startsWith('/api/trainer/member/performance')).map(path => new URL(path, 'https://test.invalid').searchParams)
    expect(queries.some(q => q.get('from') === expectedClosed.from && q.get('to') === expectedClosed.to)).toBe(true)
    expect(queries.some(q => Date.parse(q.get('to')) - Date.parse(expectedClosed.to) >= 7 * 86400000)).toBe(true)
    expect(days[0].getAttribute('aria-label')).toContain('1 verified completion')
    await click(days[0])
    expect(days[0].getAttribute('aria-pressed')).toBe('true')
    expect(card.querySelector('.trainer-chart-detail').textContent).toContain('1 verified completion')
    expect(days[6].getAttribute('aria-label')).toContain('1 closed prescribed session')
    expect(days[6].getAttribute('aria-label')).toContain('0 verified completions')
  })

  it.each([true, false])('hides both profile projections when one request is denied (closed=%s)', async denyClosed => {
    mocks.params = { id: 'u_lea' }
    const expected = coachTeam([{ status: null, adherence: null }], Date.now()).adherence
    mocks.answers['/api/trainer/member/performance'] = path => {
      const q = new URL(path, 'https://test.invalid').searchParams
      const from = q.get('from'), to = q.get('to')
      if ((from === expected.from && to === expected.to) === denyClosed) {
        return Promise.reject(Object.assign(new Error('revoked'), { status: 403 }))
      }
      return { athleteId: 'u_lea', range: { from, to }, coverage: { status: 'available', sessions: 2 },
        summary: { sessions: { value: 2 } },
        adherence: { coverage: { status: 'available' },
          summary: { adherence: { completed: 1, eligible: 1, percent: 100 } }, rows: [] } }
    }
    const host = render(<TrainerPage />)
    await settle()
    expect(host.querySelector('[data-profile-period]')).toBeNull()
    expect(host.querySelector('[data-adherence-ring]')).toBeNull()
    expect(host.querySelector('[data-profile-adherence]').textContent).toContain('Performance data is no longer shared.')
  })

  it('shows the muscle map from shared completed non-warmup sets, and removes it on revoked sharing', async () => {
    mocks.params = { id: 'u_lea' }
    const projection = mocks.answers['/api/trainer/member']
    const row = projection.workouts.list[0]
    row.entries = [
      { id: '0025', sets: [{ done: true }, { done: true }, { done: true, phase: 'warmup' }, { done: false }, { done: true, skipped: true }] },
      { id: 'qa-custom', sets: [{ done: true }] },
      { id: 'qa-unknown', sets: [{ done: true }] },
    ]
    projection.customEx = [{ id: 'qa-custom', name: 'QA curl', muscles: ['biceps'] }]
    const { registerCustom } = await import('../lib/exercises.js')
    registerCustom([{id:'qa-unknown', name:'Coach private exercise', muscles:['chest']}])
    projection.workouts.next = today
    const host = render(<TrainerPage />)
    await settle()
    const map = host.querySelector('[data-profile-muscles]')
    expect(map).toBeTruthy()
    expect(map.querySelector('[data-muscle=chest]').textContent).toContain('2')
    expect(map.querySelector('[data-muscle=biceps]').textContent).toContain('1')
    expect(map.textContent).toContain('1 of 4 work sets without muscle mapping')
    expect(map.textContent).toContain('Only loaded workouts are included.')
    expect(mocks.calls.filter(path => path.startsWith('/api/trainer/member?'))).toHaveLength(1)
    await click(map.querySelector('[data-muscle=biceps]'))
    expect(map.querySelector('[data-selected-muscle]').textContent).toContain('Biceps')
    mocks.answers['/api/trainer/member'] = { ...projection, shared: ['metrics','plans'], levels: lv({workouts:'off'}) }
    act(() => window.dispatchEvent(new Event('focus')))
    await settle()
    expect(host.querySelector('[data-profile-muscles]')).toBeNull()
    registerCustom([])
  })

  it('balances sparse overview with existing lift stats rather than stretching the activity chart', async () => {
    mocks.params = { id: 'u_lea' }
    const projection = mocks.answers['/api/trainer/member']
    projection.metrics.stats.lifts = [{ id: '0025', e1rm: 90, before: 80 }]
    const host = render(<TrainerPage />)
    await settle()
    const trends = host.querySelector('[data-coach-stack="profile-trends"]')
    const progress = host.querySelector('[data-coach-stack="profile-progress"]')
    expect(trends.querySelector('[data-mosaic-card="activity"]')).toBeTruthy()
    expect(trends.querySelector('[data-mosaic-card="lifts"]')).toBeTruthy()
    expect(progress.querySelector('[data-profile-muscles]')).toBeTruthy()
    expect(host.querySelectorAll('[data-mosaic-card="lifts"]')).toHaveLength(1)
  })

  it('does not represent absent adherence as zero percent or unknown muscle sets as training', async () => {
    mocks.params = { id: 'u_lea' }
    const projection = mocks.answers['/api/trainer/member']
    projection.workouts.list[0].entries = [{id:'qa-unknown', sets:[{done:true}]}]
    mocks.answers['/api/trainer/member/performance'] = path => {
      const q = new URL(path, 'https://test.invalid').searchParams
      return { athleteId: 'u_lea', range: { from:q.get('from'),to:q.get('to') }, adherence: {
        coverage: {status:'partial'}, summary: {adherence:{eligible:2,completed:1,percent:null}}, rows:[] } }
    }
    const host = render(<TrainerPage />)
    await settle()
    expect(host.querySelector('[data-adherence-ring]')).toBeNull()
    expect(host.querySelector('[data-profile-muscles]').textContent).toContain('No mapped work sets in these workouts.')
    expect(host.querySelector('[data-profile-muscles] .bodymap')).toBeNull()
  })

  it('says it plainly when the connection ended', async () => {
    mocks.params = { id: 'u_lea' }
    mocks.answers['/api/trainer/member'] = undefined
    delete mocks.answers['/api/trainer/member']
    const host = render(<TrainerPage />)
    await settle()
    expect(host.querySelector('[role=alert]')).toBeTruthy()
  })
})

describe('the gym lead', () => {
  it('sees the gym: its trainers, its members, who shares with them', async () => {
    mocks.config = { trainers: { on: true, roles: { trainer: false, lead: true } } }
    mocks.answers['/api/trainer/members'] = { today, members: [], leads: [{ id: 'g_1', name: 'FitBox' }] }
    mocks.answers['/api/gym'] = { gym: { id: 'g_1', name: 'FitBox', leads: ['Anna'] }, today, codes: [], leadMode: 'row',
      trainers: [{ id: 'u_marco', name: 'Marco', members: 1 }],
      members: [
        { member: { id: 'u_lea', name: 'Lea' }, trainers: [{ id: 'u_marco', name: 'Marco' }], sharesWithLead: true, levels: lv(), summary: { lastWorkout: today, streak: 2, flags: [] } },
        { member: { id: 'u_ruth', name: 'Ruth' }, trainers: [], sharesWithLead: false, levels: {}, summary: { flags: [{ kind: 'inactive', days: 30 }] } },
      ] }
    const host = render(<TrainerPage />)
    await settle(); await settle()
    expect(host.querySelector('h1').textContent).toBe('FitBox')
    expect(host.textContent).toContain('Shares nothing with you')
    expect(host.textContent).not.toContain('Quiet for 30 days')
    const search = host.querySelector('[aria-label="Search members"]')
    const staff = host.querySelector('details')
    expect(search.compareDocumentPosition(staff) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(staff.open).toBe(false)
    await click(byText(host, 'No trainer'))
    expect([...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)).toEqual(['Ruth'])
    expect(host.querySelector('.tr-row-b').disabled).toBe(true)
    const input = host.querySelector('[aria-label="Search members"]')
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    await act(() => { set.call(input, 'Ruth'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(input.value).toBe('Ruth')
    expect([...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)).toEqual(['Ruth'])
    await act(() => { set.call(input, 'Missing'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(host.querySelector('[role=status]').textContent).toContain('Nobody here with that')
    await click(byText(host, 'Clear filters'))
    expect([...host.querySelectorAll('.tr-row-t')].map(n => n.textContent)).toEqual(['Lea', 'Ruth'])
  })

  it('offers a contextual retry for a gym failure and distinguishes an empty gym from a failed query', async () => {
    mocks.config = { trainers: { on: true, roles: { trainer: false, lead: true } } }
    mocks.answers['/api/trainer/members'] = { today, members: [], leads: [{ id: 'g_1', name: 'FitBox' }] }
    const host = render(<TrainerPage />)
    await settle(); await settle()
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(host.textContent).not.toContain('Nobody joined yet')
    let resolve
    mocks.answers['/api/gym'] = () => new Promise(done => { resolve = done })
    await click(byText(host, 'Retry'))
    expect(host.querySelector('[role=status]').textContent).toBe('Loading…')
    await act(async () => resolve({ gym: { id: 'g_1', name: 'FitBox' }, members: [], trainers: [] }))
    expect(host.textContent).toContain('Nobody joined yet')
    expect(host.querySelector('[aria-label="Search members"]')).toBeNull()
  })

  it('does not offer a private invitation to a gym-only lead without a gym in the response', async () => {
    mocks.config = { trainers: { on: true, roles: { trainer: false, lead: true } } }
    mocks.answers['/api/trainer/members'] = { today, members: [], leads: [] }
    const host = render(<TrainerPage />)
    await settle()
    expect(host.textContent).toContain('No gyms yet.')
    expect(host.querySelector('[aria-label="Connect a member"]')).toBeNull()
    expect(byText(host, 'Connect a member')).toBeUndefined()
  })
})
