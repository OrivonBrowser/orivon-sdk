// The keys the browser's manifest reader accepts at each level of `capabilities`, read from the files of its manifest
// folder that list them (the sync records those files) and checked against the contracts' own interfaces. The reader
// refuses the whole manifest for a key it does not list, so a check that does not know the lists cannot say what the browser says.
// Each list is read from the syntax tree; a list that is gone or changed, a list the generator does not place, and a
// level whose contract type is an object with no list recorded for it stop the sync.
import ts from 'typescript'
import type { SourceText } from './compat-contracts.ts'
import { declaredOnce, indexContracts, plainReference, withoutList } from './contract-types.ts'
import type { ContractIndex } from './contract-types.ts'
import { constInitializer, fail, nameOf, parseSource, stringList } from './ts-source.ts'

export const CAPABILITIES_SOURCE = 'src/loader/manifest/capabilities.ts'
export const MEDIA_SOURCE = 'src/loader/manifest/media.ts'
export const DEVICES_SOURCE = 'src/loader/manifest/devices.ts'
export const EMBED_SOURCE = 'src/loader/manifest/embed.ts'
export const WEB_SOURCE = 'src/loader/manifest/web.ts'
export const RESOURCES_SOURCE = 'src/loader/manifest/resources.ts'
/** `secrets`, `trust` and `fetch`: the capabilities a manifest declares by presence. */
export const PRESENCE_SOURCE = 'src/loader/manifest/presence-capabilities.ts'
/** `integrations` and `install`: the two that let a page read the browser's own facts. */
export const BROWSER_READS_SOURCE = 'src/loader/manifest/browser-reads.ts'

/** The Orivon files the key lists are read from, as the sync records them. */
export const CAPABILITY_SOURCES = [CAPABILITIES_SOURCE, MEDIA_SOURCE, DEVICES_SOURCE, EMBED_SOURCE, PRESENCE_SOURCE, BROWSER_READS_SOURCE, WEB_SOURCE, RESOURCES_SOURCE] as const

/** The text of each file of `CAPABILITY_SOURCES`, by its path in Orivon. */
export type CapabilitySources = Readonly<Record<string, string>>

export interface CapabilityLevel {
  /** The members the browser accepts here, in the order its list gives them. */
  keys: string[]
  /** The value here is a list of objects that each hold these keys, not one object. */
  list?: true
  /** The levels under the members that are objects, by member. */
  below?: Record<string, CapabilityLevel>
}

interface Place {
  /** The members to follow from `capabilities` to this level. */
  path: readonly string[]
  source: string
  /** The constant of `source` that holds the keys. */
  list: string
  /** The value at the path is a list of objects, not one. */
  entries?: true
}

/** Where each list belongs. The contracts say which interface lies at a path and whether it is a list, and the lists say what the path accepts. */
const PLACES: readonly Place[] = [
  { path: [], source: CAPABILITIES_SOURCE, list: 'CAPABILITIES_KEYS' },
  { path: ['net'], source: CAPABILITIES_SOURCE, list: 'NET_KEYS' },
  { path: ['net', 'tcp'], source: CAPABILITIES_SOURCE, list: 'TCP_KEYS' },
  { path: ['net', 'tcp', 'listen'], source: CAPABILITIES_SOURCE, list: 'BIND_SCOPES_KEYS' },
  { path: ['net', 'udp'], source: CAPABILITIES_SOURCE, list: 'UDP_KEYS' },
  { path: ['net', 'udp', 'bind'], source: CAPABILITIES_SOURCE, list: 'BIND_SCOPES_KEYS' },
  { path: ['net', 'https'], source: CAPABILITIES_SOURCE, list: 'HTTPS_KEYS' },
  { path: ['fs'], source: CAPABILITIES_SOURCE, list: 'FS_KEYS' },
  { path: ['id'], source: CAPABILITIES_SOURCE, list: 'ID_CAPABILITY_KEYS' },
  { path: ['web'], source: WEB_SOURCE, list: 'WEB_CAPABILITY_KEYS' },
  { path: ['web', 'embed'], source: EMBED_SOURCE, list: 'EMBED_CAPABILITY_KEYS' },
  { path: ['secrets'], source: PRESENCE_SOURCE, list: 'SECRETS_CAPABILITY_KEYS' },
  { path: ['media'], source: MEDIA_SOURCE, list: 'MEDIA_CAPABILITY_KEYS' },
  { path: ['trust'], source: PRESENCE_SOURCE, list: 'TRUST_CAPABILITY_KEYS' },
  { path: ['fetch'], source: PRESENCE_SOURCE, list: 'FETCH_CAPABILITY_KEYS' },
  { path: ['integrations'], source: BROWSER_READS_SOURCE, list: 'INTEGRATIONS_CAPABILITY_KEYS' },
  { path: ['install'], source: BROWSER_READS_SOURCE, list: 'INSTALL_CAPABILITY_KEYS' },
  { path: ['devices'], source: DEVICES_SOURCE, list: 'DEVICES_CAPABILITY_KEYS' },
  { path: ['devices', 'hid'], source: DEVICES_SOURCE, list: 'HID_DEVICE_FILTER_KEYS', entries: true },
  { path: ['resources'], source: RESOURCES_SOURCE, list: 'RESOURCES_KEYS' }
]

