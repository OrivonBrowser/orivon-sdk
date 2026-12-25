import { describe, expect, it } from 'vitest'
import { CAPABILITY_SOURCES } from './compat-capabilities.ts'
import { COMPAT_INPUTS_DIR, DOCS_DIR, MANIFEST, NOT_SYNCED, STORE_READER_DIR, entriesOf, globPattern, isGlob, manifestProblems, manifestYields, packageOf, packageOfPath, plainTargets, syncedDirectories } from './manifest.ts'

describe('MANIFEST', () => {
  it('lists the contracts, their surface snapshot and the WIT file', () => {
    expect(MANIFEST.slice(0, 3).map((entry) => [entry.from, entry.to])).toEqual([
      ['src/contracts/*.ts', 'packages/contracts/src/'],
      ['test/app-behaviours/contracts-surface.txt', 'packages/contracts/surface.txt'],
      ['resources/wit/orivon-integration.wit', 'packages/contracts/wit/orivon-integration.wit']
    ])
  })

  it('lists the standards the conformance runner and the validator need, each with the package-level transforms before the specifier one', () => {
    const standards = MANIFEST.filter((entry) => entry.to.startsWith('packages/standards/'))
    expect(standards.map((entry) => entry.from).sort()).toEqual([
      'src/broker/policy/standard-code.ts',
      ...['call-shape', 'canonical-json', 'conformance', 'floors', 'meter', 'module-format', 'registry', 'type-spec', 'validate-confirm', 'validate-decoder', 'validate-meter',
        'validate-module', 'validate-support', 'wasm-limits'].map((name) => `src/standards/${name}.ts`),
      'src/standards/decoders/hidden-characters.ts',
      'src/standards/official/*.json',
      'src/standards/official/index.ts'
    ].sort())
    for (const entry of standards.filter((candidate) => candidate.from.endsWith('.ts'))) {
      expect(entry.transforms, entry.from).toEqual(['contractsPackage', 'standardCodeSibling', 'tsSpecifiers', 'jsonAttributes'])
    }
    expect(standards.find((entry) => entry.from === 'src/broker/policy/standard-code.ts')?.to).toBe('packages/standards/src/standard-code.ts')
    expect(standards.find((entry) => entry.from === 'src/standards/official/*.json')).toMatchObject({ to: 'packages/standards/src/official/', transforms: [] })
  })

  it('lists the files of the browser\'s bundle hash and of its path decision for the command line, beside one another in its synced folder', () => {
    const hash = ['bundle-hash', 'canonical-path', 'windows-device-names', 'bytes', 'errors'].map((name) => `src/broker/policy/${name}.ts`)
    const decision = ['pin', 'origin', 'own-property', 'address', 'address-ranges', 'address-parse', 'canonical-host', 'extension-id'].map((name) => `src/broker/policy/${name}.ts`)
    const bundle = MANIFEST.filter((entry) => entry.to === 'packages/sdk/src/synced/')
    expect(bundle.map((entry) => entry.from)).toEqual([...hash, ...decision, 'src/loader/serve/path.ts', 'src/loader/serve/content-type.ts'])
    for (const entry of bundle) {
      const expected = entry.from === 'src/loader/serve/path.ts' ? ['contractsPackage', 'policySibling', 'tsSpecifiers'] : ['contractsPackage', 'tsSpecifiers']
      expect(entry, entry.from).toMatchObject({ to: 'packages/sdk/src/synced/', transforms: expected })
    }
  })

  it('takes the Store site\'s reader of a listing and the two files it imports, unchanged, from the Store checkout', () => {
    const store = entriesOf(MANIFEST, 'store')
    expect(store.map((entry) => [entry.from, entry.to])).toEqual(['listing-schema', 'rules', 'address'].map((name) => [`apps/store/site/${name}.js`, STORE_READER_DIR]))
    for (const entry of store) expect(entry, entry.from).toMatchObject({ source: 'store', transforms: [] })
    expect(entriesOf(MANIFEST, 'orivon').some((entry) => entry.to === STORE_READER_DIR)).toBe(false)
    expect(entriesOf(MANIFEST, 'orivon').length + store.length + entriesOf(MANIFEST, 'docs').length).toBe(MANIFEST.length)
  })

  it('takes the five pages of the build section, the three example files they import and the support table, unchanged, from the docs checkout, under the paths they have there', () => {
    const docs = entriesOf(MANIFEST, 'docs')
    expect(docs.map((entry) => [entry.from, entry.to])).toEqual([
      ...['web3sites', 'frameworks', 'orivon-functions', 'port-an-app', 'supported-functions', 'supported-wasix-functions'].map((name) => [`docs/build/${name}.mdx`, `${DOCS_DIR}docs/build/`]),
      ...['first-app', 'node-modules', 'electron-modules'].map((name) => [`docs/build/_examples/${name}.mdx`, `${DOCS_DIR}docs/build/_examples/`]),
      ['src/components/NodeSupport/data.js', `${DOCS_DIR}src/components/NodeSupport/`]
    ])
    for (const entry of docs) expect(entry, entry.from).toMatchObject({ source: 'docs', transforms: [] })
    expect(DOCS_DIR).toBe('packages/sdk/tests/synced-docs/')
    expect(plainTargets('f'.repeat(40))).toContain(`${DOCS_DIR}docs/build/_examples/first-app.mdx`)
    expect(manifestYields(`${DOCS_DIR}src/components/NodeSupport/data.js`)).toBe(true)
  })

  it('records the thirty sources the compatibility table is read from, per commit, outside any package', () => {
    const recorded = MANIFEST.filter((entry) => entry.recordedInput === true)
    expect(recorded.map((entry) => [entry.from, entry.to])).toEqual([
      ['src/main/integrations/install-plan.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/integrations.ts', COMPAT_INPUTS_DIR],
      ['src/protocols/reserved-names.ts', COMPAT_INPUTS_DIR],
      ['src/protocols/iso-3166-codes.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/manifest.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/capabilities.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/media.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/devices.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/embed.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/web.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/resources.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/presence-capabilities.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/browser-reads.ts', COMPAT_INPUTS_DIR],
      ['src/main/integrations/reach-tables.ts', COMPAT_INPUTS_DIR],
      ['src/protocols/protocol.ts', COMPAT_INPUTS_DIR],
      ['src/integrations/reserved.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/support.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/integration-types.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/integration-values.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/integration-capabilities.ts', COMPAT_INPUTS_DIR],
      ['src/broker/policy/pin.ts', COMPAT_INPUTS_DIR],
      ['src/integrations/catalogue-feed.ts', COMPAT_INPUTS_DIR],
      ['src/main/integrations/provider-checks.ts', COMPAT_INPUTS_DIR],
      ['src/main/integrations/run-refusals.ts', COMPAT_INPUTS_DIR],
      ['src/main/browsing/score-provider-client.ts', COMPAT_INPUTS_DIR],
      ['src/trust/score-provider.ts', COMPAT_INPUTS_DIR],
      ['src/integrations/unpacked-origin.ts', COMPAT_INPUTS_DIR],
      ['src/main/integration-host/channel-failure-log.ts', COMPAT_INPUTS_DIR],
      ['src/loader/serve/csp.ts', COMPAT_INPUTS_DIR],
      ['src/broker/policy/reserved-ports.ts', COMPAT_INPUTS_DIR]
    ])
    expect(recorded.map((entry) => packageOf(entry))).toEqual(recorded.map(() => undefined))
  })

  it('records every file the capability key lists are read from', () => {
    const recorded = MANIFEST.filter((entry) => entry.recordedInput === true).map((entry) => entry.from)
    for (const path of CAPABILITY_SOURCES) expect(recorded, path).toContain(path)
  })

  it('can be run, and owns the directories of the copies and of the recorded sources', () => {
    expect(manifestProblems(MANIFEST)).toEqual([])
    expect(syncedDirectories()).toEqual([
      'packages/contracts/src/',
      'packages/sdk/src/synced-store/',
      'packages/sdk/src/synced/',
      'packages/sdk/tests/synced-docs/docs/build/',
      'packages/sdk/tests/synced-docs/docs/build/_examples/',
      'packages/sdk/tests/synced-docs/src/components/NodeSupport/',
      'packages/standards/src/',
      'packages/standards/src/decoders/',
      'packages/standards/src/official/',
      'scripts/sync/compat-inputs/'
    ])
  })
})

