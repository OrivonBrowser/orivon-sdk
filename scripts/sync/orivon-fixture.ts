// A small Orivon of the shapes the sync reads, for the tests: the contracts, the
// three sources the compatibility table is read from, the standards the manifest
// lists, the files of the bundle hash and two official modules. Every path is Orivon's own.
// And a small Store site, of the three files the sync takes from it.
import type { StandardModule } from '../../packages/standards/src/module-format.ts'
import { CATALOGUE_FEED_SOURCE, FAILURE_LOG_SOURCE, PIN_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE, SCORE_CLIENT_SOURCE, SCORE_PROVIDER_SOURCE, UNPACKED_ORIGIN_SOURCE } from './orivon-fixture-data.ts'
import { CSP_SOURCE } from './orivon-fixture-csp.ts'
import { CONTENT_TYPE_SOURCE, PATH_DECISION_POLICY, PATH_SOURCE } from './orivon-fixture-serve.ts'
import { BROWSER_READS_SOURCE, CAPABILITIES_SOURCE, CONTRACTS_CAPABILITIES, CONTRACTS_DEVICES, CONTRACTS_EMBED, DEVICES_SOURCE, EMBED_SOURCE, MEDIA_SOURCE, PRESENCE_SOURCE } from './orivon-fixture-capabilities.ts'

export { CSP_SOURCE }
export { CATALOGUE_FEED_SOURCE, FAILURE_LOG_SOURCE, PIN_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE, SCORE_CLIENT_SOURCE, SCORE_PROVIDER_SOURCE, UNPACKED_ORIGIN_SOURCE }
export { BROWSER_READS_SOURCE, CAPABILITIES_SOURCE, DEVICES_SOURCE, EMBED_SOURCE, FIXTURE_CAPABILITIES_SHAPE, MEDIA_SOURCE, PRESENCE_SOURCE } from './orivon-fixture-capabilities.ts'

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

export interface IntegrationNet {
  /** A server as host:port. */
  readonly server: string
  readonly optional?: boolean
  readonly why: string
}

export interface ProtocolIntegration extends IntegrationBase {
  readonly type: 'protocol'
  readonly schemes: readonly string[]
  readonly net?: 'any' | readonly IntegrationNet[]
  readonly followsNames?: true
}
`

const CONTRACTS_STANDARDS = `export const USE_LIMITS = {
  codesPerCall: 8,
  callPayloadBytes: 1_048_576,
  maxCallMs: 60_000
} as const
`

const CONTRACTS_MANIFEST = `import type { DevicesCapability } from './devices.js'
import type { EmbedCapability } from './embed.js'

export type ConsentGranularity = 'all-or-nothing' | 'per-capability'

export interface Manifest {
  readonly orivonApiVersion: 0
  readonly id: string
  readonly name: string
  readonly version: string
  readonly entry: string
  readonly assets?: readonly string[]
  readonly capabilities: Capabilities
  readonly consentGranularity?: ConsentGranularity
  readonly crossOriginIsolated?: true
}

${CONTRACTS_CAPABILITIES}`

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
import { readSupport } from './support.js'

const MAX_ASSETS = MAX_BUNDLE_ENTRIES - 2
const ASSET_LINE_BYTES = 64
const NON_ASSET_ALLOWANCE_BYTES = 16 * 1024
export const MAX_MANIFEST_BYTES = MAX_ASSETS * ASSET_LINE_BYTES + NON_ASSET_ALLOWANCE_BYTES
export const PATH = MANIFEST_PATH
export const UNSAFE_TEXT_CHARS = /[\\x00-\\x1f\\x7f-\\x9f\\u200b-\\u200f\\ufeff]/

export function parseManifest (value: Record<string, unknown>): unknown {
  const support = readSupport(value)
  return { ...(support !== undefined && { support }) }
}
`

/** The pattern the fixture's manifest reader refuses in a text, as the pattern of a regular expression. */
export const UNSAFE_PATTERN = '[\\x00-\\x1f\\x7f-\\x9f\\u200b-\\u200f\\ufeff]'

export const REACH_TABLES = `import type { IntegrationType } from '../../contracts/index.js'

export type ReachClass = 'logic' | 'egress' | 'open'

/** What each type can reach. */
export const REACH_CLASS_BY_TYPE: Readonly<Record<IntegrationType, ReachClass>> = {
  'name-resolution': 'logic',
  tunnel: 'egress',
  extension: 'open',
  'data-gathering': 'egress',
  protocol: 'egress'
}
`

export const PROTOCOL_SOURCE = `/** A top-level domain label: a letter first, letters, digits and hyphens, no trailing hyphen. */
export const TOP_LEVEL_DOMAIN = /^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** A scheme becomes a host label. */
export const SCHEME = /^[a-z][a-z0-9]{0,30}$/

export const OTHER = 1
`