const ROOT_INTERFACE = 'Capabilities'
const KEY_LIST = /_KEYS$/

const where = (path: readonly string[]): string => ['capabilities', ...path].join('.')

/** The names of the top-level constants of `source` that end in `_KEYS`. */
function keyListNames (source: ts.SourceFile): string[] {
  const names: string[] = []
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && KEY_LIST.test(declaration.name.text)) names.push(declaration.name.text)
    }
  }
  return names
}

function readLists (sources: CapabilitySources): Map<Place, string[]> {
  const parsed = new Map<string, ts.SourceFile>()
  for (const path of CAPABILITY_SOURCES) {
    const text = sources[path]
    if (text === undefined) return fail(path, 'was not recorded, and the keys `capabilities` accepts are read from it')
    parsed.set(path, parseSource(text, path))
  }
  for (const [path, source] of parsed) {
    const placed = new Set(PLACES.filter((place) => place.source === path).map((place) => place.list))
    const unplaced = keyListNames(source).find((name) => !placed.has(name))
    if (unplaced !== undefined) return fail(path, `declares ${unplaced}, a list of keys that the generator does not place in \`capabilities\``)
  }
  const lists = new Map<Place, string[]>()
  for (const place of PLACES) {
    const initializer = constInitializer(parsed.get(place.source) as ts.SourceFile, place.list)
    if (initializer === undefined) return fail(place.source, `has no \`const ${place.list}\`, the keys of ${where(place.path)}`)
    lists.set(place, stringList(initializer, place.source, place.list))
  }
  return lists
}

interface Member {
  name: string
  type: ts.TypeNode
}

function membersOf (index: ContractIndex, name: string): Member[] {
  const declared = declaredOnce(index.interfaces, name, 'interface')
  if (declared === undefined) return fail('packages/contracts/src', `declares no interface ${name}, which \`capabilities\` is read through`)
  if (declared.node.heritageClauses !== undefined) return fail(declared.file, `interface ${name} extends another, which the \`capabilities\` reader does not follow`)
  return declared.node.members.map((member) => {
    const memberName = ts.isPropertySignature(member) ? nameOf(member.name) : undefined
    if (!ts.isPropertySignature(member) || memberName === undefined || member.type === undefined) return fail(declared.file, `interface ${name} has a member that is not a typed property`)
    return { name: memberName, type: member.type }
  })
}

/** What a member's type is, for the walk: a list of objects or one object by the interface's name, an inline object, or something that holds no keys. */
function objectOf (index: ContractIndex, type: ts.TypeNode): { interfaceName?: string, inline?: true, list: boolean } {
  const { type: inner, list } = withoutList(type)
  if (ts.isTypeLiteralNode(inner)) return { inline: true, list }
  const name = plainReference(inner)
  return name !== undefined && index.interfaces.has(name) ? { interfaceName: name, list } : { list }
}

const samePath = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((step, at) => step === b[at])

function levelAt (place: Place, lists: ReadonlyMap<Place, string[]>, index: ContractIndex, interfaceName: string, reached: Set<Place>): CapabilityLevel {
  reached.add(place)
  const keys = lists.get(place) as string[]
  const members = membersOf(index, interfaceName)
  const missing = keys.find((key) => !members.some((member) => member.name === key))
  if (missing !== undefined) return fail(place.source, `${place.list} lists "${missing}" for ${where(place.path)}, which interface ${interfaceName} does not declare`)
  const below: Record<string, CapabilityLevel> = {}
  for (const key of keys) {
    const path = [...place.path, key]
    const object = objectOf(index, (members.find((candidate) => candidate.name === key) as Member).type)
    const next = PLACES.find((candidate) => samePath(candidate.path, path))
    if (object.inline === true) return fail(place.source, `${where(path)} is an inline object type in the contracts, which the generator does not read`)
    if (object.interfaceName === undefined) {
      if (next !== undefined) return fail(place.source, `${where(path)} has a list of keys, ${next.list}, and the contracts type it as no interface`)
      continue
    }
    if (next === undefined) return fail(place.source, `${where(path)} is an object (${object.interfaceName}) in the contracts, and no list of its keys is recorded for it`)
    if (object.list !== (next.entries === true)) return fail(next.source, `${next.list} is the keys of ${object.list ? 'each entry of a list' : 'one object'} in the contracts at ${where(path)}, and the generator reads it the other way`)
    below[key] = levelAt(next, lists, index, object.interfaceName, reached)
  }
  return { keys, ...(place.entries === true ? { list: true as const } : {}), ...(Object.keys(below).length > 0 ? { below } : {}) }
}

/** The shape of `capabilities` at the Orivon the sources are from: the keys each level accepts. */
export function readCapabilitiesShape (sources: CapabilitySources, contracts: readonly SourceText[]): CapabilityLevel {
  const lists = readLists(sources)
  const reached = new Set<Place>()
  const shape = levelAt(PLACES[0] as Place, lists, indexContracts(contracts), ROOT_INTERFACE, reached)
  const lost = PLACES.find((place) => !reached.has(place))
  if (lost !== undefined) return fail(lost.source, `${lost.list} is the keys of ${where(lost.path)}, which the list one level up no longer reaches`)
  return shape
}
