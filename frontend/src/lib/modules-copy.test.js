import { describe, expect, it } from 'vitest'
import { MODULES, GROUPS, PRESETS } from './modules.js'
import { moduleCopy, groupCopy, presetCopy } from './modules-copy.js'

describe('modules-copy', () => {
  it('renders the English module copy and current VANT brand while retaining the search keys', () => {
    const m = moduleCopy(), g = groupCopy(), p = presetCopy()
    for (const x of MODULES) expect(m[x.id]).toEqual([x.title, x.id==='motivation'
      ? 'Streaks, challenges, badges, recaps and your year in VANT.' : x.desc])
    expect(MODULES.find(x=>x.id==='motivation').desc).toBe('Streaks, challenges, badges, recaps and your year in openGym.')
    expect(m.motivation[1]).not.toContain('openGym')
    for (const x of GROUPS) expect(g[x.id]).toBe(x.title)
    for (const x of PRESETS) expect(p[x.id]).toEqual([x.title, x.desc])
    expect(Object.keys(m)).toHaveLength(MODULES.length)
  })
})
