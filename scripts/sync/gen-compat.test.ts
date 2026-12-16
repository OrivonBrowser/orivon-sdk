import { describe, expect, it } from 'vitest'
import { compatEntry, generateCompat, parseCompat, serializeCompat, withEntry } from './gen-compat.ts'
import type { CompatEntry, CompatInputs } from './gen-compat.ts'
import { CATALOGUE_FEED_SOURCE, INTEGRATION_CAPABILITIES_SOURCE, ENGINE_RULE_SOURCE, HTTPS_URL_SOURCE, INSTALL_PLAN, INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, MANIFEST_LOADER, MANIFEST_PARSER, MAX_BUNDLE_ENTRIES, MAX_MANIFEST_BYTES, PIN_SOURCE, PROTOCOL_SOURCE, PROVIDER_CHECKS_SOURCE, PUBLIC_SUFFIX_VERSION, REACH_TABLES, RESERVED_NAMES, RUN_REFUSALS_SOURCE, SCORE_CLIENT_SOURCE, SCORE_PROVIDER_SOURCE, UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE, CSP_SOURCE, RESERVED_PORTS_SOURCE, ISO_CODES, ISO_LABELS, UNSAFE_PATTERN, FIXTURE_CAPABILITIES_SHAPE, orivonTree } from './orivon-fixture.ts'
import { CAPABILITY_SOURCES } from './compat-capabilities.ts'
import { applyTransforms } from './transform.ts'
import { SyncError } from './sync-error.ts'

const tree = orivonTree()
const COMMIT = 'c'.repeat(40)

const INPUTS: CompatInputs = {
  commit: COMMIT,
  orivonVersion: '1.2.3',
  published: true,
  syncedAt: '2026-05-05T00:00:00.000Z',
  contracts: ['integrations.ts', 'integration-protocols.ts', 'integration-search.ts', 'standards.ts', 'manifest.ts', 'devices.ts', 'embed.ts'].map((name) => ({
    path: `packages/contracts/src/${name}`,
    text: applyTransforms(tree[`src/contracts/${name}`] as string, ['tsSpecifiers'], { from: `src/contracts/${name}`, to: `packages/contracts/src/${name}` })
  })),
  installPlan: INSTALL_PLAN,
  manifestLoader: MANIFEST_LOADER,
  reservedNames: RESERVED_NAMES,
  isoCodes: ISO_CODES,
  manifestParser: MANIFEST_PARSER,
  capabilitySources: Object.fromEntries(CAPABILITY_SOURCES.map((path) => [path, tree[path] as string])),
  canonicalPath: tree['src/broker/policy/canonical-path.ts'] as string,
  reachTables: REACH_TABLES,
  protocolSource: PROTOCOL_SOURCE,
  engineRuleSource: ENGINE_RULE_SOURCE,
  httpsUrlSource: HTTPS_URL_SOURCE,
  integrationTypesSource: INTEGRATION_TYPES_SOURCE,
  integrationValuesSource: INTEGRATION_VALUES_SOURCE,
  integrationCapabilitiesSource: INTEGRATION_CAPABILITIES_SOURCE,
  pinSource: PIN_SOURCE,
  catalogueFeedSource: CATALOGUE_FEED_SOURCE,
  providerChecksSource: PROVIDER_CHECKS_SOURCE,
  runRefusalsSource: RUN_REFUSALS_SOURCE,
  scoreClientSource: SCORE_CLIENT_SOURCE,
  scoreProviderSource: SCORE_PROVIDER_SOURCE,
  unpackedOriginSource: UNPACKED_ORIGIN_SOURCE,
  failureLogSource: FAILURE_LOG_SOURCE,
  cspSource: CSP_SOURCE,
  reservedPortsSource: RESERVED_PORTS_SOURCE,
  publicSuffixVersion: PUBLIC_SUFFIX_VERSION,
  developerMode: false,
  officialCodes: ['NAMES_0_1', 'ASK_0_1']
}

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

