// The compatibility table of @orivon/standards as the checks read it, and the choice of the Orivon a check targets.
// Every bound, type name, code list and reserved name a rule uses is read from here, never typed in a rule.
import type { INTEGRATION_LIMITS, USE_LIMITS } from '@orivon/contracts'
import compatTable from '@orivon/standards/compat' with { type: 'json' }

export interface ShapeProperty {
  name: string
  required: boolean
  values?: string[]
}

/** The keys the browser's manifest reader accepts at one level of `capabilities`, and the levels under its members. */
export interface CapabilityLevel {
  keys: string[]
  /** The value here is a list of objects that each hold these keys, not one object. */
  list?: true
  below?: Record<string, CapabilityLevel>
}

/** The entry of one synced Orivon commit: the part of `generated/compat.json` the command line reads. */
export interface CompatEntry {
  commit: string
  /** The version of the exact release the commit is, or null for a commit that is no release. */
  orivonVersion: string | null
  published: boolean
  syncedAt: string
  runnable: Record<string, string[]>
  defaultHosting: Record<string, string | null>
  integrationTypes: string[]
  officialCodes: string[]
  limits: { integration: Record<string, number>, use: Record<string, number>, package?: Record<string, number>, manifestBytes?: number }
  /** Whether this Orivon loads an integration from a folder on the computer; an entry synced before the field existed says nothing. */
  developerMode?: boolean
  integrationShape: { base: ShapeProperty[], types: Record<string, ShapeProperty[]> }
  manifestShape: { root: ShapeProperty[] }
  /** The keys the manifest reader accepts at each level of `capabilities`, which it refuses the whole manifest for any other of; an entry synced before the field existed says nothing, and the rule that reads it checks nothing. */
  capabilitiesShape?: CapabilityLevel
  /** What an integration's own `capabilities` is held to beyond those keys: the types that may declare no member that reaches a network, and those members; an entry synced before integrations had capabilities of their own says nothing, and the rule that reads it checks nothing. */
  integrationCapabilitiesRule?: { networkFreeTypes: string[], networkCapabilities: string[] }
  reservedTopLevelDomains: string[]
  /** The two-letter labels ISO 3166-1 holds, a country's own; an entry synced before the field existed says nothing. */
  reservedTwoLetterLabels?: string[]
  reservedSchemes: string[]
  reservedSchemePrefixes: string[]
  /** What each integration type can reach in the browser's own table (`logic`, `egress` or `open`); an entry synced before the field existed says nothing. */
  reachClass?: Record<string, string>
  /** The pattern the label of a namespace must match for the install plan to route it, and the characters the manifest reader refuses in a text; entries synced before the fields existed say nothing. */
  namespaceLabelPattern?: string
  unsafeTextPattern?: string
  /** The longest address the manifest reader accepts where it asks for an https: URL, whose other rules the SDK reproduces; an entry synced before the field existed leaves the rule off. */
  httpsUrlRule?: { maxLength: number }
  /** The placeholder a search entry's `url` carries exactly once; an entry synced before the field existed leaves the rule off. */
  searchUrlRule?: { placeholder: string, maxLength?: number, scheme?: string, keyword?: string }
  /** What a data-gathering entry's `endpoint` is when its `records` hold one of `records`: it matches `pattern` (a server alone), and names a port only on a host of `localHosts`; an entry synced before the field existed leaves the rule off. */
  endpointOriginRule?: { pattern: string, records: string[], localHosts: string[] }
  /** Whether the manifest root's `support.issues` is held to the https rule; an entry synced before the field existed leaves the rule off. */
  supportIssuesRule?: true
  /** What the `address` of a Web3 Score provider and the `feed` of a catalogue may be: an ipfs:// address (a CID of either pattern), an ENS name of at most `maxEthName` characters, or an https: address; an entry synced before the field existed leaves the rule off. */
  addressRule?: { cid: string, cidV0: string, ethName: string, maxEthName: number }
  /** What the install does with a catalogue's `feed`: it reads it only at `ipfs://` and a CID, and refuses it in `refusal` otherwise; a feed file carries `format` and weighs at most `maxBytes`. An entry synced before the field existed leaves the rule off. */
  feedRule?: { format: string, maxBytes: number, refusal: string }
  /** Where a Web3 Score provider's files are (the folder of the address, then `folder` under it), the subjects it is asked for, the lengths of a bucket's name and the hash a bucket is the start of; an entry synced before the field existed leaves the rule off. */
  scoreFilesRule?: { folder: string, subjects: string[], hexChars: number[], algorithm: string }
  /** What a registered site's pages are told to run: the sources of the `script-src` they are served with. An inline script, an `on...=` attribute and a script of another host are refused; an entry synced before the field existed says nothing, and the rules that read it check no page. */
  pagePolicy?: { scriptSources: string[] }
  /** The ports a network pattern of `capabilities.net` reaches only when it writes the port as one number, whatever its host: a `*` host, a `*` port or a range never reaches one; an entry synced before the field existed says nothing, and no port is reserved for it. */
  reservedPorts?: number[]
  /** The package the browser asks which top-level domains the internet's DNS answers, and its version; an entry synced before the field existed says nothing. */
  publicSuffixList?: { package: string, version: string }
}

