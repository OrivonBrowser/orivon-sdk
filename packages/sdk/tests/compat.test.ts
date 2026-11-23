import { describe, expect, it } from 'vitest'
import { DATA_WHEN_NO_CODE as WRITTEN_BY_GENERATOR } from '../../../scripts/sync/compat-sources.ts'
import { DATA_WHEN_NO_CODE, compareVersions, effectiveHosting, findTarget, integrationLimit, knownTargets, loadCompat, nameOf, packageLimit, propertiesOf, useLimit } from '../src/compat.ts'
import { REAL, TABLE } from './support.ts'

describe('findTarget', () => {
  it('is the newest entry when nothing is wanted', () => {
    expect(findTarget(TABLE)).toBe(REAL)
  })

  it('finds an entry by its release version with or without the v, and by a commit prefix of seven digits or more', () => {
    expect(findTarget(TABLE, 'v0.0.9')?.commit).toBe('a'.repeat(40))
    expect(findTarget(TABLE, '0.0.9')?.commit).toBe('a'.repeat(40))
    expect(findTarget(TABLE, 'a'.repeat(7))?.orivonVersion).toBe('0.0.9')
    expect(findTarget(TABLE, REAL.commit)).toBe(REAL)
  })

  it('finds nothing for a short prefix or a name no entry has', () => {
    expect(findTarget(TABLE, 'aaaa')).toBeUndefined()
    expect(findTarget(TABLE, 'v9.9.9')).toBeUndefined()
    expect(findTarget([])).toBeUndefined()
  })

  it('names an entry by its release version, or by its short commit when it is no release', () => {
    expect(nameOf({ ...REAL, orivonVersion: '0.1.0' })).toBe('the targeted Orivon 0.1.0')
    expect(nameOf({ ...REAL, orivonVersion: null })).toBe(`the targeted Orivon at ${REAL.commit.slice(0, 9)} (no release)`)
    expect(knownTargets([{ ...REAL, orivonVersion: '0.1.0' }, { ...REAL, orivonVersion: null }])).toEqual(['0.1.0', REAL.commit.slice(0, 9)])
  })

  it('finds an entry that is no release by its commit only, never by a version', () => {
    const open = { ...REAL, orivonVersion: null }
    expect(findTarget([open], open.commit.slice(0, 7))).toBe(open)
    expect(findTarget([open], 'null')).toBeUndefined()
    expect(findTarget([open], 'v0.1.0')).toBeUndefined()
  })
})

describe('the table the package ships', () => {
  it('holds the limits, the shapes and the reserved names the rules read', () => {
    expect(loadCompat().length).toBeGreaterThan(0)
    expect(integrationLimit(REAL, 'nameLength')).toBe(60)
    expect(integrationLimit(REAL, 'idLength')).toBe(40)
    expect(useLimit(REAL, 'codesPerCall')).toBe(8)
    expect(packageLimit(REAL, 'nameLength')).toBe(120)
    expect(packageLimit(REAL, 'nameMinLabels')).toBe(2)
    expect(packageLimit(REAL, 'nameMaxLabels')).toBe(8)
    expect(propertiesOf(REAL, 'tunnel')?.map((property) => property.name)).toContain('kinds')
    expect(propertiesOf(REAL, 'telepathy')).toBeUndefined()
    expect(REAL.reservedTopLevelDomains).toContain('localhost')
    expect(REAL.manifestShape.root.map((property) => property.name)).toContain('integrations')
  })

  it('writes for a data gatherer the word this package reads', () => {
    expect(DATA_WHEN_NO_CODE).toBe(WRITTEN_BY_GENERATOR)
    expect(Object.values(REAL.defaultHosting)).toContain(DATA_WHEN_NO_CODE)
  })
})

describe('effectiveHosting', () => {
  it('is what the declaration says, else the default of its type', () => {
    expect(effectiveHosting(REAL, 'name-resolution', 'component', true)).toBe('component')
    expect(effectiveHosting(REAL, 'name-resolution', undefined, false)).toBe('page')
    expect(effectiveHosting(REAL, 'library', undefined, true)).toBe('component')
  })

  it('is data for a data gatherer with no entry and no module, and a page when it has one', () => {
    expect(effectiveHosting(REAL, 'data-gathering', undefined, false)).toBe('data')
    expect(effectiveHosting(REAL, 'data-gathering', undefined, true)).toBe('page')
  })

  it('is none for the type that runs as an extension, whatever it says, and unknown for a type the entry lacks', () => {
    expect(effectiveHosting(REAL, 'extension', 'page', true)).toBe('none')
    expect(effectiveHosting(REAL, 'telepathy', undefined, true)).toBeUndefined()
  })
})

describe('compareVersions', () => {
  it('orders by major, minor and patch as numbers, and a pre-release before its release', () => {
    expect(compareVersions('0.1.9', '0.2.0')).toBeLessThan(0)
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('v1.2.3', '1.2.3')).toBe(0)
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBeLessThan(0)
    expect(compareVersions('1.0.0', '1.0.0-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0+build', '1.0.0')).toBe(0)
  })

  it('orders pre-releases by their dot-separated parts: numbers as numbers, below words, a shorter list below a longer', () => {
    expect(compareVersions('1.0.0-beta.2', '1.0.0-beta.11')).toBeLessThan(0)
    expect(compareVersions('1.0.0-1', '1.0.0-alpha')).toBeLessThan(0)
    expect(compareVersions('1.0.0-alpha', '1.0.0-beta')).toBeLessThan(0)
    expect(compareVersions('1.0.0-alpha', '1.0.0-alpha.1')).toBeLessThan(0)
    expect(compareVersions('1.0.0-alpha.1', '1.0.0-alpha.1')).toBe(0)
  })

  it('is undefined for text that is no version', () => {
    expect(compareVersions('next', '1.0.0')).toBeUndefined()
    expect(compareVersions('1.0.0', '1.0')).toBeUndefined()
  })
})