export const ENGINE_RULE_SOURCE = `import { parse } from 'tldts'
import { OTHER_NAMES_KEY } from './registry-model.js'

export function isReservedNamespace (namespace: string): boolean {
  return namespace.startsWith('.x')
}

/** The namespaces the internet's DNS answers. */
export function isEngineFirstNamespace (namespace: string): boolean {
  if (namespace === OTHER_NAMES_KEY) return true
  if (typeof namespace !== 'string' || !namespace.startsWith('.')) return false
  return parse(\`x\${namespace}\`).isIcann === true
}
`

export const HTTPS_URL_SOURCE = `import { UNSAFE_TEXT_CHARS } from './manifest.js'
import { describeValue, isAny, isRecord, reject } from './manifest.js'
import { ownProperty } from '../../broker/policy/own-property.js'

const MAX_ISSUES_LENGTH = 2048

/** Why \`issues\` is not an acceptable https: address, or null when it is. */
export function httpsUrlRejection (issues: string): string | null {
  if (issues.length === 0 || issues.length > MAX_ISSUES_LENGTH) return \`must be 1 to \${MAX_ISSUES_LENGTH} characters\`
  if (UNSAFE_TEXT_CHARS.test(issues) || /\\s/.test(issues)) return 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'
  let url: URL
  try {
    url = new URL(issues)
  } catch {
    return 'is not an absolute URL'
  }
  if (url.protocol !== 'https:' || !issues.startsWith('https://')) return 'must be an https: URL written with "https://"'
  if (url.username !== '' || url.password !== '') return 'must not carry a user name or password'
  return null
}

/** Absent is legal. */
export function readSupport (value: Record<string, unknown>): { readonly issues: string } | undefined {
  const raw = ownProperty(value, 'support', isAny)
  if (raw === undefined) return undefined
  if (!isRecord(raw)) reject(\`support must be an object, got \${describeValue(raw)}\`)
  const issues = ownProperty(raw, 'issues', isAny)
  if (issues === undefined) reject('support.issues is required when support is present')
  if (typeof issues !== 'string') reject(\`support.issues must be a string, got \${describeValue(issues)}\`)
  const problem = httpsUrlRejection(issues)
  if (problem !== null) reject(\`support.issues \${problem}: \${describeValue(issues)}\`)
  return { issues }
}
`

