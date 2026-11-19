// A small Orivon of the shapes the sync reads, for the tests: the contracts, the
// three sources the compatibility table is read from, the standards the manifest
// lists, the files of the bundle hash and two official modules. Every path is Orivon's own.
// And a small Store site, of the three files the sync takes from it.
import type { StandardModule } from '../../packages/standards/src/module-format.ts'

export const MODULE_NAMES = {
  format: 'orivon-standard/1',
  code: 'NAMES_0_1',
  kind: 'name-resolution',
  title: 'Names',
  waitWords: 'your name resolver',
  description: 'Look up a name.',
  groups: { resolve: { words: 'Look up names', risk: 1, section: 'name-resolution', learns: 'the name', privacy: 'the name' } },
  functions: {
    resolve: {
      group: 'resolve',
      args: [{ name: 'name', type: { kind: 'string', maxLength: 253 } }],
      result: {
        kind: 'object',
        fields: {
          owner: { kind: 'nullable', of: { kind: 'string', maxLength: 64 } },
          kind: { kind: 'enum', values: ['ipfs', 'https'] },
          note: { kind: 'string', maxLength: 64 }
        },
        optional: ['note']
      },
      deadlineMs: 30000,
      effect: 'network'
    }
  },
  behaviour: { text: 'Answers.', vectors: [] }
} as unknown as StandardModule

export const MODULE_STREAM = {
  format: 'orivon-standard/1',
  code: 'ASK_0_1',
  kind: 'network-node',
  title: 'Ask',
  waitWords: 'your model',
  description: 'Ask.',
  groups: { respond: { words: 'Ask', risk: 1, section: 'read', learns: 'the request', privacy: 'the request' } },
  functions: {
    ask: {
      group: 'respond',
      args: [{ name: 'question', type: { kind: 'string', maxLength: 100 } }, { name: 'limit', type: { kind: 'integer', min: 1, max: 9 }, optional: true }],
      result: { kind: 'stream', item: { kind: 'string', maxLength: 100 }, final: { kind: 'object', fields: { done: { kind: 'boolean' } } } },
      deadlineMs: 60000,
      effect: 'network'
    }
  },
  behaviour: { text: 'Answers.', vectors: [] }
} as unknown as StandardModule

const CONTRACTS_INTEGRATIONS = `// Integrations as a site declares them.
import type { ProtocolIntegration } from './integration-protocols.js'

export const INTEGRATION_TYPES = ['name-resolution', 'tunnel', 'extension', 'data-gathering', 'protocol'] as const

export const INTEGRATION_LIMITS = { declarations: 16, nameLength: 60, iconBytes: 65536 } as const

export type IntegrationHosting = 'page' | 'component' | 'data'

export interface IntegrationBase {
  /** Lower-case letters. */
  readonly id: string
  readonly name: string
  readonly hosting?: IntegrationHosting
  readonly entry?: string
  readonly module?: string
}

export interface NameResolutionIntegration extends IntegrationBase {
  readonly type: 'name-resolution'
  readonly namespaces: readonly string[]
  readonly codes?: readonly string[]
}

export interface TunnelIntegration extends IntegrationBase {
  readonly type: 'tunnel'
  readonly kinds: readonly ('tcp' | 'udp')[]
}

export interface ExtensionIntegration extends IntegrationBase {
  readonly type: 'extension'
  readonly crx: string
}

export interface DataGatheringIntegration extends IntegrationBase {
  readonly type: 'data-gathering'
  readonly records: readonly string[]
}

export type Integration = NameResolutionIntegration | TunnelIntegration | ExtensionIntegration | DataGatheringIntegration | ProtocolIntegration
`

const CONTRACTS_PROTOCOLS = `import type { IntegrationBase } from './integrations.js'

export interface ProtocolIntegration extends IntegrationBase {
  readonly type: 'protocol'
  readonly schemes: readonly string[]
  readonly followsNames?: true
}
`

const CONTRACTS_STANDARDS = `export const USE_LIMITS = {
  codesPerCall: 8,
  callPayloadBytes: 1_048_576,
  maxCallMs: 60_000
} as const
`

