// What the sync tool copies from Orivon, from the Orivon Store site and from the documentation, and where
// each file lands. One entry per source; a file Orivon has and this repository does not take
// is listed in NOT_SYNCED with the reason.

import { posix } from 'node:path'
import { shortSha } from './source-file.ts'

export type TransformName = 'tsSpecifiers' | 'jsonAttributes' | 'contractsPackage' | 'standardCodeSibling' | 'policySibling'

/** The checkout an entry is read from: Orivon's, the Store site's, or the documentation's. */
export type SyncSource = 'orivon' | 'store' | 'docs'

export interface SyncEntry {
  /** The checkout `from` is a path in; Orivon's when absent. */
  source?: SyncSource
  /** A path in the checkout of the entry's source. The last segment may hold `*`; it then matches the files directly in that directory. */
  from: string
  /** A directory (ends with `/`) that receives each match under its own name, or, for a plain `from`, the file path it lands on. */
  to: string
  transforms: readonly TransformName[]
  /** The workspace directory under `packages/` the files belong to. Defaults to the one `to` is inside. */
  package?: string
  /**
   * The file is kept only as the input of a generator, so the generated file can be rebuilt with no Orivon checkout. It
   * lands in a directory named for the short commit under `to` (a directory), belongs to no package and is not read
   * for purity: it is Orivon's source as it is, never run here.
   */
  recordedInput?: true
}

/** Where the Store site's listing reader lands: plain JavaScript that imports only its siblings. */
export const STORE_READER_DIR = 'packages/sdk/src/synced-store/'

/** Where the documentation pages land, under the paths they have in the docs checkout so that a page's own imports hold: the tests of `docs-pages-*` read them. */
export const DOCS_DIR = 'packages/sdk/tests/synced-docs/'

/** The pages of the build section of the documentation, and the three example files they import. */
const DOCS_PAGES = ['web3sites', 'frameworks', 'orivon-functions', 'port-an-app', 'supported-functions', 'supported-wasix-functions']
const DOCS_EXAMPLES = ['first-app', 'node-modules', 'electron-modules']

/** Where the generators' recorded Orivon sources land, one directory per synced commit. */
export const COMPAT_INPUTS_DIR = 'scripts/sync/compat-inputs/'

// The module specifiers are rewritten while they still read `.js`, so the two package-level transforms run before
// `tsSpecifiers`, which would turn `'../contracts/index.js'` into a path outside this package.
const STANDARDS_SOURCE = ['contractsPackage', 'standardCodeSibling', 'tsSpecifiers', 'jsonAttributes'] as const

function standardsFile (from: string, to: string): SyncEntry {
  return { from: `src/standards/${from}`, to: `packages/standards/src/${to}`, transforms: STANDARDS_SOURCE }
}

/** The browser's own bundle hash and the files it imports: `orivon-sdk hash` and `pack` compute with these, never with a second implementation. */
const BUNDLE_HASH_CLOSURE = ['bundle-hash', 'canonical-path', 'windows-device-names', 'bytes', 'errors']

/**
 * The browser's own answer to which file a request path names, and the files it imports (the pin's record, the origin that
 * reads, the address ranges that tell a loopback one): `orivon-sdk preview` answers a path with these, never with a second copy
 * of the rules. `path` is the one that lives outside the policy folder; its imports become siblings.
 */
const PATH_DECISION_CLOSURE = ['pin', 'origin', 'own-property', 'address', 'address-ranges', 'address-parse', 'canonical-host', 'extension-id']

/** The Store site's own reader of a listing and the two files it imports: `orivon-sdk listing` checks a draft with these, never with a second reader. */
const STORE_READER = ['listing-schema', 'rules', 'address']

