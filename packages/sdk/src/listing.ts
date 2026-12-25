// The Store listing of a packed bundle: what the publisher writes comes from the project file, what the bundle says about
// itself from its manifest and from `out/pack.json`, as the Store's own publish page assembles it. The Store's reader, synced
// beside this file, is the only judge of the result.
import { LIMITS } from 'orivon-contracts'
import { isFields, warning } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import type { ProjectSettings } from './project.ts'
import { isPlaceholderGit, parseGit } from './git-address.ts'
import { parseAddress } from './synced-store/address.js'
import { SCHEMA } from './synced-store/listing-schema.js'
import * as words from './words.ts'

export interface PackSummary {
  /** The root of the bundle as `pack` printed it. */
  cid: string
  /** `sha256:<64 hex>`: the `pkg-hash` of the listing. */
  bundleHash: string
}

export interface DraftInput {
  config: ProjectSettings
  manifest: Fields
  pack: PackSummary
  /** The id the Store's contract gives the listing; the Store fills in the real one. */
  interactionsId: number
  /** The version of this tool, which the default `reproduce` line names. */
  sdkVersion: string
}

/** The warning for the project's `listing.git` when it is a placeholder or an ssh address only its owner can clone; nothing for a public https address or none. */
export function gitFindings (config: ProjectSettings): Finding[] {
  const git = config.listing?.git
  if (git === undefined) return []
  if (isPlaceholderGit(git)) return [warning(words.PROJECT_FILE, words.gitPlaceholder(git))]
  return parseGit(git)?.kind === 'ssh' ? [warning(words.PROJECT_FILE, words.gitSsh(git))] : []
}

/** Each capability kind a listing names, with the place in the manifest's `capabilities` that asks for it. */
const KIND_PATHS: readonly (readonly [string, string])[] = [
  ['tcp.connect', 'net.tcp.connect'], ['tcp.listen.local', 'net.tcp.listen.local'], ['tcp.listen.network', 'net.tcp.listen.network'], ['tcp.router', 'net.tcp.router'],
  ['udp.bind.local', 'net.udp.bind.local'], ['udp.bind.network', 'net.udp.bind.network'], ['udp.send', 'net.udp.send'], ['udp.send.lan', 'net.udp.sendLan'], ['udp.discovery', 'net.udp.discovery'],
  ['https.connect', 'net.https.connect'], ['fs', 'fs'], ['id', 'id'], ['web.context', 'web.contexts'], ['web.embed', 'web.embed'],
  ['media.camera', 'media.camera'], ['media.microphone', 'media.microphone'], ['media.screen', 'media.screen'], ['clipboard.read', 'clipboard.read'],
  ['secrets', 'secrets'], ['trust.score', 'trust.score'], ['devices.hid', 'devices.hid'], ['integrations.list', 'integrations.list'], ['install.id', 'install.id']
]

/** A capability is asked for by a flag that is set, a list that is not empty, or a section that is there. */
const asked = (value: unknown): boolean => value === true || (Array.isArray(value) && value.length > 0) || isFields(value)

function at (root: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((found, key) => (isFields(found) ? found[key] : undefined), root)
}

/** Whether `capabilities.resources` asks for anything: Orivon grants it only for a number above what a site uses without asking. */
function asksResources (manifest: Fields): boolean {
  const declared = at(manifest['capabilities'], 'resources')
  return isFields(declared) && Object.entries(LIMITS.undeclaredResources).some(([member, safe]) => typeof declared[member] === 'number' && declared[member] > safe)
}

/** What a manifest asks the person to allow, as a listing names it: the capability kinds it holds, then the standards it lists. */
export function grantsOf (manifest: Fields): string[] {
  const kinds = KIND_PATHS.filter(([, path]) => asked(at(manifest['capabilities'], path))).map(([kind]) => kind)
  const standards = Array.isArray(manifest['standards']) ? manifest['standards'].filter((code): code is string => typeof code === 'string') : []
  return [...new Set([...kinds, ...(asksResources(manifest) ? ['resources'] : []), ...standards])]
}

interface Held {
  type: string
  name: string
  icon: string | undefined
}

/** The integrations the manifest declares, in order; an entry that is not an object with a type is left out, and the reader then refuses the types. */
function integrationsOf (manifest: Fields): Held[] {
  const declared = Array.isArray(manifest['integrations']) ? manifest['integrations'] as unknown[] : []
  const held: Held[] = []
  for (const raw of declared) {
    if (!isFields(raw) || typeof raw['type'] !== 'string') continue
    const name = typeof raw['name'] === 'string' ? raw['name'] : typeof raw['id'] === 'string' ? raw['id'] : ''
    held.push({ type: raw['type'], name, icon: typeof raw['icon'] === 'string' ? raw['icon'] : undefined })
  }
  return held
}

/** An address the Store can read, as the addresses of its protocol, or a file of the bundle, as its place under the bundle's CID. */
export function addressesOf (value: string, cid: string): Record<string, string> {
  const parsed = parseAddress(value)
  return parsed === null ? { ipfs: `ipfs://${cid}/${value}` } : { [parsed.protocol]: parsed.text }
}

/** The pictures the draft names: the one `picture` (the first integration's icon when the project names none) and each screenshot. */
export function pictureSources (config: ProjectSettings, manifest: Fields): { field: string, value: string }[] {
  const picture = config.listing?.picture ?? integrationsOf(manifest)[0]?.icon
  return [
    ...(picture === undefined ? [] : [{ field: 'picture', value: picture }]),
    ...(config.listing?.screenshots ?? []).map((value, index) => ({ field: `screenshots[${String(index)}]`, value }))
  ]
}

/** The listing the Store's publish page would build from this bundle and these fields, its keys in the order the Store documents them. */
export function buildListingDraft (input: DraftInput): Record<string, unknown> {
  const { config, manifest, pack } = input
  const listing = config.listing ?? {}
  const held = integrationsOf(manifest)
  const grants = grantsOf(manifest)
  const version = manifest['version']
  const pictures = pictureSources(config, manifest)
  const picture = pictures.find((one) => one.field === 'picture')
  const screenshots = pictures.filter((one) => one.field !== 'picture')
  const id = manifest['id']
  const reproduce = listing.reproduce ?? (listing.git === undefined || typeof version !== 'string' || typeof id !== 'string'
    ? undefined
    : words.listingReproduce(listing.git, version, id, input.sdkVersion, pack.cid, pack.bundleHash))
  const draft: Record<string, unknown> = {
    schema: SCHEMA,
    title: listing.title ?? manifest['name'],
    description: listing.description,
    picture: picture === undefined ? undefined : addressesOf(picture.value, pack.cid),
    download: { ipfs: `ipfs://${pack.cid}`, ...(listing.bzz === undefined ? {} : { bzz: listing.bzz }) },
    git: listing.git,
    reproduce,
    'pkg-hash': pack.bundleHash,
    interactionsId: input.interactionsId,
    package: manifest['id'],
    version,
    types: [...new Set(held.map((one) => one.type))],
    grants: grants.length === 0 ? undefined : grants,
    members: held.length > 1 ? held.map((one) => ({ type: one.type, name: one.name })) : undefined,
    screenshots: screenshots.length === 0 ? undefined : screenshots.map((one) => addressesOf(one.value, pack.cid)),
    license: listing.license,
    changelog: listing.changelog
  }
  return Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined))
}
