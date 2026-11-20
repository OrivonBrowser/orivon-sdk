import { describe, expect, it } from 'vitest'
import { OFFICIAL_MODULES } from '@orivon/standards'
import { problem, warning } from '../src/findings.ts'
import { nameOf } from '../src/compat.ts'
import { entryShapeRule, typeOf } from '../src/integration-shape.ts'
import { codesKnownRule, compatRules, hostingRule } from '../src/rules/compat.ts'
import { codesRule, namespacesRule, schemesRule, standardModuleRule, tunnelKindsRule, typeRules } from '../src/rules/types.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { REAL, TABLE, context, entryOf, olderEntry, withEntry, withRoot } from './support.ts'

const bad = (what: string): ReturnType<typeof problem>[] => [problem(MANIFEST_PATH, what)]
const AT = 'integrations[0]'
const replaced = (fields: Record<string, unknown>) => (entry: Record<string, unknown>): void => {
  for (const key of Object.keys(entry)) delete entry[key]
  Object.assign(entry, { id: 'x', name: 'X', ...fields })
}

describe('namespacesRule', () => {
  const namespaceFindings = (namespaces: unknown): ReturnType<typeof namespacesRule> => namespacesRule(withEntry((entry) => { entry['namespaces'] = namespaces }))

  it('takes a dot and a label, and *', () => {
    expect(namespaceFindings(['.acme', '.a-1', '.a1b'])).toEqual([])
    expect(namespaceFindings(['*', '.xn--p1ai']).map((finding) => finding.level)).toEqual(['warning', 'warning'])
  })

  it('refuses a label without its dot, upper case, an empty label, a label over 63 characters and a repeat', () => {
    for (const namespace of ['acme', '.ACME', '.', '.a.b', `.${'a'.repeat(64)}`]) expect(namespaceFindings([namespace]), namespace).toEqual(bad(words.namespaceGrammar(`${AT}.namespaces[0]`, namespace)))
    expect(namespaceFindings(['.acme', '.acme'])).toEqual(bad(words.listRepeats(`${AT}.namespaces`, '.acme')))
  })

  it('refuses every name the table reserves, and no other', () => {
    expect(REAL.reservedTopLevelDomains.length).toBeGreaterThan(5)
    for (const domain of REAL.reservedTopLevelDomains) expect(namespaceFindings([`.${domain}`]), domain).toEqual(bad(words.namespaceReserved(`${AT}.namespaces[0]`, `.${domain}`)))
    expect(namespaceFindings(['.acme'])).toEqual([])
  })

  it('refuses a label the install plan cannot route, in the browser\'s words, and takes the labels it can', () => {
    for (const namespace of ['.-bad', '.bad-', '.1a', '.123', '.-']) expect(namespaceFindings([namespace]), namespace).toEqual(bad(words.namespaceUnroutable(`${AT}.namespaces[0]`, namespace)))
    expect(namespaceFindings(['.a--b', '.a1', '.ab-c', `.${'a'.repeat(63)}`])).toEqual([])
    expect(words.namespaceUnroutable('x', '.-bad')).toBe('x ".-bad" is not a name Orivon can route: it starts with a letter, holds only letters, digits and hyphens, and does not end in a hyphen')
  })

  it('takes an unroutable label from an entry synced before the table held the pattern', () => {
    const old = { ...REAL }
    delete old.namespaceLabelPattern
    expect(namespacesRule(withEntry(replaced({ type: 'name-resolution', namespaces: ['.1a'] }), {}, { target: old }))).toEqual([])
  })

  it('refuses a list with nothing in it, which the browser\'s reader refuses too', () => {
    expect(namespaceFindings([])).toEqual(bad(words.mustNotBeEmpty(`${AT}.namespaces`)))
  })

  it('warns, and does not refuse, a name the internet\'s DNS answers, and says nothing of one it does not', () => {
    for (const namespace of ['.box', '.com', '.xyz', '.xn--p1ai', '.onion', '*']) expect(namespaceFindings([namespace]), namespace).toEqual([warning(MANIFEST_PATH, words.namespaceEngineFirst(`${AT}.namespaces[0]`, namespace))])
    for (const namespace of ['.eth', '.wallet', '.crypto', '.x']) expect(namespaceFindings([namespace]), namespace).toEqual([])
    expect(words.namespaceEngineFirst('x', '.box')).toBe('x ".box" is a name that the internet\'s DNS answers: the browser puts a resolver of it below its own engine row, where it is never asked until the person moves it above')
    expect(words.namespaceEngineFirst('x', '*')).toContain('"*" covers every other name, which the internet\'s DNS answers')
  })

  it('says nothing of the internet\'s DNS for an entry synced before the table named the package that answers', () => {
    const old = { ...REAL }
    delete old.publicSuffixList
    expect(namespacesRule(withEntry(replaced({ type: 'name-resolution', namespaces: ['.box', '*'] }), {}, { target: old }))).toEqual([])
  })

  it('refuses every two-letter label ISO 3166-1 holds, in its own words, and no other two-letter label', () => {
    expect(REAL.reservedTwoLetterLabels?.length).toBeGreaterThan(300)
    expect(namespaceFindings(['.uk'])).toEqual(bad(words.namespaceCountry(`${AT}.namespaces[0]`, '.uk')))
    for (const label of REAL.reservedTwoLetterLabels ?? []) expect(namespaceFindings([`.${label}`]), label).toEqual(bad(words.namespaceCountry(`${AT}.namespaces[0]`, `.${label}`)))
    expect(namespaceFindings(['.ox', '.acme', '.zzzz'])).toEqual([])
    expect(words.namespaceCountry('x', '.uk')).toContain('a two-letter label ISO 3166-1 holds is a country\'s own')
  })

  it('takes a two-letter label from an entry synced before the table held them', () => {
    const old = { ...REAL }
    delete old.reservedTwoLetterLabels
    expect(namespacesRule(withEntry(replaced({ type: 'name-resolution', namespaces: ['.uk'] }), {}, { target: old })).filter((finding) => finding.level === 'problem')).toEqual([])
  })

  it('refuses a list that is not one', () => {
    expect(namespaceFindings('.acme')).toEqual(bad(words.mustBeArray(`${AT}.namespaces`, '.acme')))
    expect(namespaceFindings([4])).toEqual(bad(words.mustBeString(`${AT}.namespaces[0]`, 4)))
  })
})