/** What gen-compat.ts writes for a type that hosts a declaration as a page when it names an entry or a module, and as data when it names neither. */
export const DATA_WHEN_NO_CODE = 'data-when-no-entry-or-module'

/** The entries of the table the package ships, oldest first. */
export function loadCompat (): readonly CompatEntry[] {
  return (compatTable as { entries: CompatEntry[] }).entries
}

/** The entry `wanted` names by a commit (any prefix of at least 7 digits) or by its release version (`v0.1.0` or `0.1.0`), or the newest when nothing is wanted. */
export function findTarget (entries: readonly CompatEntry[], wanted?: string): CompatEntry | undefined {
  if (wanted === undefined) return entries.at(-1)
  const matches = entries.filter((entry) => (entry.orivonVersion !== null && (entry.orivonVersion === wanted || `v${entry.orivonVersion}` === wanted)) || (wanted.length >= 7 && entry.commit.startsWith(wanted)))
  return matches.at(-1)
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/

/** Orders two release versions by semver (`0.1.0-beta.1` before `0.1.0`): negative when `a` is older, positive when newer, undefined when either is no version. */
export function compareVersions (a: string, b: string): number | undefined {
  const left = VERSION.exec(a.trim())
  const right = VERSION.exec(b.trim())
  if (left === null || right === null) return undefined
  for (const at of [1, 2, 3]) {
    const difference = Number(left[at]) - Number(right[at])
    if (difference !== 0) return difference
  }
  const [first, second] = [left[4], right[4]]
  if (first === undefined || second === undefined) return first === second ? 0 : first === undefined ? 1 : -1
  const [one, two] = [first.split('.'), second.split('.')]
  for (let at = 0; at < Math.min(one.length, two.length); at += 1) {
    const [x, y] = [one[at] as string, two[at] as string]
    const [numericX, numericY] = [/^\d+$/.test(x), /^\d+$/.test(y)]
    if (numericX && numericY && Number(x) !== Number(y)) return Number(x) - Number(y)
    if (numericX !== numericY) return numericX ? -1 : 1
    if (!numericX && x !== y) return x < y ? -1 : 1
  }
  return one.length - two.length
}

/** How an entry is named to a person: its release version, or its short commit when it is no release. */
export function labelOf (entry: Pick<CompatEntry, 'commit' | 'orivonVersion'>): string {
  return entry.orivonVersion === null ? `Orivon at ${entry.commit.slice(0, 9)} (no release)` : `Orivon ${entry.orivonVersion}`
}

export function nameOf (entry: CompatEntry): string {
  return `the targeted ${labelOf(entry)}`
}

/** What `--target` takes for each entry: its release version, or its short commit when it is no release. */
export function knownTargets (entries: readonly CompatEntry[]): string[] {
  return entries.map((entry) => entry.orivonVersion ?? entry.commit.slice(0, 9))
}

type IntegrationLimit = keyof typeof INTEGRATION_LIMITS
type UseLimit = keyof typeof USE_LIMITS

/** A bound of the integration limits, or undefined when the entry does not hold it. */
export function integrationLimit (entry: CompatEntry, name: IntegrationLimit): number | undefined {
  return entry.limits.integration[name]
}

export function useLimit (entry: CompatEntry, name: UseLimit): number | undefined {
  return entry.limits.use[name]
}

/** The ports a pattern of `capabilities.net` reaches only by writing the port as one number in `entry`, none for an entry synced before they were recorded. */
export function reservedPortsOf (entry: Pick<CompatEntry, 'reservedPorts'> | undefined): readonly number[] {
  return entry?.reservedPorts ?? []
}

/** The most bytes a manifest may have in `entry` (`MAX_MANIFEST_BYTES` of the browser), or undefined for an entry synced before it was recorded. */
export function manifestBytesLimit (entry: CompatEntry): number | undefined {
  return entry.limits.manifestBytes
}

/** The bound of `PACKAGE_LIMITS` named `name` when the contracts have it. */
export function packageLimit (entry: CompatEntry, name: string): number | undefined {
  return entry.limits.package?.[name]
}

/** The hosting a declaration gets when it names none, in the words of `runnable`: `none` for the type that runs as a browser extension. */
export function effectiveHosting (entry: CompatEntry, type: string, hosting: unknown, hasCode: boolean): string | undefined {
  if (!(type in entry.defaultHosting)) return undefined
  const fallback = entry.defaultHosting[type]
  if (fallback === null) return 'none'
  if (typeof hosting === 'string') return hosting
  if (fallback === DATA_WHEN_NO_CODE) return hasCode ? 'page' : 'data'
  return fallback
}

/** Every property a type may carry in `entry`: the common ones and its own. */
export function propertiesOf (entry: CompatEntry, type: string): ShapeProperty[] | undefined {
  const own = entry.integrationShape.types[type]
  return own === undefined ? undefined : [...entry.integrationShape.base, ...own]
}