export const INTEGRATION_TYPES_SOURCE = `import { INTEGRATION_LIMITS, SEARCH_KEYWORD_PATTERN } from '../../contracts/index.js'
import { SCHEME } from '../../protocols/protocol.js'
import { isFixedReservedScheme } from '../../protocols/reserved-names.js'
import { address, httpsUrl, compact, present, stringList, skip } from './integration-values.js'
import { UNSAFE_TEXT_CHARS, describeValue, reject } from './manifest.js'
import { readLoadRows } from './load-rows.js'

/** The longest address a search may go to. */
const MAX_SEARCH_URL = 2048

export function searchUrlRejection (value: string): string | null {
  if (value.length === 0 || value.length > MAX_SEARCH_URL) return \`must be 1 to \${String(MAX_SEARCH_URL)} characters\`
  if (UNSAFE_TEXT_CHARS.test(value) || /\\s/.test(value)) return 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'
  const schemeEnd = value.indexOf('://')
  const scheme = schemeEnd === -1 ? '' : value.slice(0, schemeEnd)
  if (scheme !== 'https' && (!SCHEME.test(scheme) || isFixedReservedScheme(scheme))) return 'must start with https:// or with the lower-case scheme of an address Orivon opens, which is not one the browser keeps for itself'
  if (value.split('%s').length !== 2) return 'must carry the query exactly once, as %s'
  const authority = value.slice(schemeEnd + 3).split(/[/?#]/, 1)[0] ?? ''
  if (authority.includes('%s')) return 'must not carry the query in the host: a typed search must never choose which server is contacted'
  if (authority.includes('@')) return 'must not carry a user name or password'
  try {
    if (new URL(value.replace('%s', 'x')).hostname === '') return 'must name a host'
  } catch {
    return 'is not an absolute URL'
  }
  return null
}

function searchUrl (raw: Fields, path: string): string {
  const value = present(raw, 'url')
  if (value === undefined) reject(\`\${path}.url is required\`)
  if (typeof value !== 'string') reject(\`\${path}.url must be a string, got \${describeValue(value)}\`)
  const problem = searchUrlRejection(value)
  if (problem !== null) reject(\`\${path}.url \${problem}: \${describeValue(value)}\`)
  return value
}

function searchKeyword (raw: Fields, path: string): string | undefined {
  const value = present(raw, 'keyword')
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length === 0 || value.length > INTEGRATION_LIMITS.keywordLength || !SEARCH_KEYWORD_PATTERN.test(value)) {
    skip(\`\${path}.keyword must be 1-\${String(INTEGRATION_LIMITS.keywordLength)} letters, digits, dots, underscores or hyphens, got \${describeValue(value)}\`)
  }
  return value
}

function searchMode (raw: Fields, path: string): 'web2' | 'web3' | undefined {
  const value = present(raw, 'mode')
  if (value === undefined) return undefined
  if (value !== 'web2' && value !== 'web3') skip(\`\${path}.mode must be "web2" or "web3", got \${describeValue(value)}\`)
  return value
}

const ORIGIN_ONLY = /^https:\\/\\/[^/?#]+\\/?$/

/** The fence dials port 443 only, except for a server on this computer in a test build. */
function nonDefaultPortOffComputer (endpoint: string): boolean {
  const { port, hostname } = new URL(endpoint)
  return port !== '' && hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '[::1]'
}

export const TYPE_READERS = {
  'data-gathering': (raw, path) => {
    const records = stringList(raw, path, 'records', (item, at) => { if (recordTypeDefinition(item) === undefined) skip(\`\${at} is not a record type this Orivon defines: \${describeValue(item)}\`) }, true)
    const endpoint = httpsUrl(raw, path, 'endpoint')
    // An IPFS or Swarm source is asked for blocks at paths of its own, so the declaration names the server, never a page of it.
    if (endpoint !== undefined && records?.some((record) => record === 'ipfs' || record === 'bzz') && (!ORIGIN_ONLY.test(endpoint) || nonDefaultPortOffComputer(endpoint))) reject(\`\${path}.endpoint must be the address of a server alone on the default port, such as https://host, got \${describeValue(endpoint)}\`)
    return compact({ records, endpoint, loadRows: readLoadRows(raw, path, records) })
  },
  'web3-score': (raw, path) => compact({
    address: address(raw, path, 'address'),
    outputs: stringList(raw, path, 'outputs', (item, at) => { if (!OUTPUT_KIND.test(item)) reject(\`\${at} must be a lower-case word, got \${describeValue(item)}\`) }, false, MAX_OUTPUTS)
  }),
  catalogue: (raw, path) => ({ feed: address(raw, path, 'feed') }),
  search: (raw, path) => compact({ url: searchUrl(raw, path), suggest: httpsUrl(raw, path, 'suggest'), keyword: searchKeyword(raw, path), mode: searchMode(raw, path) })
}
`

export const INTEGRATION_VALUES_SOURCE = `import { httpsUrlRejection } from './support.js'
import { describeValue, reject } from './manifest.js'
import { CID_PATTERN } from '../../broker/policy/pin.js'

const ETH_NAME = /^(?:[a-z0-9-]{1,63}\\.)+eth$/
const CIDV0 = /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/
const MAX_ETH_NAME = 253

function ipfsAddress (value: string): boolean {
  if (!value.startsWith('ipfs://')) return false
  const cid = value.slice('ipfs://'.length)
  return CID_PATTERN.test(cid) || CIDV0.test(cid)
}

export function httpsUrl (raw: Fields, path: string, key: string, required = false): string | undefined {
  const value = present(raw, key)
  if (value === undefined) return required ? reject(\`\${path}.\${key} is required\`) : undefined
  if (typeof value !== 'string') reject(\`\${path}.\${key} must be a string, got \${describeValue(value)}\`)
  const problem = httpsUrlRejection(value)
  if (problem !== null) reject(\`\${path}.\${key} \${problem}: \${describeValue(value)}\`)
  return value
}

/** Where published results live: an \`ipfs://\` address, an ENS name or an https URL. */
export function address (raw: Fields, path: string, key: string): string {
  const value = present(raw, key)
  if (value === undefined) reject(\`\${path}.\${key} is required\`)
  if (typeof value !== 'string') reject(\`\${path}.\${key} must be a string, got \${describeValue(value)}\`)
  const named = value.length <= MAX_ETH_NAME && ETH_NAME.test(value)
  if (!named && !ipfsAddress(value) && httpsUrlRejection(value) !== null) {
    reject(\`\${path}.\${key} must be an ipfs:// address, an ENS name or an https: URL, got \${describeValue(value)}\`)
  }
  return value
}
`

/** The version of tldts the fixture's package.json pins. */
export const PUBLIC_SUFFIX_VERSION = '7.4.16'

/** What the fixture's canonical-path.ts says: the number `MANIFEST_PARSER` takes. */
export const MAX_BUNDLE_ENTRIES = 4096

