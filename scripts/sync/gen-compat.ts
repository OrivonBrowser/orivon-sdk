// Writes packages/standards/generated/compat.json: for each Orivon commit this
// repository was synced from, which integration types, hostings and codes that
// Orivon runs and the limits and shapes it enforces. The file grows one entry
// per commit, so a tool can tell what an older Orivon accepted; an entry for a
// commit not yet public is dropped once a sync lands on a public one, because
// no release ever ran it.
import { DATA_WHEN_NO_CODE, readBundleEntries, readEngineFirstRule, readHostingRule, readHttpsUrlRule, readManifestBytes, readNamespaceLabelPattern, readReachClasses, readReservedNames, readRunnable, readTwoLetterLabels, readUnsafeTextPattern } from './compat-sources.ts'
import type { HostingRule } from './compat-sources.ts'
import { checkHttpsUrlReader, readEndpointOriginRule, readSupportIssuesRule } from './compat-manifest-rules.ts'
import type { EndpointOriginRule } from './compat-manifest-rules.ts'
import { readSearchUrlRule } from './compat-search.ts'
import type { SearchUrlRule } from './compat-search.ts'
import { readAddressRule, readFeedRule, readScoreFilesRule } from './compat-data-rules.ts'
import type { AddressRule, FeedRule, ScoreFilesRule } from './compat-data-rules.ts'
import { readUnpackedHostRule } from './compat-unpacked-host.ts'
import type { UnpackedHostRule } from './compat-unpacked-host.ts'
import { readPagePolicy } from './compat-page-policy.ts'
import type { PagePolicy } from './compat-page-policy.ts'
import { readReservedPorts } from './compat-reserved-ports.ts'
import { readContractConstants, readIntegrationShape, readManifestShape, readNetNeedShape } from './compat-contracts.ts'
import { readCapabilitiesShape } from './compat-capabilities.ts'
import { readIntegrationCapabilitiesRule } from './compat-integration-capabilities.ts'
import type { IntegrationCapabilitiesRule } from './compat-integration-capabilities.ts'
import type { CapabilityLevel, CapabilitySources } from './compat-capabilities.ts'
import type { ContractConstants, IntegrationShape, ManifestShape, ShapeProperty, SourceText } from './compat-contracts.ts'
import { fail } from './ts-source.ts'
import { SyncError } from './sync-error.ts'

export const COMPAT_FILE = 'packages/standards/generated/compat.json'

/** The folder of Orivon's source that loads an integration from a folder on the computer (its Unpacked integrations): an Orivon that has it has the folder. */
export const DEVELOPER_MODE_DIR = 'src/main/unpacked/'