describe('compatEntry', () => {
  const entry = compatEntry(INPUTS)

  it('holds the commit, the version, whether it is published and the time as given, in the order a reader looks for them', () => {
    expect(Object.keys(entry)).toEqual(['commit', 'orivonVersion', 'published', 'syncedAt', 'runnable', 'defaultHosting', 'integrationTypes', 'officialCodes', 'limits', 'integrationShape', 'manifestShape', 'capabilitiesShape', 'integrationCapabilitiesRule', 'netNeedShape', 'reservedTopLevelDomains', 'reservedTwoLetterLabels', 'reservedSchemes', 'reservedSchemePrefixes', 'reachClass', 'namespaceLabelPattern', 'unsafeTextPattern', 'httpsUrlRule', 'searchUrlRule', 'endpointOriginRule', 'supportIssuesRule', 'addressRule', 'feedRule', 'scoreFilesRule', 'unpackedHostRule', 'pagePolicy', 'reservedPorts', 'publicSuffixList', 'developerMode'])
    expect(entry).toMatchObject({ commit: COMMIT, orivonVersion: '1.2.3', published: true, syncedAt: '2026-05-05T00:00:00.000Z' })
    expect(compatEntry({ ...INPUTS, orivonVersion: null, published: false })).toMatchObject({ orivonVersion: null, published: false })
  })

  it('says which hostings each type runs, with an empty list for a type the build does not run', () => {
    expect(entry.runnable).toEqual({
      'name-resolution': ['page', 'component'],
      tunnel: [],
      extension: ['none'],
      'data-gathering': ['page'],
      protocol: ['page', 'component']
    })
  })

  it('says how each type is hosted by default: a data gatherer by what it gives to run, an extension not at all, the rest as the switch says', () => {
    expect(entry.defaultHosting).toEqual({
      'name-resolution': 'page',
      tunnel: 'component',
      extension: null,
      'data-gathering': 'data-when-no-entry-or-module',
      protocol: 'component'
    })
  })

  it('lists the types, the official codes sorted, the limits and the shapes', () => {
    expect(entry.integrationTypes).toEqual(['name-resolution', 'tunnel', 'extension', 'data-gathering', 'protocol'])
    expect(entry.officialCodes).toEqual(['ASK_0_1', 'NAMES_0_1'])
    expect(entry.limits.integration).toEqual({ declarations: 16, nameLength: 60, iconBytes: 65536 })
    expect(entry.limits.manifestBytes).toBe(MAX_MANIFEST_BYTES)
    expect(entry.integrationShape.types['tunnel']?.find((property) => property.name === 'kinds')?.values).toEqual(['tcp', 'udp'])
  })

  it('lists the members of the manifest, the reserved top-level domains and the reserved schemes the sources hold', () => {
    expect(entry.manifestShape.root.map((property) => [property.name, property.required])).toEqual([
      ['orivonApiVersion', true], ['id', true], ['name', true], ['version', true], ['entry', true], ['assets', false], ['capabilities', true],
      ['consentGranularity', false], ['crossOriginIsolated', false]
    ])
    expect(entry.manifestShape.root.find((property) => property.name === 'consentGranularity')?.values).toEqual(['all-or-nothing', 'per-capability'])
    expect(entry.reservedTopLevelDomains).toEqual(['alt', 'lan', 'local', 'orivon', 'test'])
    expect(entry.reservedTwoLetterLabels).toEqual(ISO_LABELS)
    expect(entry.reservedSchemes).toEqual(['file', 'http', 'https'])
    expect(entry.reservedSchemePrefixes).toEqual(['chrome-', 'orivon'])
  })

  it('lists the keys the manifest reader accepts at each level of capabilities, and stops when a list it reads has moved', () => {
    expect(entry.capabilitiesShape).toEqual(FIXTURE_CAPABILITIES_SHAPE)
    const sources = { ...INPUTS.capabilitySources, [CAPABILITY_SOURCES[0]]: (INPUTS.capabilitySources[CAPABILITY_SOURCES[0]] as string).replace('const NET_KEYS', 'const NETWORK_KEYS') }
    expect(failureOf(() => compatEntry({ ...INPUTS, capabilitySources: sources }))).toContain('capabilities.ts: declares NETWORK_KEYS')
  })

  it('records the script sources a registered site\'s pages are served with, and stops when the file that holds them moves', () => {
    expect(entry.pagePolicy).toEqual({ scriptSources: ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"] })
    expect(failureOf(() => compatEntry({ ...INPUTS, cspSource: CSP_SOURCE.replaceAll('SCRIPT_SOURCES', 'SCRIPT_HOSTS') }))).toContain('csp.ts: has no `const SCRIPT_SOURCES`')
  })

  it('records the ports a pattern reaches only by writing the port as one number, and stops when the file that holds them moves', () => {
    expect(entry.reservedPorts).toEqual([23, 25, 53, 139, 445, 465, 587, 3389, 6667, 6697])
    expect(failureOf(() => compatEntry({ ...INPUTS, reservedPortsSource: RESERVED_PORTS_SOURCE.replaceAll('RESERVED_PORTS', 'CLOSED_PORTS') }))).toContain('reserved-ports.ts: has no `const RESERVED_PORTS`')
  })

  it('records the manifest size limit from the parser and the bundle limit of the synced browser file, and whether Developer mode is there', () => {
    expect(MAX_BUNDLE_ENTRIES).toBe(4096)
    const wider = (tree['src/broker/policy/canonical-path.ts'] as string).replace('4096', '8192')
    expect(compatEntry({ ...INPUTS, canonicalPath: wider }).limits.manifestBytes).toBe((8192 - 2) * 64 + 16 * 1024)
    expect(entry.developerMode).toBe(false)
    expect(compatEntry({ ...INPUTS, developerMode: true }).developerMode).toBe(true)
  })

  it('stops, naming the source, when the manifest parser or the synced browser file takes a shape the generator does not read', () => {
    expect(failureOf(() => compatEntry({ ...INPUTS, manifestParser: MANIFEST_PARSER.replace('MAX_ASSETS * ASSET_LINE_BYTES', 'Math.floor(MAX_ASSETS) * ASSET_LINE_BYTES') }))).toContain('manifest.ts: MAX_MANIFEST_BYTES is not arithmetic on number literals and constants')
    expect(failureOf(() => compatEntry({ ...INPUTS, canonicalPath: 'export const OTHER = 1\n' }))).toContain('canonical-path.ts: has no `const MAX_BUNDLE_ENTRIES`')
  })

  it('lists the members of a server a protocol reaches, each with whether it is required', () => {
    expect(entry.netNeedShape).toEqual([{ name: 'server', required: true }, { name: 'optional', required: false }, { name: 'why', required: true }])
    expect(entry.integrationShape.types['protocol']?.find((property) => property.name === 'net')).toEqual({ name: 'net', required: false })
  })

  it('leaves netNeedShape out for an Orivon whose protocol declares no net', () => {
    const contracts = INPUTS.contracts.map((file) => (file.path.endsWith('integration-protocols.ts')
      ? { ...file, text: file.text.replace(/export interface IntegrationNet \{[^}]*\}\n\n/, '').replace("  readonly net?: 'any' | readonly IntegrationNet[]\n", '') }
      : file))
    const without = compatEntry({ ...INPUTS, contracts })
    expect('netNeedShape' in without).toBe(false)
    expect(without.integrationShape.types['protocol']?.map((property) => property.name)).not.toContain('net')
  })

  it('says what each type can reach, from the browser\'s own table', () => {
    expect(entry.reachClass).toEqual({ 'name-resolution': 'logic', tunnel: 'egress', extension: 'open', 'data-gathering': 'egress', protocol: 'egress' })
  })

  it('records the pattern of a namespace label, the characters a text may not hold and the package that says which top-level domains DNS answers', () => {
    expect(entry.namespaceLabelPattern).toBe('^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$')
    expect(entry.unsafeTextPattern).toBe(UNSAFE_PATTERN)
    expect(entry.httpsUrlRule).toEqual({ maxLength: 2048 })
    expect(entry.searchUrlRule).toEqual({ placeholder: '%s', maxLength: 2048, scheme: '^[a-z][a-z0-9]{0,30}$', keyword: '^[A-Za-z0-9._-]+$' })
    expect(entry.endpointOriginRule).toEqual({ pattern: '^https:\\/\\/[^/?#]+\\/?$', records: ['ipfs', 'bzz'], localHosts: ['localhost', '127.0.0.1', '[::1]'] })
    expect(entry.supportIssuesRule).toBe(true)
    expect(entry.addressRule).toMatchObject({ cid: '^b[a-z2-7]{20,200}$', maxEthName: 253 })
    expect(entry.feedRule).toMatchObject({ format: 'orivon-catalogue/1', maxBytes: 1048576 })
    expect(entry.scoreFilesRule).toEqual({ folder: 'score', subjects: ['website', 'operation', 'integration'], hexChars: [1, 2], algorithm: 'sha256' })
    expect(entry.unpackedHostRule).toEqual({ protocol: 'https:', host: 'unpacked.invalid', slug: '^[a-z0-9](?:[a-z0-9-]{0,52}[a-z0-9])?-[0-9a-f]{8}$' })
    expect(entry.publicSuffixList).toEqual({ package: 'tldts', version: PUBLIC_SUFFIX_VERSION })
  })

  it('stops, naming the source, when the reach table names a type the contracts do not, or leaves one out', () => {
    expect(failureOf(() => compatEntry({ ...INPUTS, reachTables: REACH_TABLES.replace('tunnel:', 'telepathy:') }))).toContain('reach-tables.ts: REACH_CLASS_BY_TYPE names the type "telepathy", which INTEGRATION_TYPES does not list')
    expect(failureOf(() => compatEntry({ ...INPUTS, reachTables: REACH_TABLES.replace("  protocol: 'egress'\n", '') }))).toContain('REACH_CLASS_BY_TYPE does not name the type "protocol", which INTEGRATION_TYPES lists')
    expect(failureOf(() => compatEntry({ ...INPUTS, reachTables: REACH_TABLES.replace("'name-resolution': 'logic'", "'name-resolution': 'telepathic'") }))).toContain('is "telepathic", which is none of logic, egress, open')
  })

  it('stops, naming the source, when the label pattern, the unsafe characters or the engine rule take a shape the generator does not read', () => {
    expect(failureOf(() => compatEntry({ ...INPUTS, protocolSource: PROTOCOL_SOURCE.replace('/^[a-z]', '/[a-z]') }))).toContain('TOP_LEVEL_DOMAIN is not anchored at both ends')
    expect(failureOf(() => compatEntry({ ...INPUTS, protocolSource: 'export const OTHER = 1\n' }))).toContain('has no `const TOP_LEVEL_DOMAIN`')
    expect(failureOf(() => compatEntry({ ...INPUTS, manifestParser: MANIFEST_PARSER.replace(/export const UNSAFE_TEXT_CHARS.*\n/, '') }))).toContain('has no `const UNSAFE_TEXT_CHARS`')
    expect(failureOf(() => compatEntry({ ...INPUTS, engineRuleSource: ENGINE_RULE_SOURCE.replace('.isIcann === true', '.isIcann !== false') }))).toContain('isEngineFirstNamespace is no longer')
    expect(failureOf(() => compatEntry({ ...INPUTS, engineRuleSource: ENGINE_RULE_SOURCE.replace("import { parse } from 'tldts'\n", '') }))).toContain('no longer imports `parse` from exactly one package')
    expect(failureOf(() => compatEntry({ ...INPUTS, httpsUrlSource: HTTPS_URL_SOURCE.replace("url.protocol !== 'https:'", "url.protocol !== 'http:'") }))).toContain('httpsUrlRejection is no longer')
    expect(failureOf(() => compatEntry({ ...INPUTS, httpsUrlSource: HTTPS_URL_SOURCE.replace('const problem = httpsUrlRejection(issues)', 'const problem = null') }))).toContain('readSupport is no longer')
    expect(failureOf(() => compatEntry({ ...INPUTS, integrationTypesSource: INTEGRATION_TYPES_SOURCE.replace('.length !== 2', '.length !== 3') }))).toContain('searchUrlRejection is no longer')
    expect(failureOf(() => compatEntry({ ...INPUTS, integrationValuesSource: INTEGRATION_VALUES_SOURCE.replace('const problem = httpsUrlRejection(value)', 'const problem = null') }))).toContain('httpsUrl is no longer')
    expect(failureOf(() => compatEntry({ ...INPUTS, integrationTypesSource: INTEGRATION_TYPES_SOURCE.replace('!ORIGIN_ONLY.test(endpoint) ||', '') }))).toContain('is no longer')
  })

  it('stops, naming the source, when the ISO 3166 file takes a shape the generator does not read', () => {
    expect(failureOf(() => compatEntry({ ...INPUTS, isoCodes: ISO_CODES.replace('new Set([', 'makeSet([') }))).toContain('iso-3166-codes.ts: ISO_3166_CODES is no longer `new Set([...])`')
  })

  it('stops, naming the source, when the two Orivon files disagree with the contracts', () => {
    const unknownType = INSTALL_PLAN.replace('extension: [', 'telepathy: [')
    expect(failureOf(() => compatEntry({ ...INPUTS, installPlan: unknownType }))).toContain('install-plan.ts: RUNNABLE names the type "telepathy", which INTEGRATION_TYPES does not list')
    const unknownHosting = INSTALL_PLAN.replace("['page', 'component']", "['page', 'cloud']")
    expect(failureOf(() => compatEntry({ ...INPUTS, installPlan: unknownHosting }))).toContain('RUNNABLE.name-resolution lists "cloud", which IntegrationHosting does not name')
    const caseOfUnknown = MANIFEST_LOADER.replace("case 'tunnel'", "case 'telepathy'")
    expect(failureOf(() => compatEntry({ ...INPUTS, manifestLoader: caseOfUnknown }))).toContain('effectiveHosting has a case for "telepathy", which INTEGRATION_TYPES does not list')
    const returnsUnknown = MANIFEST_LOADER.replace("return 'component'", "return 'cloud'")
    expect(failureOf(() => compatEntry({ ...INPUTS, manifestLoader: returnsUnknown }))).toContain('effectiveHosting returns "cloud", which IntegrationHosting does not name')
    const defaultsUnknown = MANIFEST_LOADER.replace("default: return 'page'", "default: return 'cloud'")
    expect(failureOf(() => compatEntry({ ...INPUTS, manifestLoader: defaultsUnknown }))).toContain('effectiveHosting defaults to "cloud", which IntegrationHosting does not name')
  })
})

describe('withEntry', () => {
  const at = (commit: string, syncedAt: string, extra: Partial<CompatEntry> = {}): CompatEntry => ({ ...compatEntry(INPUTS), commit, syncedAt, ...extra })

  it('appends an entry for a new commit and keeps the others exactly as they were', () => {
    const first = at('1'.repeat(40), '2026-01-01T00:00:00.000Z', { orivonVersion: '0.1.0' })
    const added = withEntry([first], at('2'.repeat(40), '2026-02-01T00:00:00.000Z'))
    expect(added.map((entry) => entry.commit)).toEqual(['1'.repeat(40), '2'.repeat(40)])
    expect(added[0]).toBe(first)
  })

  it('replaces the entry of the same commit, in the place its time gives', () => {
    const entries = [at('1'.repeat(40), '2026-01-01T00:00:00.000Z'), at('2'.repeat(40), '2026-02-01T00:00:00.000Z')]
    const replaced = withEntry(entries, at('1'.repeat(40), '2026-03-01T00:00:00.000Z', { orivonVersion: '9.9.9' }))
    expect(replaced.map((entry) => [entry.commit.slice(0, 1), entry.orivonVersion])).toEqual([['2', '1.2.3'], ['1', '9.9.9']])
  })

  it('drops every unpublished entry when the new one is published, and keeps them while it is not', () => {
    const open = at('1'.repeat(40), '2026-01-01T00:00:00.000Z', { published: false })
    const public1 = at('2'.repeat(40), '2026-02-01T00:00:00.000Z')
    const ahead = at('3'.repeat(40), '2026-03-01T00:00:00.000Z', { published: false })
    expect(withEntry([open, public1], at('4'.repeat(40), '2026-04-01T00:00:00.000Z')).map((entry) => entry.commit.slice(0, 1))).toEqual(['2', '4'])
    expect(withEntry([open, public1], ahead).map((entry) => entry.commit.slice(0, 1))).toEqual(['1', '2', '3'])
  })

  it('orders by the time each was synced, and keeps the file order for equal times', () => {
    const late = at('3'.repeat(40), '2026-03-01T00:00:00.000Z')
    const early = at('1'.repeat(40), '2026-01-01T00:00:00.000Z')
    const tie = at('2'.repeat(40), '2026-03-01T00:00:00.000Z')
    expect(withEntry([late, early], tie).map((entry) => entry.commit.slice(0, 1))).toEqual(['1', '3', '2'])
  })
})

describe('generateCompat', () => {
  it('writes the same bytes for the same input, ending with a newline, and keeps earlier entries when run again', () => {
    const once = generateCompat(INPUTS, undefined)
    expect(generateCompat(INPUTS, undefined)).toBe(once)
    expect(once.endsWith('}\n')).toBe(true)
    expect(generateCompat(INPUTS, once)).toBe(once)
    const next = generateCompat({ ...INPUTS, commit: 'd'.repeat(40), syncedAt: '2026-06-06T00:00:00.000Z' }, once)
    expect(parseCompat(next).map((entry) => entry.commit)).toEqual([COMMIT, 'd'.repeat(40)])
    expect(next.startsWith(once.slice(0, once.indexOf('\n  ]')))).toBe(true)
  })

  it('round-trips through its own reader', () => {
    const entries = [compatEntry(INPUTS)]
    expect(parseCompat(serializeCompat(entries))).toEqual(entries)
  })

  it('reads an entry that does not say it is published as unpublished', () => {
    const { published: _published, ...old } = compatEntry(INPUTS)
    const [entry] = parseCompat(JSON.stringify({ entries: [old] }))
    expect(entry?.published).toBe(false)
  })

  it('refuses a file that is not what it writes, saying to restore it', () => {
    expect(failureOf(() => parseCompat('{'))).toContain('is not valid JSON: restore it from git')
    expect(failureOf(() => parseCompat('{ "entries": {} }'))).toContain('is not { "entries": [')
    expect(failureOf(() => parseCompat('{ "entries": [ 1 ] }'))).toContain('restore it from git')
    expect(failureOf(() => generateCompat(INPUTS, '[]'))).toContain('restore it from git')
  })
})
