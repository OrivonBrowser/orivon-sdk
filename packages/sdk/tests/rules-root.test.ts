import { describe, expect, it } from 'vitest'
import { nameOf } from '../src/compat.ts'
import { problem, warning } from '../src/findings.ts'
import { rootShapeRule } from '../src/integration-shape.ts'
import { apiVersionRule, assetsRule, capabilitiesRule, declarationCountsRule, entryRule, idRule, nameRule, unlistedAssetsRule, versionRule } from '../src/rules/root.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, context, withRoot } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]

describe('the good manifest', () => {
  it('passes every root rule', () => {
    const ctx = context()
    for (const rule of [rootShapeRule, apiVersionRule, idRule, nameRule, versionRule, entryRule, capabilitiesRule, assetsRule, unlistedAssetsRule, declarationCountsRule]) expect(rule(ctx)).toEqual([])
  })
})

describe('apiVersionRule', () => {
  it('wants orivonApiVersion to be exactly 0', () => {
    expect(apiVersionRule(withRoot((manifest) => { manifest['orivonApiVersion'] = 1 }))).toEqual(bad(words.apiVersion(1)))
    expect(apiVersionRule(withRoot((manifest) => { manifest['orivonApiVersion'] = '0' }))).toEqual(bad(words.apiVersion('0')))
  })
})

describe('idRule', () => {
  const idFindings = (id: unknown, options: Parameters<typeof withRoot>[2] = {}): ReturnType<typeof idRule> => idRule(withRoot((manifest) => { manifest['id'] = id }, {}, options))

  it('takes 2 to 8 labels of lower-case letters, digits and hyphens', () => {
    for (const id of ['com.example', 'a.b.c.d.e.f.g.h', 'com.example.9lives', 'com.ex-ample.names']) expect(idFindings(id)).toEqual([])
  })

  it('refuses one label, nine labels, an upper-case letter, an empty label and a hyphen at the edge of a label', () => {
    for (const id of ['example', 'a.b.c.d.e.f.g.h.i', 'Com.example', 'com..example', 'com.-example', 'com.example-', 'com.exa_mple', '.com.example', '']) expect(idFindings(id), id).toEqual(bad(words.idNotPackage(id)))
  })

  it('refuses a package name that starts with orivon., which Orivon keeps', () => {
    expect(idFindings('orivon.acme')).toEqual(bad(words.idStartsOrivon('orivon.acme')))
    expect(idFindings('orivonstack.acme')).toEqual([])
  })

  it('refuses an id that is not text', () => {
    expect(idFindings(7)).toEqual(bad(words.mustBeString('id', 7)))
  })

  it('holds the id to the length and the label counts of PACKAGE_LIMITS when the table has them, and to this SDK\'s own counts when it has none', () => {
    const limited = { ...REAL, limits: { ...REAL.limits, package: { nameLength: 12, nameMinLabels: 3, nameMaxLabels: 3 } } }
    expect(idFindings('com.example.names', { target: limited })).toEqual(bad(words.idTooLong(17, 12)))
    expect(idFindings('com.example', { target: limited })).toEqual(bad(words.idNotPackage('com.example')))
    expect(idFindings('com.example.names')).toEqual([])
    const { package: _held, ...limits } = REAL.limits
    expect(idFindings('com.example.names', { target: { ...REAL, limits } })).toEqual([])
    expect(idFindings('a.b.c.d.e.f.g.h', { target: { ...REAL, limits } })).toEqual([])
  })
})

describe('nameRule', () => {
  it('wants text with something visible in it', () => {
    expect(nameRule(withRoot((manifest) => { manifest['name'] = '  ' }))).toEqual(bad(words.nameEmpty('  ')))
    expect(nameRule(withRoot((manifest) => { manifest['name'] = 3 }))).toEqual(bad(words.mustBeString('name', 3)))
  })
})

