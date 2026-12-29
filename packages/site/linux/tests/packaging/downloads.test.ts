// downloads.json lists everything the tool can ask for, and everything a release publishes beside it.

import { describe, expect, it } from 'vitest'
import { downloads } from '../../tool/downloads.js'
import { RUNTIME } from '../../tool/runtime.js'
import { archiveName, SETS } from '../../tool/sets.js'

/** The computers a compiler kit is released for. */
const PLATFORMS = ['linux-x64', 'darwin-arm64', 'darwin-x64']

const list = downloads()
const names = Object.keys(list.files)
const sets = Object.entries(SETS)

describe('downloads.json', () => {
  it('lists every set in every kind it is built in', () => {
    const asked = sets.flatMap(([name, set]) => set.kinds.map((kind) => archiveName(name, kind)))
    expect(asked.filter((name) => !names.includes(name))).toEqual([])
  })

  it('lists the runtime and a compiler kit for each platform', () => {
    expect(names).toContain(RUNTIME)
    const without = PLATFORMS.filter((at) => !names.some((name) => name.startsWith('orivon-wasix-') && name.endsWith(`-${at}.tar.xz`)))
    expect(without).toEqual([])
  })

  it('lists the sources of each set that holds an LGPL or GPL component', () => {
    const owed = sets.filter(([, set]) => set.components.some((one) => /GPL/.test(one.licence))).map(([name]) => `orivon-linux-sources-${name}.tar`)
    expect(owed.filter((name) => !names.includes(name))).toEqual([])
  })

  it('gives each file a size and a SHA-256, from https addresses of a release', () => {
    for (const [name, entry] of Object.entries(list.files)) {
      expect(entry.sha256, name).toMatch(/^[0-9a-f]{64}$/)
      expect(entry.size, name).toBeGreaterThan(0)
    }
    expect(list.from).toMatch(/^https:\/\/github\.com\/OrivonBrowser\/orivon-sdk\/releases\/download\/v[\d.]+\/$/)
    expect(list.kit?.from).toMatch(/^https:\/\/github\.com\/OrivonBrowser\/orivon-shim\/releases\/download\/v[\d.]+\/$/)
  })
})
