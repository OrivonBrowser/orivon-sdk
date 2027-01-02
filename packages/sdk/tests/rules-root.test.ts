import { describe, expect, it } from 'vitest'
import { nameOf } from '../src/compat.ts'
import { problem, warning } from '../src/findings.ts'
import { rootShapeRule } from '../src/integration-shape.ts'
import { apiVersionRule, assetsRule, declarationCountsRule, entryRule, idRule, nameRule, supportRule, unlistedAssetsRule, versionRule } from '../src/rules/root.ts'
import { capabilitiesRule } from '../src/rules/capabilities.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, context, withRoot } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]

describe('the good manifest', () => {
  it('passes every root rule', () => {
    const ctx = context()
    for (const rule of [rootShapeRule, apiVersionRule, idRule, nameRule, versionRule, entryRule, capabilitiesRule, supportRule, assetsRule, unlistedAssetsRule, declarationCountsRule]) expect(rule(ctx)).toEqual([])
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

  describe('in a manifest with neither integrations nor package, which no package name is made of', () => {
    const siteFindings = (id: unknown): ReturnType<typeof idRule> => idRule(withRoot((manifest) => { delete manifest['integrations']; manifest['id'] = id }))

    it('takes what the browser takes: text of 1 to 255 characters, whatever it is made of', () => {
      for (const id of ['my-site', 'example', 'My Site', '@acme/shop', 'orivon.acme', 'a'.repeat(255), '\u{1F600}', 'caf\u00e9']) expect(siteFindings(id), id).toEqual([])
    })

    it('refuses what the browser refuses, in its words and its order: the length, an unsafe character, nothing visible, an unpaired surrogate', () => {
      expect(siteFindings('')).toEqual(bad(words.idLength(0, 255)))
      expect(siteFindings('a'.repeat(256))).toEqual(bad(words.idLength(256, 255)))
      for (const id of ['a\u0000b', 'a\u202eb', 'a\u200bb', 'a\nb']) expect(siteFindings(id), id).toEqual(bad(words.ID_UNSAFE))
      expect(siteFindings('   ')).toEqual(bad(words.ID_BLANK))
      expect(siteFindings('a\ud800b')).toEqual(bad(words.idSurrogate('a\ud800b')))
      expect(siteFindings('a\udc00')).toEqual(bad(words.idSurrogate('a\udc00')))
      expect(siteFindings(7)).toEqual(bad(words.mustBeString('id', 7)))
    })

    it('leaves the unsafe-character rule off for an Orivon that records no pattern, as every rule of its kind does', () => {
      const { unsafeTextPattern: _held, ...rest } = REAL
      expect(idRule(withRoot((manifest) => { delete manifest['integrations']; manifest['id'] = 'a\u0000b' }, {}, { target: rest as typeof REAL }))).toEqual([])
    })
  })

  it('holds the id to a package name as soon as the manifest has a package block or an integration list, which the install names the package after', () => {
    expect(idRule(withRoot((manifest) => { manifest['id'] = 'my-site' }))).toEqual(bad(words.idNotPackage('my-site')))
    const withPackage = withRoot((manifest) => { delete manifest['integrations']; manifest['id'] = 'my-site'; manifest['package'] = { summary: 'x' } })
    expect(idRule(withPackage)).toEqual(bad(words.idNotPackage('my-site')))
    const empty = withRoot((manifest) => { manifest['integrations'] = []; manifest['id'] = 'my-site' })
    expect(idRule(empty)).toEqual(bad(words.idNotPackage('my-site')))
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

  it('takes any count of numbers, as the browser orders them', () => {
    for (const version of ['2.0.9.1', '0.26.1-beta.1', '1.2', '1', '01.0.0', ' 1.0.0 ', '999999999.0']) expect(versionFindings(version), version).toEqual([])
  })

  it('refuses what the browser cannot order', () => {
    for (const version of ['1.x.0', 'v1.0.0', '1.0.0-', '1.0.0-a..b', '1.0.0+', '1.2.', '1.1234567890', '']) expect(versionFindings(version), version).toEqual(bad(words.versionNotSemver(version)))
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

describe('supportRule', () => {
  const supportFindings = (support: unknown, options: Parameters<typeof withRoot>[2] = {}): ReturnType<typeof supportRule> => supportRule(withRoot((manifest) => { manifest['support'] = support }, {}, options))
  const AT = 'support.issues'

  it('takes a manifest with no support, and one whose issues is an https address', () => {
    expect(supportRule(withRoot(() => {}))).toEqual([])
    expect(supportFindings({ issues: 'https://github.com/acme/names/issues' })).toEqual([])
    expect(supportFindings({ issues: 'https://acme.org', other: 1 })).toEqual([])
  })

  it('refuses a support that is no object, in the browser\'s words', () => {
    for (const support of [null, 'https://acme.org', 7, ['https://acme.org'], true]) expect(supportFindings(support), String(support)).toEqual(bad(words.supportNotObject(support)))
    expect(supportFindings(null)).toEqual(bad('support must be an object, got null'))
    expect(supportFindings([])).toEqual(bad('support must be an object, got an array of length 0'))
  })

  it('refuses a support with no issues, and an issues that is no text', () => {
    expect(supportFindings({})).toEqual(bad('support.issues is required when support is present'))
    expect(supportFindings({ other: 'https://acme.org' })).toEqual(bad(words.SUPPORT_NEEDS_ISSUES))
    expect(supportFindings({ issues: 7 })).toEqual(bad('support.issues must be a string, got 7'))
    expect(supportFindings({ issues: null })).toEqual(bad(words.mustBeString(AT, null)))
  })

  it('holds issues to the https rule with the words of every reason, as an integration\'s address is held', () => {
    expect(supportFindings({ issues: 'http://acme.org/issues' })).toEqual(bad(words.httpsUrlRefused(AT, words.HTTPS_URL_SCHEME, 'http://acme.org/issues')))
    expect(supportFindings({ issues: 'mailto:help@acme.org' })).toEqual(bad(words.httpsUrlRefused(AT, words.HTTPS_URL_SCHEME, 'mailto:help@acme.org')))
    expect(supportFindings({ issues: 'help@acme.org' })).toEqual(bad(words.httpsUrlRefused(AT, words.HTTPS_URL_NOT_ABSOLUTE, 'help@acme.org')))
    expect(supportFindings({ issues: 'https://u:p@acme.org' })).toEqual(bad(words.httpsUrlRefused(AT, words.HTTPS_URL_CREDENTIALS, 'https://u:p@acme.org')))
    expect(supportFindings({ issues: 'https://acme.org/a b' })).toEqual(bad(words.httpsUrlRefused(AT, words.HTTPS_URL_UNSAFE, 'https://acme.org/a b')))
    expect(supportFindings({ issues: '' })).toEqual(bad(words.httpsUrlRefused(AT, words.httpsUrlLength(2048), '')))
    expect(supportFindings({ issues: 'http://acme.org/issues' })).toEqual(bad('support.issues must be an https: URL written with "https://": "http://acme.org/issues"'))
  })

  it('is left off for an entry synced before the table held the rule', () => {
    const old = { ...REAL }
    delete old.supportIssuesRule
    expect(supportFindings({ issues: 'http://acme.org' }, { target: old })).toEqual([])
    const noHttps = { ...REAL }
    delete noHttps.httpsUrlRule
    expect(supportFindings({ issues: 'http://acme.org' }, { target: noHttps })).toEqual([])
  })
})