describe('codesRule', () => {
  const codeFindings = (codes: unknown, type = 'name-resolution', extra: Record<string, unknown> = {}): ReturnType<typeof codesRule> =>
    codesRule(withEntry(replaced({ type, namespaces: ['.acme'], kinds: ['tcp'], ...extra, codes })))

  it('takes the codes of the kind the type provides, profiles included', () => {
    expect(codeFindings(['NAMES_0_1', 'NAMES_PAY_0_1'])).toEqual([])
    expect(codeFindings(['BTC_0_1', 'ETH_0_1'], 'crypto')).toEqual([])
    expect(codeFindings(['BTC_0_1'], 'address-list')).toEqual([])
    expect(codeFindings(['BTC_NET_0_1_READONLY', 'IPFS_0_1'], 'network-node')).toEqual([])
  })

  it('refuses a code of another kind, and a code the browser answers itself', () => {
    expect(codeFindings(['BTC_0_1'])).toEqual(bad(words.codeOfOtherKind(`${AT}.codes[0]`, 'BTC_0_1', 'crypto', 'name-resolution')))
    expect(codeFindings(['NAMES_0_1'], 'network-node')).toEqual(bad(words.codeOfOtherKind(`${AT}.codes[0]`, 'NAMES_0_1', 'name-resolution', 'network-node')))
    expect(codeFindings(['WEB_FETCH_0_1'], 'network-node')).toEqual(bad(words.codeAnsweredByCore(`${AT}.codes[0]`, 'WEB_FETCH_0_1', 'network-node')))
  })

  it('refuses a code that does not parse, one nobody defines and a repeat; takes one a standard entry defines', () => {
    expect(codeFindings(['names'])).toEqual(bad(words.notStandardCode(`${AT}.codes[0]`, 'names')))
    expect(codeFindings(['NOPE_0_1'])).toEqual(bad(words.codeNotOfficial(`${AT}.codes[0]`, 'NOPE_0_1')))
    expect(codeFindings(['NAMES_0_1', 'NAMES_0_1'])).toEqual(bad(words.listRepeats(`${AT}.codes`, 'NAMES_0_1')))
    const manifest = withRoot((root) => { root['integrations'] = [{ type: 'standard', id: 's', name: 'S', code: 'NOPE_0_1', module: 'm.json', hash: '0'.repeat(64) }, { type: 'network-node', id: 'n', name: 'N', codes: ['NOPE_0_1'] }] })
    expect(codesRule(entryOf(manifest, 1))).toEqual([])
  })

  it('leaves the types that carry no codes alone', () => {
    expect(codesRule(withEntry(replaced({ type: 'dashboard' })))).toEqual([])
  })
})