describe('NOT_SYNCED', () => {
  it('names the Orivon standards files left out because they reach broker or protocols state, and none the manifest copies', () => {
    const reaching = NOT_SYNCED.filter((entry) => entry.why === 'reaches broker or protocols state').map((entry) => entry.path)
    expect(reaching).toEqual([
      'src/standards/risk-table.ts', 'src/standards/call-context.ts', 'src/standards/record-identity.ts',
      'src/standards/record-types/', 'src/standards/schemes/', 'src/standards/agent-modes.ts'
    ])
    const copied = new Set(MANIFEST.map((entry) => entry.from))
    expect(NOT_SYNCED.filter((entry) => copied.has(entry.path))).toEqual([])
    expect(NOT_SYNCED.every((entry) => entry.why !== '')).toBe(true)
  })
})

describe('packageOf', () => {
  it('reads the workspace from the destination unless the entry names one', () => {
    expect(packageOf({ to: 'packages/contracts/src/' })).toBe('contracts')
    expect(packageOf({ to: 'elsewhere/', package: 'sdk' })).toBe('sdk')
    expect(packageOf({ to: 'elsewhere/' })).toBeUndefined()
    expect(packageOfPath('packages/standards/src/a.ts')).toBe('standards')
    expect(packageOfPath('scripts/a.ts')).toBeUndefined()
  })
})