export interface CompatEntry {
  commit: string
  /** The version of the exact `v*` tag at the commit, or null when the commit is no release. */
  orivonVersion: string | null
  /** Whether the commit was reachable from the public repository's main when it was synced. */
  published: boolean
  syncedAt: string
  /** The hostings the build runs for each type; `none` is a type that runs as a browser extension, and an empty list a type it does not run. */
  runnable: Record<string, string[]>
  /** How a declaration that names no hosting is hosted, by type; null for the type that has none. */
  defaultHosting: Record<string, string | null>
  integrationTypes: string[]
  officialCodes: string[]
  /** The contracts' limits, and `manifestBytes`, the most bytes a manifest may have (`MAX_MANIFEST_BYTES`). */
  limits: ContractConstants['limits'] & { manifestBytes: number }
  integrationShape: IntegrationShape
  manifestShape: ManifestShape
  /** The keys the manifest reader accepts at each level of `capabilities`: it refuses the whole manifest for any other. An entry synced before the field existed says nothing. */
  capabilitiesShape: CapabilityLevel
  /** What an integration's own `capabilities` is held to beyond those keys: the types that may declare no member that reaches a network, and those members. */
  integrationCapabilitiesRule: IntegrationCapabilitiesRule
  /** The members of a server a protocol reaches (`IntegrationNet`), each with whether it is required; absent for an Orivon whose protocol declares no `net`. */
  netNeedShape?: ShapeProperty[]
  /** The top-level domains no integration may claim as a namespace, without the leading dot. */
  reservedTopLevelDomains: string[]
  /** The two-letter labels ISO 3166-1 holds, which are a country's own: no integration may claim one as a namespace. Sorted. */
  reservedTwoLetterLabels: string[]
  /** The address schemes the browser means something by. */
  reservedSchemes: string[]
  /** A scheme starting with one of these is Orivon's or Chromium's own. */
  reservedSchemePrefixes: string[]
  /** What each integration type can reach in the browser's own table (`REACH_CLASS_BY_TYPE`): `logic` no network of its own, `egress` the network, `open` data or pages that act as a site does. */
  reachClass: Record<string, string>
  /** The pattern the label of a namespace (the text after its dot) must match for the install plan to route it. */
  namespaceLabelPattern: string
  /** The characters the manifest reader refuses in a text a person reads (`UNSAFE_TEXT_CHARS`), as the pattern of a regular expression. */
  unsafeTextPattern: string
  /** What an https: address of a manifest must be, beside `unsafeTextPattern`: the most characters it may have (`httpsUrlRejection`). */
  httpsUrlRule: { maxLength: number }
  /** What a search integration's `url` is held to (`searchUrlRejection`): the placeholder it carries exactly once, its longest length and the grammar of a scheme other than https. */
  searchUrlRule: SearchUrlRule
  /** What the `endpoint` of a data source must be when it gathers records the browser asks blocks of at paths of their own: the pattern of an origin alone, those record types, and the hosts on this computer that may name a port. */
  endpointOriginRule: EndpointOriginRule
  /** That the manifest root's `support.issues` is held to the https rule (`readSupport`). */
  supportIssuesRule: true
  /** What the `address` of a Web3 Score provider and the `feed` of a catalogue may be: an ipfs:// address, an ENS name or an https: address (`address`). */
  addressRule: AddressRule
  /** What a catalogue's `feed` must be for the install to read it (`contentAddress`): `ipfs://` and a CID, and how a feed file is told in a bundle. */
  feedRule: FeedRule
  /** Where a Web3 Score provider's files are and which bucket a verdict is filed in (`bucketOf`). */
  scoreFilesRule: ScoreFilesRule
  /** How a page served from a folder loaded for testing is told from any other: the protocol, the name every such host lies under and the pattern of its label (`isLoadedForTesting`, `isUnpackedHost`). */
  unpackedHostRule: UnpackedHostRule
  /** What a registered site's pages are told to run: the sources of the `script-src` they are served with (`SCRIPT_SOURCES`), which no inline script, `on...=` attribute or script of another host is admitted by. An entry synced before the field existed says nothing. */
  pagePolicy: PagePolicy
  /** The ports a network pattern of `capabilities.net` reaches only when it writes the port as one number, whatever its host (`RESERVED_PORTS`): a `*` host, a `*` port or a range never reaches one. Sorted. An entry synced before the field existed says nothing. */
  reservedPorts: number[]
  /** The package whose public suffix list decides which top-level domains the internet's DNS answers (`isEngineFirstNamespace`), and the version Orivon pins it to. */
  publicSuffixList: { package: string, version: string }
  /** Whether this Orivon can load an integration from a folder on the computer (`DEVELOPER_MODE_DIR` exists at the commit). The name is the field's, not a screen's. */
  developerMode: boolean
}

export interface CompatInputs {
  commit: string
  orivonVersion: string | null
  published: boolean
  syncedAt: string
  /** The contracts' source files, as written in this repository. */
  contracts: readonly SourceText[]
  installPlan: string
  manifestLoader: string
  reservedNames: string
  /** `src/protocols/iso-3166-codes.ts`, the source of the two-letter labels ISO 3166-1 holds. */
  isoCodes: string
  /** Orivon's manifest parser, and this repository's copy of the browser's canonical-path file, which it takes `MAX_BUNDLE_ENTRIES` from. */
  manifestParser: string
  canonicalPath: string
  /** `src/main/integrations/reach-tables.ts`, `src/protocols/protocol.ts` and `src/integrations/reserved.ts`, and the version of the package the last one asks that Orivon's `package.json` pins. */
  reachTables: string
  protocolSource: string
  engineRuleSource: string
  /** The six files of `src/loader/manifest/` that list the keys `capabilities` accepts, by their path in Orivon. */
  capabilitySources: CapabilitySources
  /** `src/loader/manifest/support.ts`, where `httpsUrlRejection` and `readSupport` are. */
  httpsUrlSource: string
  /** `src/loader/manifest/integration-types.ts`, where the search `url` and the endpoint of a data source are read. */
  integrationTypesSource: string
  /** `src/loader/manifest/integration-values.ts`, where `httpsUrl` puts an integration's address through `httpsUrlRejection`. */
  integrationValuesSource: string
  /** `src/loader/manifest/integration-capabilities.ts`, where an integration's `capabilities` is read and held to its type's rule. */
  integrationCapabilitiesSource: string
  /** `src/broker/policy/pin.ts`, where `CID_PATTERN` is. */
  pinSource: string
  /** `src/integrations/catalogue-feed.ts`, where `contentAddress` and the format of a feed are. */
  catalogueFeedSource: string
  /** `src/main/integrations/provider-checks.ts`, where the install asks a feed and a provider, and `src/main/integrations/run-refusals.ts`, the words it refuses a feed in. */
  providerChecksSource: string
  runRefusalsSource: string
  /** `src/main/browsing/score-provider-client.ts`, where `bucketOf` is, and `src/trust/score-provider.ts`, where a description and a bucket file are read. */
  scoreClientSource: string
  scoreProviderSource: string
  /** `src/integrations/unpacked-origin.ts`, where `isUnpackedHost` is, and `src/main/integration-host/channel-failure-log.ts`, where `isLoadedForTesting` and the log that asks it are. */
  unpackedOriginSource: string
  failureLogSource: string
  /** `src/loader/serve/csp.ts`, where the script sources of a registered site's pages are. */
  cspSource: string
  /** `src/broker/policy/reserved-ports.ts`, where the ports a pattern must name as one number to reach them are. */
  reservedPortsSource: string
  publicSuffixVersion: string
  developerMode: boolean
  officialCodes: readonly string[]
}