describe('schemesRule', () => {
  const schemeFindings = (schemes: unknown, type: string): ReturnType<typeof schemesRule> => schemesRule(withEntry(replaced({ type, schemes })))

  it('holds a protocol scheme to a letter and up to 30 letters or digits, and a link scheme to the RFC characters', () => {
    expect(schemeFindings(['web3', 'a1'], 'protocol')).toEqual([])
    expect(schemeFindings(['git+ssh', 'x-y', 'a.b'], 'link-scheme')).toEqual([])
    for (const scheme of ['Web3', '1ab', 'a-b', 'a+b', 'a'.repeat(32)]) expect(schemeFindings([scheme], 'protocol'), scheme).toEqual(bad(words.schemeGrammar(`${AT}.schemes[0]`, words.SCHEME_RULE_PROTOCOL, scheme)))
    for (const scheme of ['Git', '1git', 'a b']) expect(schemeFindings([scheme], 'link-scheme'), scheme).toEqual(bad(words.schemeGrammar(`${AT}.schemes[0]`, words.SCHEME_RULE_LINK, scheme)))
  })

  it('refuses every scheme the table reserves and every one that starts with a reserved prefix', () => {
    expect(REAL.reservedSchemes).toEqual(expect.arrayContaining(['http', 'https', 'file', 'data', 'blob', 'javascript']))
    for (const scheme of [...REAL.reservedSchemes, ...REAL.reservedSchemePrefixes.map((prefix) => `${prefix}x`)].filter((candidate) => /^[a-z][a-z0-9]*$/.test(candidate))) {
      expect(schemeFindings([scheme], 'protocol'), scheme).toEqual(bad(words.schemeReserved(`${AT}.schemes[0]`, scheme)))
    }
    expect(schemeFindings(['chrome-extension'], 'link-scheme')).toEqual(bad(words.schemeReserved(`${AT}.schemes[0]`, 'chrome-extension')))
  })
})

describe('tunnelKindsRule', () => {
  it('wants a tunnel to carry tcp', () => {
    expect(tunnelKindsRule(withEntry(replaced({ type: 'tunnel', kinds: ['tcp', 'udp'] })))).toEqual([])
    expect(tunnelKindsRule(withEntry(replaced({ type: 'tunnel', kinds: ['udp'] })))).toEqual(bad(words.tunnelNeedsTcp(AT)))
  })

  it('is the rule typeRules runs for a tunnel, and the namespaces and codes rules for a name resolver', () => {
    expect(typeRules(withEntry(replaced({ type: 'tunnel', kinds: ['udp'] })))).toEqual(bad(words.tunnelNeedsTcp(AT)))
    expect(typeRules(withEntry((entry) => { entry['namespaces'] = ['.test']; entry['codes'] = ['BTC_0_1'] }))).toHaveLength(2)
    expect(typeRules(withEntry(replaced({ type: 'dashboard' })))).toEqual([])
  })
})

describe('entryShapeRule and typeOf', () => {
  it('reports a type of no Orivon, a type of another Orivon and a type that is not text, and leaves the rest of the entry alone', () => {
    const ctx = context(withRoot(() => undefined).manifest, {}, { target: TABLE[0] as typeof REAL })
    const named = (type: unknown): ReturnType<typeof typeOf> => typeOf(ctx, AT, { type })
    expect(named('name-resolution')).toEqual({ type: 'name-resolution', found: [] })
    expect(named('telepathy').found).toEqual(bad(words.typeUnknownEverywhere(AT, 'telepathy', [...REAL.integrationTypes])))
    expect(named(3).found).toEqual(bad(words.typeMissing(AT, 3)))
    const old = olderEntry()
    old.integrationTypes = old.integrationTypes.filter((type) => type !== 'protocol')
    expect(typeOf(context(ctx.manifest, {}, { target: old, table: [old, REAL] }), AT, { type: 'protocol' }).found).toEqual(bad(words.typeUnknownToTarget(AT, 'protocol', nameOf(old))))
  })

  it('refuses a field nobody knows and warns of one only another Orivon knows', () => {
    const entry = { type: 'protocol', id: 'p', name: 'P', schemes: ['web3'], loadingScreen: { title: 'T' }, colour: 'red' }
    const newer = entryShapeRule(entryOf(withRoot((manifest) => { manifest['integrations'] = [entry] })))
    expect(newer).toEqual(bad(words.unknownField(AT, 'colour')))
    const old = olderEntry()
    const found = entryShapeRule(entryOf(withRoot((manifest) => { manifest['integrations'] = [entry] }, {}, { target: old, table: [old, REAL] })))
    expect(found).toEqual([warning(MANIFEST_PATH, words.fieldNewerThanTarget(AT, 'loadingScreen', nameOf(old))), problem(MANIFEST_PATH, words.unknownField(AT, 'colour'))])
  })

  it('names a missing required member and a word outside the list of its member', () => {
    expect(entryShapeRule(withEntry((entry) => { delete entry['namespaces'] }))).toEqual(bad(words.required(`${AT}.namespaces`)))
    expect(entryShapeRule(withEntry((entry) => { entry['hosting'] = 'cloud' }))).toEqual(bad(words.mustBeOneOf(`${AT}.hosting`, ['page', 'component', 'data'], 'cloud')))
    expect(entryShapeRule(withEntry(replaced({ type: 'tunnel', kinds: ['tcp', 'sctp'] })))).toEqual(bad(words.mustBeOneOf(`${AT}.kinds[1]`, ['tcp', 'udp'], 'sctp')))
  })
})