describe('versionRule', () => {
  const versionFindings = (version: unknown): ReturnType<typeof versionRule> => versionRule(withRoot((manifest) => { manifest['version'] = version }))

  it('takes semver with a prerelease and build metadata', () => {
    for (const version of ['0.0.1', '1.2.3', '1.2.3-beta.1', '1.2.3+build.5', '10.20.30-rc-1+x']) expect(versionFindings(version), version).toEqual([])
  })

  it('refuses what does not parse as semver', () => {
    for (const version of ['1.0', 'v1.0.0', '01.0.0', '1.0.0.0', '1.0.0-', ' 1.0.0', '']) expect(versionFindings(version), version).toEqual(bad(words.versionNotSemver(version)))
    expect(versionFindings(1)).toEqual(bad(words.mustBeString('version', 1)))
  })
})

describe('entryRule', () => {
  it('wants the entry to be a file of the site folder, written as a safe relative path', () => {
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = 'gone.html' }))).toEqual(bad(words.notAFile('entry', 'gone.html')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = '/index.html' }))).toEqual(bad(words.pathNotRelative('entry', '/index.html')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = 'https://example.com/' }))).toEqual(bad(words.pathIsUrl('entry', 'https://example.com/')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = '../index.html' }))).toEqual(bad(words.pathUnsafe('entry', '../index.html')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = 'a\\b.html' }))).toEqual(bad(words.pathUnsafe('entry', 'a\\b.html')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = 'a/%2e%2e/b.html' }))).toEqual(bad(words.pathUnsafe('entry', 'a/%2e%2e/b.html')))
    expect(entryRule(withRoot((manifest) => { manifest['entry'] = 5 }))).toEqual(bad(words.mustBeString('entry', 5)))
  })
})

describe('capabilitiesRule', () => {
  it('wants an object, and leaves an absent one to the shape', () => {
    expect(capabilitiesRule(withRoot((manifest) => { manifest['capabilities'] = [] }))).toEqual(bad(words.capabilitiesNotObject([])))
    expect(capabilitiesRule(withRoot((manifest) => { manifest['capabilities'] = null }))).toEqual(bad(words.capabilitiesNotObject(null)))
    expect(capabilitiesRule(withRoot((manifest) => { delete manifest['capabilities'] }))).toEqual([])
    expect(rootShapeRule(withRoot((manifest) => { delete manifest['capabilities'] }))).toEqual(bad(words.required('capabilities')))
  })
})

describe('assetsRule', () => {
  const assetFindings = (assets: unknown): ReturnType<typeof assetsRule> => assetsRule(withRoot((manifest) => { manifest['assets'] = assets }))

  it('wants every listed file to be there, once, and neither the manifest nor the ddoc among them', () => {
    expect(assetFindings(['icon.svg', 'gone.js'])).toEqual(bad(words.notAFile('assets[1]', 'gone.js')))
    expect(assetFindings(['icon.svg', 'icon.svg'])).toEqual(bad(words.assetDuplicates('assets[1]', 'assets[0]', 'icon.svg')))
    expect(assetFindings(['index.html'])).toEqual(bad(words.assetDuplicates('assets[0]', 'entry', 'index.html')))
    expect(assetFindings(['.well-known/orivon.json'])).toEqual(bad(words.assetReserved('assets[0]', '.well-known/orivon.json')))
    expect(assetFindings(['.well-known/orivon-ddoc.json'])).toEqual(bad(words.assetReserved('assets[0]', '.well-known/orivon-ddoc.json')))
  })

  it('refuses a path that leaves the folder, a list that is not one and an empty list', () => {
    expect(assetFindings(['../icon.svg'])).toEqual(bad(words.pathUnsafe('assets[0]', '../icon.svg')))
    expect(assetFindings('icon.svg')).toEqual(bad(words.mustBeArray('assets', 'icon.svg')))
    expect(assetFindings([])).toEqual(bad(words.mustNotBeEmpty('assets')))
    expect(assetFindings([3])).toEqual(bad(words.mustBeString('assets[0]', 3)))
  })
})