const CONTRACTS_MANIFEST = `export type ConsentGranularity = 'all-or-nothing' | 'per-capability'

export interface Manifest {
  readonly orivonApiVersion: 0
  readonly id: string
  readonly name: string
  readonly version: string
  readonly entry: string
  readonly assets?: readonly string[]
  readonly capabilities: Record<string, never>
  readonly consentGranularity?: ConsentGranularity
  readonly crossOriginIsolated?: true
}
`

export const RESERVED_NAMES = `export const HOME_NETWORK_SUFFIXES: readonly string[] = ['local', 'home.arpa', 'lan']

export const RESERVED_TOP_LEVEL_DOMAINS: ReadonlySet<string> = new Set([
  'test', 'alt', 'orivon',
  ...HOME_NETWORK_SUFFIXES.filter((suffix) => !suffix.includes('.'))
])

export const RESERVED_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'file'])

export const RESERVED_SCHEME_PREFIXES: readonly string[] = ['orivon', 'chrome-']
`

/** The shape of Orivon's iso-3166-codes.ts with a few codes: `words` lists, an array with a spread-and-map list, and the set built from all of them. */
export const ISO_CODES = `const words = (text: string): readonly string[] => text.trim().split(/\\s+/)

const ASSIGNED = words(\`
  ad ae
  gb
\`)

const RESERVED = words('uk eu')

const USER_ASSIGNED: readonly string[] = ['qm', 'qn'].concat([...'xy'].map((letter) => \`x\${letter}\`))

export const ISO_3166_CODES: ReadonlySet<string> = new Set([...ASSIGNED, ...RESERVED, ...USER_ASSIGNED])
`

/** The labels `ISO_CODES` holds, sorted. */
export const ISO_LABELS = ['ad', 'ae', 'eu', 'gb', 'qm', 'qn', 'xx', 'xy', 'uk'].sort()

export const INSTALL_PLAN = `import type { IntegrationType } from '../../contracts/index.js'

/** The hostings this build can run, by type. */
const RUNNABLE: Readonly<Partial<Record<IntegrationType, readonly (IntegrationHosting | 'none')[]>>> = {
  'data-gathering': ['page'],
  'name-resolution': ['page', 'component'],
  extension: ['none'],
  protocol: ['page', 'component']
}

export const runnable = RUNNABLE
`

export const MANIFEST_LOADER = `import type { Integration } from '../../contracts/index.js'

/** How the integration is hosted when it does not say. */
export function effectiveHosting (declaration: Integration): IntegrationHosting | undefined {
  if (declaration.type === 'extension') return undefined
  if (declaration.hosting !== undefined) return declaration.hosting
  switch (declaration.type) {
    case 'data-gathering': return declaration.entry === undefined && declaration.module === undefined ? 'data' : 'page'
    case 'tunnel': case 'protocol': return 'component'
    default: return 'page'
  }
}
`

export const MANIFEST_PARSER = `import { MANIFEST_PATH, MAX_BUNDLE_ENTRIES } from '../../broker/policy/canonical-path.js'

const MAX_ASSETS = MAX_BUNDLE_ENTRIES - 2
const ASSET_LINE_BYTES = 64
const NON_ASSET_ALLOWANCE_BYTES = 16 * 1024
export const MAX_MANIFEST_BYTES = MAX_ASSETS * ASSET_LINE_BYTES + NON_ASSET_ALLOWANCE_BYTES
export const PATH = MANIFEST_PATH
`

/** What the fixture's canonical-path.ts says: the number `MANIFEST_PARSER` takes. */
export const MAX_BUNDLE_ENTRIES = 4096

/** The most bytes `MANIFEST_PARSER` works out for `MAX_BUNDLE_ENTRIES`. */
export const MAX_MANIFEST_BYTES = (MAX_BUNDLE_ENTRIES - 2) * 64 + 16 * 1024