describe('hostingRule and codesKnownRule', () => {
  it('refuses a hosting the target does not run for the type, by what is declared or by default', () => {
    const hostingFindings = (fields: Record<string, unknown>): ReturnType<typeof hostingRule> => hostingRule(withEntry(replaced(fields)))
    expect(hostingFindings({ type: 'protocol', schemes: ['web3'], hosting: 'data' })).toEqual(bad(words.hostingNotRun(AT, 'protocol', 'data', ['page', 'component'], nameOf(REAL))))
    expect(hostingFindings({ type: 'web3-score', address: 'x.eth', hosting: 'page' })).toEqual(bad(words.hostingNotRun(AT, 'web3-score', 'page', ['data'], nameOf(REAL))))
    expect(hostingFindings({ type: 'protocol', schemes: ['web3'] })).toEqual([])
    expect(hostingFindings({ type: 'data-gathering', records: ['arw'], entry: 'g.html' })).toEqual([])
    expect(hostingFindings({ type: 'data-gathering', records: ['arw'] })).toEqual(bad(words.hostingNotRun(AT, 'data-gathering', 'data', ['page'], nameOf(REAL))))
    expect(hostingFindings({ type: 'extension', crx: 'e.crx', hash: '0'.repeat(64) })).toEqual([])
  })

  it('refuses a code Orivon ships that the target lacks, unless the manifest defines it', () => {
    const old = olderEntry()
    const options = { target: old, table: [old, REAL] }
    const uses = (code: string): ReturnType<typeof codesKnownRule> => codesKnownRule(withEntry((entry) => { entry['uses'] = [{ code, why: 'x' }] }, {}, options))
    expect(uses('LLM_0_1')).toEqual(bad(words.codeUnknownToTarget(`${AT}.uses[0].code`, 'LLM_0_1', nameOf(old))))
    expect(uses('IPFS_0_1')).toEqual([])
    expect(uses('NOPE_0_1')).toEqual([])
    expect(codesKnownRule(withEntry((entry) => { entry['codes'] = ['LLM_0_1'] }, {}, options))).toEqual(bad(words.codeUnknownToTarget(`${AT}.codes[0]`, 'LLM_0_1', nameOf(old))))
  })

  it('runs both from compatRules', () => {
    expect(compatRules(withEntry(replaced({ type: 'protocol', schemes: ['web3'], hosting: 'data', uses: [{ code: 'IPFS_0_1', why: 'x' }] })))).toHaveLength(1)
  })
})

describe('standardModuleRule', () => {
  const CODE = 'PRICE_0_1@acme.eth'
  const base = OFFICIAL_MODULES.find((module) => module.code === 'BTC_PRICE_0_1') as unknown as Record<string, unknown>
  const moduleOf = (code: string): string => JSON.stringify({ ...base, code })
  const findings = (files: Record<string, string>, declared: Record<string, unknown> = {}): ReturnType<typeof standardModuleRule> =>
    typeRules(withEntry(replaced({ type: 'standard', code: CODE, module: 'price.json', hash: '0'.repeat(64), ...declared }), files))

  it('takes a module of the code its entry declares', () => {
    expect(findings({ 'price.json': moduleOf(CODE) })).toEqual([])
  })

  it('refuses a module of another code, in the words the browser refuses it with', () => {
    expect(findings({ 'price.json': moduleOf('PRICE_0_1@other.eth') })).toEqual(bad(words.standardModuleRefused(AT, 'price.json defines PRICE_0_1@other.eth, and the site declared PRICE_0_1@acme.eth.')))
    expect(words.standardModuleRefused(AT, 'price.json defines A, and the site declared B.')).toBe('integrations[0]: price.json defines A, and the site declared B.')
  })

  it('refuses a module that is no standard, naming the first reason', () => {
    const found = findings({ 'price.json': '{"format": "nonsense"}' })
    expect(found).toHaveLength(1)
    expect(found[0]?.what).toMatch(/^integrations\[0\]: price\.json is not a valid standard: /)
    expect(findings({ 'price.json': 'not json' })[0]?.what).toMatch(/price\.json is not a valid standard: /)
  })

  it('leaves a file that is not there to the checks of the path, and does not read an entry of another type', () => {
    expect(findings({})).toEqual([])
    expect(typeRules(withEntry((entry) => { entry['module'] = 'price.json' }, { 'price.json': '{}' }))).toEqual([])
  })
})