describe('manifestProblems', () => {
  it('names a glob with a file destination, an escaping path and an entry in no package', () => {
    expect(isGlob('a/*.ts')).toBe(true)
    expect(isGlob('a/b.ts')).toBe(false)
    expect(manifestProblems([
      { from: 'a/*.ts', to: 'packages/x/a.ts', transforms: [] },
      { from: '../a.ts', to: 'packages/x/', transforms: [] },
      { from: 'b.ts', to: 'loose/b.ts', transforms: [] }
    ])).toEqual([
      'entry "a/*.ts": a glob needs a directory `to` (ending with "/")',
      'entry "../a.ts": paths are relative and stay inside their tree',
      'entry "b.ts": `to` is outside packages/ and names no `package`'
    ])
  })

  it('wants a recorded input to be one file going to a directory, and asks it for no package', () => {
    expect(manifestProblems([{ from: 'a/b.ts', to: 'records/', transforms: [], recordedInput: true }])).toEqual([])
    expect(manifestProblems([
      { from: 'a/*.ts', to: 'records/', transforms: [], recordedInput: true },
      { from: 'a/b.ts', to: 'records/b.ts', transforms: [], recordedInput: true }
    ])).toEqual([
      'entry "a/*.ts": a recorded input is one file and needs a directory `to`',
      'entry "a/b.ts": a recorded input is one file and needs a directory `to`'
    ])
  })
})

describe('manifestYields and plainTargets', () => {
  const COMMIT = 'abcdef0123456789abcdef0123456789abcdef01'

  it('turns a glob into a pattern on the names directly in its directory', () => {
    expect(globPattern('src/contracts/*.ts').test('index.ts')).toBe(true)
    expect(globPattern('src/contracts/*.ts').test('index.d.ts')).toBe(true)
    expect(globPattern('src/contracts/*.ts').test('indexXts')).toBe(false)
    expect(globPattern('a/*.json').test('x.json.bak')).toBe(false)
  })

  it('lists the target of each plain entry, a recorded input under the directory of the commit', () => {
    const targets = plainTargets(COMMIT)
    expect(targets).toContain('packages/contracts/surface.txt')
    expect(targets).toContain('packages/standards/src/registry.ts')
    expect(targets).toContain(`${COMPAT_INPUTS_DIR}abcdef012/install-plan.ts`)
    expect(targets.some((path) => path.includes('*'))).toBe(false)
    expect(targets).toEqual([...targets].sort())
  })

  it('yields the plain targets and what a glob would put in its directory, and nothing else', () => {
    expect(manifestYields('packages/contracts/surface.txt')).toBe(true)
    expect(manifestYields('packages/contracts/src/anything.ts')).toBe(true)
    expect(manifestYields('packages/standards/src/official/anything.json')).toBe(true)
    expect(manifestYields('packages/contracts/src/anything.json')).toBe(false)
    expect(manifestYields('packages/contracts/src/deep/anything.ts')).toBe(false)
    expect(manifestYields('packages/contracts/globals.d.ts')).toBe(false)
    expect(manifestYields('scripts/ok.ts')).toBe(false)
  })

  it('reads a recorded input as the file of one commit, or of any commit when none is asked', () => {
    expect(manifestYields(`${COMPAT_INPUTS_DIR}abcdef012/install-plan.ts`, COMMIT)).toBe(true)
    expect(manifestYields(`${COMPAT_INPUTS_DIR}000000000/install-plan.ts`, COMMIT)).toBe(false)
    expect(manifestYields(`${COMPAT_INPUTS_DIR}000000000/install-plan.ts`)).toBe(true)
    expect(manifestYields(`${COMPAT_INPUTS_DIR}abcdef012/other.ts`)).toBe(false)
    expect(manifestYields(`${COMPAT_INPUTS_DIR}not-a-sha/install-plan.ts`)).toBe(false)
    expect(manifestYields(`${COMPAT_INPUTS_DIR}install-plan.ts`)).toBe(false)
  })
})