export const MANIFEST: readonly SyncEntry[] = [
  { from: 'src/contracts/*.ts', to: 'packages/contracts/src/', transforms: ['tsSpecifiers'] },
  { from: 'test/app-behaviours/contracts-surface.txt', to: 'packages/contracts/surface.txt', transforms: [] },
  { from: 'resources/wit/orivon-integration.wit', to: 'packages/contracts/wit/orivon-integration.wit', transforms: [] },
  ...['module-format', 'type-spec', 'floors', 'call-shape', 'conformance', 'canonical-json', 'validate-module', 'validate-support',
    'validate-decoder', 'validate-meter', 'wasm-limits', 'registry', 'meter', 'validate-confirm'].map((name) => standardsFile(`${name}.ts`, '')),
  standardsFile('decoders/hidden-characters.ts', 'decoders/'),
  { from: 'src/broker/policy/standard-code.ts', to: 'packages/standards/src/standard-code.ts', transforms: STANDARDS_SOURCE },
  { from: 'src/standards/official/*.json', to: 'packages/standards/src/official/', transforms: [] },
  standardsFile('official/index.ts', 'official/'),
  ...BUNDLE_HASH_CLOSURE.map((name): SyncEntry => ({ from: `src/broker/policy/${name}.ts`, to: 'packages/sdk/src/synced/', transforms: ['contractsPackage', 'tsSpecifiers'] })),
  ...PATH_DECISION_CLOSURE.map((name): SyncEntry => ({ from: `src/broker/policy/${name}.ts`, to: 'packages/sdk/src/synced/', transforms: ['contractsPackage', 'tsSpecifiers'] })),
  { from: 'src/loader/serve/path.ts', to: 'packages/sdk/src/synced/', transforms: ['contractsPackage', 'policySibling', 'tsSpecifiers'] },
  { from: 'src/loader/serve/content-type.ts', to: 'packages/sdk/src/synced/', transforms: ['contractsPackage', 'tsSpecifiers'] },
  { from: 'src/main/integrations/install-plan.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/integrations.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/protocols/reserved-names.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/protocols/iso-3166-codes.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/manifest.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/capabilities.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/media.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/devices.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/embed.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/web.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/resources.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/presence-capabilities.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/browser-reads.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/main/integrations/reach-tables.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/protocols/protocol.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/integrations/reserved.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/support.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/integration-types.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/integration-values.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/manifest/integration-capabilities.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/broker/policy/pin.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/integrations/catalogue-feed.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/main/integrations/provider-checks.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/main/integrations/run-refusals.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/main/browsing/score-provider-client.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/trust/score-provider.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/integrations/unpacked-origin.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/main/integration-host/channel-failure-log.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/loader/serve/csp.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  { from: 'src/broker/policy/reserved-ports.ts', to: COMPAT_INPUTS_DIR, transforms: [], recordedInput: true },
  ...STORE_READER.map((name): SyncEntry => ({ source: 'store', from: `apps/store/site/${name}.js`, to: STORE_READER_DIR, transforms: [] })),
  ...DOCS_PAGES.map((name): SyncEntry => ({ source: 'docs', from: `docs/build/${name}.mdx`, to: `${DOCS_DIR}docs/build/`, transforms: [] })),
  ...DOCS_EXAMPLES.map((name): SyncEntry => ({ source: 'docs', from: `docs/build/_examples/${name}.mdx`, to: `${DOCS_DIR}docs/build/_examples/`, transforms: [] })),
  { source: 'docs', from: 'src/components/NodeSupport/data.js', to: `${DOCS_DIR}src/components/NodeSupport/`, transforms: [] }
]

/** The entries of `manifest` read from `source`. */
export function entriesOf (manifest: readonly SyncEntry[], source: SyncSource): SyncEntry[] {
  return manifest.filter((entry) => (entry.source ?? 'orivon') === source)
}

const REACHES_STATE = 'reaches broker or protocols state'
const NOT_NEEDED = 'not used by the conformance runner, the validator or the registry'

/** Orivon files next to the synced ones that this repository leaves alone, each with why. */
export const NOT_SYNCED: readonly { path: string, why: string }[] = [
  { path: 'src/standards/risk-table.ts', why: REACHES_STATE },
  { path: 'src/standards/call-context.ts', why: REACHES_STATE },
  { path: 'src/standards/record-identity.ts', why: REACHES_STATE },
  { path: 'src/standards/record-types/', why: REACHES_STATE },
  { path: 'src/standards/schemes/', why: REACHES_STATE },
  { path: 'src/standards/agent-modes.ts', why: REACHES_STATE },
  { path: 'src/standards/call-view.ts', why: NOT_NEEDED },
  { path: 'src/standards/call-words.ts', why: NOT_NEEDED },
  { path: 'src/standards/module-diff.ts', why: NOT_NEEDED },
  { path: 'src/standards/record-type.ts', why: NOT_NEEDED },
  { path: 'src/standards/decoders/call-payloads.ts', why: NOT_NEEDED },
  { path: 'src/standards/decoders/ipfs-store.ts', why: NOT_NEEDED },
  { path: 'src/standards/decoders/swarm-publish.ts', why: NOT_NEEDED },
  { path: 'src/standards/decoders/types.ts', why: NOT_NEEDED }
]

export function isGlob (from: string): boolean {
  return from.split('/').pop()?.includes('*') ?? false
}

export function isDirectoryTarget (to: string): boolean {
  return to.endsWith('/')
}

/** The pattern a glob entry's last segment stands for, matched against the names of the files directly in its directory. */
export function globPattern (from: string): RegExp {
  const escaped = posix.basename(from).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
  return new RegExp(`^${escaped}$`)
}

/** Where a plain (not glob) entry lands; a recorded input lands in a directory named for the commit. */
export function plainTarget (entry: SyncEntry, commit: string): string {
  const name = posix.basename(entry.from)
  if (entry.recordedInput === true) return `${entry.to}${shortSha(commit)}/${name}`
  return isDirectoryTarget(entry.to) ? `${entry.to}${name}` : entry.to
}

/** The paths the manifest yields without reading Orivon: the target of each plain entry, for a sync of `commit`. */
export function plainTargets (commit: string, manifest: readonly SyncEntry[] = MANIFEST): string[] {
  return manifest.filter((entry) => !isGlob(entry.from)).map((entry) => plainTarget(entry, commit)).sort()
}

function yields (entry: SyncEntry, path: string, commit: string | undefined): boolean {
  if (isGlob(entry.from)) return `${posix.dirname(path)}/` === entry.to && globPattern(entry.from).test(posix.basename(path))
  if (commit !== undefined) return plainTarget(entry, commit) === path
  if (entry.recordedInput !== true) return plainTarget(entry, '') === path
  const name = posix.basename(entry.from)
  return path.startsWith(entry.to) && /^[0-9a-f]{9}$/.test(posix.dirname(path.slice(entry.to.length))) && posix.basename(path) === name
}

/**
 * Whether the manifest yields `path`: it is the target of a plain entry, or a file a glob entry would put in its
 * directory. Without a `commit`, a recorded input of any commit counts. The one function every guard asks, so that
 * what one calls a synced file the others call so too.
 */
export function manifestYields (path: string, commit?: string, manifest: readonly SyncEntry[] = MANIFEST): boolean {
  return manifest.some((entry) => yields(entry, path, commit))
}

/** The workspace directory name an entry belongs to, or undefined when neither `package` nor `to` names one. */
export function packageOf (entry: Pick<SyncEntry, 'to' | 'package'>): string | undefined {
  return entry.package ?? /^packages\/([^/]+)\//.exec(entry.to)?.[1]
}

/** The package a repository path is inside, as `packages/<name>/` gives it. */
export function packageOfPath (path: string): string | undefined {
  return /^packages\/([^/]+)\//.exec(path)?.[1]
}

/** The directories the tool owns outright: every file in one is a copy, and a file nobody recorded is a hand edit. */
export function syncedDirectories (manifest: readonly SyncEntry[] = MANIFEST): string[] {
  const directories = manifest.filter((entry) => isDirectoryTarget(entry.to)).map((entry) => entry.to)
  return [...new Set(directories)].sort()
}

/** What is wrong with the manifest's own shape, one sentence each; empty when it can be run. */
export function manifestProblems (manifest: readonly SyncEntry[] = MANIFEST): string[] {
  const problems: string[] = []
  for (const entry of manifest) {
    const where = `entry "${entry.from}"`
    if (isGlob(entry.from) && !isDirectoryTarget(entry.to)) problems.push(`${where}: a glob needs a directory \`to\` (ending with "/")`)
    if (entry.from.includes('..') || entry.to.includes('..') || entry.from.startsWith('/') || entry.to.startsWith('/')) {
      problems.push(`${where}: paths are relative and stay inside their tree`)
    }
    if (entry.recordedInput === true) {
      if (isGlob(entry.from) || !isDirectoryTarget(entry.to)) problems.push(`${where}: a recorded input is one file and needs a directory \`to\``)
    } else if (packageOf(entry) === undefined) {
      problems.push(`${where}: \`to\` is outside packages/ and names no \`package\``)
    }
  }
  return problems
}
