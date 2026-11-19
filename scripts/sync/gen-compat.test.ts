import { describe, expect, it } from 'vitest'
import { compatEntry, generateCompat, parseCompat, serializeCompat, withEntry } from './gen-compat.ts'
import type { CompatEntry, CompatInputs } from './gen-compat.ts'
import { INSTALL_PLAN, MANIFEST_LOADER, MANIFEST_PARSER, MAX_BUNDLE_ENTRIES, MAX_MANIFEST_BYTES, RESERVED_NAMES, ISO_CODES, ISO_LABELS, orivonTree } from './orivon-fixture.ts'
import { applyTransforms } from './transform.ts'
import { SyncError } from './sync-error.ts'

const tree = orivonTree()
const COMMIT = 'c'.repeat(40)

const INPUTS: CompatInputs = {
  commit: COMMIT,
  orivonVersion: '1.2.3',
  published: true,
  syncedAt: '2026-05-05T00:00:00.000Z',
  contracts: ['integrations.ts', 'integration-protocols.ts', 'standards.ts', 'manifest.ts'].map((name) => ({
    path: `packages/contracts/src/${name}`,
    text: applyTransforms(tree[`src/contracts/${name}`] as string, ['tsSpecifiers'], { from: `src/contracts/${name}`, to: `packages/contracts/src/${name}` })
  })),
  installPlan: INSTALL_PLAN,
  manifestLoader: MANIFEST_LOADER,
  reservedNames: RESERVED_NAMES,
  isoCodes: ISO_CODES,
  manifestParser: MANIFEST_PARSER,
  canonicalPath: tree['src/broker/policy/canonical-path.ts'] as string,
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
    expect(Object.keys(entry)).toEqual(['commit', 'orivonVersion', 'published', 'syncedAt', 'runnable', 'defaultHosting', 'integrationTypes', 'officialCodes', 'limits', 'integrationShape', 'manifestShape', 'reservedTopLevelDomains', 'reservedTwoLetterLabels', 'reservedSchemes', 'reservedSchemePrefixes', 'developerMode'])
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