const HOSTING_NONE = 'none'

function hostingsIn (shape: IntegrationShape): string[] {
  const hosting = shape.base.find((property) => property.name === 'hosting')?.values
  return hosting ?? fail('packages/contracts/src/integrations.ts', 'IntegrationBase has no `hosting` that is a union of string literals')
}

function runnableTable (source: Record<string, string[]>, types: readonly string[], hostings: readonly string[]): Record<string, string[]> {
  for (const [type, list] of Object.entries(source)) {
    if (!types.includes(type)) return fail('src/main/integrations/install-plan.ts', `RUNNABLE names the type "${type}", which INTEGRATION_TYPES does not list`)
    const unknown = list.filter((hosting) => hosting !== HOSTING_NONE && !hostings.includes(hosting))
    if (unknown.length > 0) return fail('src/main/integrations/install-plan.ts', `RUNNABLE.${type} lists "${unknown.join('", "')}", which IntegrationHosting does not name`)
  }
  return Object.fromEntries(types.map((type) => [type, source[type] ?? []]))
}

function hostingTable (rule: HostingRule, types: readonly string[], hostings: readonly string[]): Record<string, string | null> {
  for (const [type, hosting] of Object.entries(rule.byType)) {
    if (!types.includes(type)) return fail('src/loader/manifest/integrations.ts', `effectiveHosting has a case for "${type}", which INTEGRATION_TYPES does not list`)
    if (hosting !== DATA_WHEN_NO_CODE && !hostings.includes(hosting)) return fail('src/loader/manifest/integrations.ts', `effectiveHosting returns "${hosting}", which IntegrationHosting does not name`)
  }
  if (!hostings.includes(rule.fallback)) return fail('src/loader/manifest/integrations.ts', `effectiveHosting defaults to "${rule.fallback}", which IntegrationHosting does not name`)
  return Object.fromEntries(types.map((type) => [type, type === 'extension' ? null : rule.byType[type] ?? rule.fallback]))
}

function reachTable (classes: Record<string, string>, types: readonly string[]): Record<string, string> {
  for (const type of Object.keys(classes)) {
    if (!types.includes(type)) return fail('src/main/integrations/reach-tables.ts', `REACH_CLASS_BY_TYPE names the type "${type}", which INTEGRATION_TYPES does not list`)
  }
  const missing = types.find((type) => classes[type] === undefined)
  if (missing !== undefined) return fail('src/main/integrations/reach-tables.ts', `REACH_CLASS_BY_TYPE does not name the type "${missing}", which INTEGRATION_TYPES lists`)
  return Object.fromEntries(types.map((type) => [type, classes[type] as string]))
}