describe('unlistedAssetsRule', () => {
  it('warns of each file of the folder the manifest does not list, except the manifest, the entry and the ddoc', () => {
    const ctx = withRoot(() => undefined, { 'extra.txt': 'x', 'deep/more.txt': 'y', '.well-known/orivon-ddoc.json': '{}' })
    expect(unlistedAssetsRule(ctx)).toEqual([warning(MANIFEST_PATH, words.assetUnlisted('deep/more.txt')), warning(MANIFEST_PATH, words.assetUnlisted('extra.txt'))])
  })

  it('leaves out the files hash leaves out: dot-files and dot-folders other than .well-known', () => {
    const ctx = withRoot(() => undefined, { '.DS_Store': 'x', '.git/config': 'x', 'deep/.env': 'x', '.well-known/other.json': '{}' })
    expect(unlistedAssetsRule(ctx)).toEqual([warning(MANIFEST_PATH, words.assetUnlisted('.well-known/other.json'))])
  })

  it('names the first twenty and counts the rest', () => {
    const many = Object.fromEntries(Array.from({ length: 23 }, (_, index) => [`f${String(index).padStart(2, '0')}.txt`, 'x']))
    const found = unlistedAssetsRule(withRoot(() => undefined, many))
    expect(found).toHaveLength(21)
    expect(found.at(-1)).toEqual(warning(MANIFEST_PATH, words.assetUnlistedMore(3)))
  })
})

describe('declarationCountsRule', () => {
  it('holds integrations, standards and widgets to the bounds of the table and refuses them empty', () => {
    const limits = REAL.limits.integration as Record<string, number>
    const many = (count: number, make: (index: number) => unknown): unknown[] => Array.from({ length: count }, (_, index) => make(index))
    const found = declarationCountsRule(withRoot((manifest) => {
      manifest['integrations'] = many((limits['declarations'] as number) + 1, () => ({}))
      manifest['standards'] = many((limits['standards'] as number) + 1, () => 'BTC_0_1')
      manifest['widgets'] = []
    }))
    expect(found).toEqual([
      ...bad(words.tooMany('integrations', (limits['declarations'] as number) + 1, limits['declarations'] as number)),
      ...bad(words.tooMany('standards', (limits['standards'] as number) + 1, limits['standards'] as number)),
      ...bad(words.mustNotBeEmpty('widgets'))
    ])
  })

  it('wants each standards entry to be a standard code, and each of the three to be a list', () => {
    expect(declarationCountsRule(withRoot((manifest) => { manifest['standards'] = ['BTC_0_1', 'btc', 4] }))).toEqual([...bad(words.notStandardCode('standards[1]', 'btc')), ...bad(words.notStandardCode('standards[2]', 4))])
    expect(declarationCountsRule(withRoot((manifest) => { manifest['integrations'] = 'x' }))).toEqual(bad(words.mustBeArray('integrations', 'x')))
  })
})

describe('rootShapeRule', () => {
  it('names a member the targeted Orivon does not read as a warning, and a missing required one as a problem', () => {
    const found = rootShapeRule(withRoot((manifest) => { manifest['homepage'] = 'x'; delete manifest['version'] }))
    expect(found).toEqual([warning(MANIFEST_PATH, words.unknownRootField('homepage', nameOf(REAL))), problem(MANIFEST_PATH, words.required('version'))])
  })

  it('holds a member that lists its words to them', () => {
    expect(rootShapeRule(withRoot((manifest) => { manifest['consentGranularity'] = 'maybe' }))).toEqual(bad(words.mustBeOneOf('consentGranularity', ['all-or-nothing', 'per-capability'], 'maybe')))
    expect(rootShapeRule(withRoot((manifest) => { manifest['consentGranularity'] = 'per-capability' }))).toEqual([])
  })
})
