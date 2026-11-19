import { describe, expect, it } from 'vitest'
import { COMPAT_INPUTS_DIR, MANIFEST, NOT_SYNCED, isGlob, manifestProblems, packageOf, packageOfPath, syncedDirectories } from './manifest.ts'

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
      ...['call-shape', 'canonical-json', 'conformance', 'floors', 'meter', 'module-format', 'registry', 'type-spec', 'validate-decoder', 'validate-meter',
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

  it('lists the five files of the browser\'s bundle hash for the command line, beside one another in its synced folder', () => {
    const bundle = MANIFEST.filter((entry) => entry.to.startsWith('packages/sdk/'))
    expect(bundle.map((entry) => entry.from)).toEqual(['bundle-hash', 'canonical-path', 'windows-device-names', 'bytes', 'errors'].map((name) => `src/broker/policy/${name}.ts`))
    for (const entry of bundle) expect(entry, entry.from).toMatchObject({ to: 'packages/sdk/src/synced/', transforms: ['contractsPackage', 'tsSpecifiers'] })
  })

  it('records the four sources the compatibility table is read from, per commit, outside any package', () => {
    const recorded = MANIFEST.filter((entry) => entry.recordedInput === true)
    expect(recorded.map((entry) => [entry.from, entry.to])).toEqual([
      ['src/main/integrations/install-plan.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/integrations.ts', COMPAT_INPUTS_DIR],
      ['src/protocols/reserved-names.ts', COMPAT_INPUTS_DIR],
      ['src/loader/manifest/manifest.ts', COMPAT_INPUTS_DIR]
    ])
    expect(recorded.map((entry) => packageOf(entry))).toEqual([undefined, undefined, undefined, undefined])
  })

  it('can be run, and owns the directories of the copies and of the recorded sources', () => {
    expect(manifestProblems(MANIFEST)).toEqual([])
    expect(syncedDirectories()).toEqual([
      'packages/contracts/src/',
      'packages/sdk/src/synced/',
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