/** The most bytes `MANIFEST_PARSER` works out for `MAX_BUNDLE_ENTRIES`. */
export const MAX_MANIFEST_BYTES = (MAX_BUNDLE_ENTRIES - 2) * 64 + 16 * 1024

/** Every Orivon file the real manifest reads, in the smallest form that has the shapes it needs. */
export function orivonTree (): Record<string, string> {
  const standards: Record<string, string> = {}
  for (const name of ['module-format', 'type-spec', 'floors', 'call-shape', 'conformance', 'canonical-json', 'validate-module', 'validate-support',
    'validate-decoder', 'validate-meter', 'wasm-limits', 'meter', 'validate-confirm']) standards[`src/standards/${name}.ts`] = `export const ${name.replace(/-/g, '_')} = 1\n`
  return {
    'src/contracts/index.ts': "export { INTEGRATION_TYPES } from './integrations.js'\n",
    'src/contracts/capability-api.ts': '// A page reaches this as window.orivon, and window.open is not ours.\nexport interface Orivon { readonly version: 0 }\n',
    'src/contracts/integration-host.ts': "// A host document reaches this as `window.orivonIntegration`.\nimport type { Orivon } from './capability-api.js'\nexport interface OrivonIntegrationHost { readonly orivon: Orivon }\n",
    'src/contracts/integrations.ts': CONTRACTS_INTEGRATIONS,
    'src/contracts/integration-protocols.ts': CONTRACTS_PROTOCOLS,
    'src/contracts/manifest.ts': CONTRACTS_MANIFEST,
    'src/contracts/devices.ts': CONTRACTS_DEVICES,
    'src/contracts/embed.ts': CONTRACTS_EMBED,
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
    'src/loader/manifest/manifest.ts': MANIFEST_PARSER,
    'src/loader/manifest/capabilities.ts': CAPABILITIES_SOURCE,
    'src/loader/manifest/media.ts': MEDIA_SOURCE,
    'src/loader/manifest/devices.ts': DEVICES_SOURCE,
    'src/loader/manifest/embed.ts': EMBED_SOURCE,
    'src/loader/manifest/presence-capabilities.ts': PRESENCE_SOURCE,
    'src/loader/manifest/browser-reads.ts': BROWSER_READS_SOURCE,
    'src/main/integrations/reach-tables.ts': REACH_TABLES,
    'src/protocols/protocol.ts': PROTOCOL_SOURCE,
    'src/integrations/reserved.ts': ENGINE_RULE_SOURCE,
    'src/loader/manifest/support.ts': HTTPS_URL_SOURCE,
    'src/loader/manifest/integration-types.ts': INTEGRATION_TYPES_SOURCE,
    'src/loader/manifest/integration-values.ts': INTEGRATION_VALUES_SOURCE,
    'src/broker/policy/pin.ts': PIN_SOURCE,
    'src/integrations/catalogue-feed.ts': CATALOGUE_FEED_SOURCE,
    'src/main/integrations/provider-checks.ts': PROVIDER_CHECKS_SOURCE,
    'src/main/integrations/run-refusals.ts': RUN_REFUSALS_SOURCE,
    'src/main/browsing/score-provider-client.ts': SCORE_CLIENT_SOURCE,
    'src/trust/score-provider.ts': SCORE_PROVIDER_SOURCE,
    'src/integrations/unpacked-origin.ts': UNPACKED_ORIGIN_SOURCE,
    'src/main/integration-host/channel-failure-log.ts': FAILURE_LOG_SOURCE,
    'src/loader/serve/csp.ts': CSP_SOURCE,
    'src/loader/serve/path.ts': PATH_SOURCE,
    'src/loader/serve/content-type.ts': CONTENT_TYPE_SOURCE,
    ...PATH_DECISION_POLICY,
    'package.json': JSON.stringify({ name: 'orivon', dependencies: { tldts: PUBLIC_SUFFIX_VERSION, electron: '39.0.0' } }, null, 2)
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

/** The documentation's build pages, their examples and the support table in the smallest form that has their paths. */
export function docsTree (): Record<string, string> {
  const pages = ['web3sites', 'frameworks', 'orivon-functions', 'port-an-app', 'supported-functions'].map((name): [string, string] => [`docs/build/${name}.mdx`, `# ${name}\n`])
  const examples = ['first-app', 'node-modules', 'electron-modules'].map((name): [string, string] => [`docs/build/_examples/${name}.mdx`, `<Variant framework="react" file="src/App.tsx">\n\n\`\`\`tsx\nexport {}\n\`\`\`\n\n</Variant>\n`])
  return Object.fromEntries([...pages, ...examples, ['src/components/NodeSupport/data.js', "export const NODE_VERSION = '24.11.1'\n"], ['docs/intro.mdx', 'not copied\n']])
}