/** The entry for one commit, read from the sources the sync recorded. */
export function compatEntry (inputs: CompatInputs): CompatEntry {
  const constants = readContractConstants(inputs.contracts)
  const shape = readIntegrationShape(inputs.contracts, constants.integrationTypes)
  const hostings = hostingsIn(shape)
  const reserved = readReservedNames(inputs.reservedNames)
  const netNeedShape = readNetNeedShape(inputs.contracts)
  checkHttpsUrlReader(inputs.integrationValuesSource)
  return {
    commit: inputs.commit,
    orivonVersion: inputs.orivonVersion,
    published: inputs.published,
    syncedAt: inputs.syncedAt,
    runnable: runnableTable(readRunnable(inputs.installPlan), constants.integrationTypes, hostings),
    defaultHosting: hostingTable(readHostingRule(inputs.manifestLoader), constants.integrationTypes, hostings),
    integrationTypes: constants.integrationTypes,
    officialCodes: [...inputs.officialCodes].sort(),
    limits: { ...constants.limits, manifestBytes: readManifestBytes(inputs.manifestParser, readBundleEntries(inputs.canonicalPath)) },
    integrationShape: shape,
    manifestShape: readManifestShape(inputs.contracts),
    capabilitiesShape: readCapabilitiesShape(inputs.capabilitySources, inputs.contracts),
    integrationCapabilitiesRule: readIntegrationCapabilitiesRule(inputs.integrationCapabilitiesSource, inputs.manifestLoader, inputs.contracts),
    ...(netNeedShape === undefined ? {} : { netNeedShape }),
    reservedTopLevelDomains: reserved.topLevelDomains,
    reservedTwoLetterLabels: readTwoLetterLabels(inputs.isoCodes),
    reservedSchemes: reserved.schemes,
    reservedSchemePrefixes: reserved.schemePrefixes,
    reachClass: reachTable(readReachClasses(inputs.reachTables), constants.integrationTypes),
    namespaceLabelPattern: readNamespaceLabelPattern(inputs.protocolSource),
    unsafeTextPattern: readUnsafeTextPattern(inputs.manifestParser),
    httpsUrlRule: readHttpsUrlRule(inputs.httpsUrlSource),
    searchUrlRule: readSearchUrlRule(inputs.integrationTypesSource, inputs.protocolSource, inputs.contracts),
    endpointOriginRule: readEndpointOriginRule(inputs.integrationTypesSource),
    supportIssuesRule: readSupportIssuesRule(inputs.httpsUrlSource, inputs.manifestParser),
    addressRule: readAddressRule(inputs.integrationValuesSource, inputs.integrationTypesSource, inputs.pinSource),
    feedRule: readFeedRule(inputs.catalogueFeedSource, inputs.providerChecksSource, inputs.runRefusalsSource, inputs.integrationValuesSource),
    scoreFilesRule: readScoreFilesRule(inputs.scoreClientSource, inputs.providerChecksSource, inputs.scoreProviderSource),
    unpackedHostRule: readUnpackedHostRule(inputs.unpackedOriginSource, inputs.failureLogSource),
    pagePolicy: readPagePolicy(inputs.cspSource),
    reservedPorts: readReservedPorts(inputs.reservedPortsSource),
    publicSuffixList: { package: readEngineFirstRule(inputs.engineRuleSource).package, version: inputs.publicSuffixVersion },
    developerMode: inputs.developerMode
  }
}

function isEntry (value: unknown): value is CompatEntry {
  const entry = value as Partial<CompatEntry> | null
  return typeof entry === 'object' && entry !== null && typeof entry.commit === 'string' && typeof entry.syncedAt === 'string'
}

/** The entries of an existing compat.json, or a sentence on what is wrong with it. An entry that does not say it is published is not. */
export function parseCompat (text: string): CompatEntry[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new SyncError(`${COMPAT_FILE} is not valid JSON: restore it from git`)
  }
  const entries = (data as { entries?: unknown } | null)?.entries
  if (!Array.isArray(entries) || !entries.every(isEntry)) throw new SyncError(`${COMPAT_FILE} is not { "entries": [ { "commit", "syncedAt", ... } ] }: restore it from git`)
  return entries.map((entry) => ({ ...entry, published: entry.published === true }))
}

/**
 * `previous` with `entry` in place of any entry of the same commit, ordered by when each was synced; the other entries
 * are kept as they were, except that a published `entry` drops every entry that is not published.
 */
export function withEntry (previous: readonly CompatEntry[], entry: CompatEntry): CompatEntry[] {
  const kept = previous.filter((other) => other.commit !== entry.commit && (!entry.published || other.published === true))
  return [...kept, entry].map((value, index) => ({ value, index })).sort((a, b) => a.value.syncedAt.localeCompare(b.value.syncedAt) || a.index - b.index).map(({ value }) => value)
}

export function serializeCompat (entries: readonly CompatEntry[]): string {
  return `${JSON.stringify({ entries }, null, 2)}\n`
}

/** The text of compat.json after adding the entry for `inputs`' commit to `previousText` (the file as it is now, if there is one). */
export function generateCompat (inputs: CompatInputs, previousText: string | undefined): string {
  return serializeCompat(withEntry(previousText === undefined ? [] : parseCompat(previousText), compatEntry(inputs)))
}
