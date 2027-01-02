// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { setLang } from '../../lib/i18n.js'
import ApprovedAlternatives from './ApprovedAlternatives.jsx'
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root
afterEach(() => { if (root) act(() => root.unmount()); document.body.replaceChildren() })
it('handles unnamed rows without a stray separator, and saves unchanged alternative IDs', async () => {
  await setLang('en')
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const close = vi.fn(), onSave = vi.fn()
  act(() => root.render(<ApprovedAlternatives row={{exerciseId:'0025', approvedAlternatives:['0001']}} close={close} onSave={onSave} />))
  expect(host.querySelector('h3').textContent).toBe('Alternatives for athlete')
  expect(host.querySelector('p').textContent).toMatch(/^The athlete can use/)
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'Save').click())
  expect(onSave).toHaveBeenCalledWith(['0001'])
  expect(close).toHaveBeenCalledOnce()
})