/** Every Orivon file the real manifest reads, in the smallest form that has the shapes it needs. */
export function orivonTree (): Record<string, string> {
  const standards: Record<string, string> = {}
  for (const name of ['module-format', 'type-spec', 'floors', 'call-shape', 'conformance', 'canonical-json', 'validate-module', 'validate-support',
    'validate-decoder', 'validate-meter', 'wasm-limits', 'meter']) standards[`src/standards/${name}.ts`] = `export const ${name.replace(/-/g, '_')} = 1\n`
  return {
    'src/contracts/index.ts': "export { INTEGRATION_TYPES } from './integrations.js'\n",
    'src/contracts/capability-api.ts': '// A page reaches this as window.orivon, and window.open is not ours.\nexport interface Orivon { readonly version: 0 }\n',
    'src/contracts/integration-host.ts': "// A host document reaches this as `window.orivonIntegration`.\nimport type { Orivon } from './capability-api.js'\nexport interface OrivonIntegrationHost { readonly orivon: Orivon }\n",
    'src/contracts/integrations.ts': CONTRACTS_INTEGRATIONS,
    'src/contracts/integration-protocols.ts': CONTRACTS_PROTOCOLS,
    'src/contracts/manifest.ts': CONTRACTS_MANIFEST,
    'src/contracts/standards.ts': CONTRACTS_STANDARDS,
    'test/app-behaviours/contracts-surface.txt': '== capability-api.ts\nexport interface Orivon {\n  readonly version: 0\n}\n== integration-host.ts\nexport interface OrivonIntegrationHost {\n}\n',
    'resources/wit/orivon-integration.wit': 'package orivon:integration\n',
    ...standards,
    'src/standards/registry.ts': "import { satisfiesCode } from '../broker/policy/standard-code.js'\nimport { USE_LIMITS } from '../contracts/index.js'\nimport { type_spec } from './type-spec.js'\nexport const registry = [satisfiesCode, USE_LIMITS, type_spec]\n",
    'src/standards/decoders/hidden-characters.ts': 'export const HIDDEN = 1\n',
    'src/broker/policy/standard-code.ts': 'export function satisfiesCode (): boolean { return true }\n',
    'src/broker/policy/bytes.ts': 'export function concat (): number { return 1 }\n',
    'src/broker/policy/windows-device-names.ts': "export const WINDOWS_DEVICE_NAME_PATTERN = '^CON$'\n",
    'src/broker/policy/canonical-path.ts': "import { WINDOWS_DEVICE_NAME_PATTERN } from './windows-device-names.js'\nexport const MANIFEST_PATH = '/.well-known/orivon.json'\nexport const MAX_BUNDLE_ENTRIES = 4096\nexport const DEVICE = WINDOWS_DEVICE_NAME_PATTERN\n",
    'src/broker/policy/errors.ts': "import type { OrivonError } from '../../contracts/index.js'\nexport function fail (): OrivonError | undefined { return undefined }\n",
    'src/broker/policy/bundle-hash.ts': "import { concat } from './bytes.js'\nimport { MANIFEST_PATH } from './canonical-path.js'\nimport { fail } from './errors.js'\nexport const HASH = [concat, MANIFEST_PATH, fail]\n",
    'src/standards/official/names-0-1.json': JSON.stringify(MODULE_NAMES, null, 2),
    'src/standards/official/ask-0-1.json': JSON.stringify(MODULE_STREAM, null, 2),
    'src/standards/official/index.ts': "import { registry } from '../registry.js'\nimport names from './names-0-1.json'\nexport const OFFICIAL = [registry, names]\n",
    'src/main/integrations/install-plan.ts': INSTALL_PLAN,
    'src/loader/manifest/integrations.ts': MANIFEST_LOADER,
    'src/protocols/reserved-names.ts': RESERVED_NAMES,
    'src/protocols/iso-3166-codes.ts': ISO_CODES,
    'src/loader/manifest/manifest.ts': MANIFEST_PARSER
  }
}

/** The Store site's listing reader in the smallest form that has its shape: three plain JavaScript files, one importing the other two. */
export function storeTree (): Record<string, string> {
  return {
    'apps/store/site/address.js': "export const VERIFIABLE = ['ipfs']\n",
    'apps/store/site/rules.js': "export const INTEGRATION_TYPES = ['name-resolution']\n",
    'apps/store/site/listing-schema.js': "import { VERIFIABLE } from './address.js'\nimport { INTEGRATION_TYPES } from './rules.js'\n\nexport const SCHEMA = [VERIFIABLE, INTEGRATION_TYPES]\n"
  }
}
