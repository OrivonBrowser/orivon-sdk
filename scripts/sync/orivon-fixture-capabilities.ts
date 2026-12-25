// The part of the small Orivon that holds the manifest's `capabilities`: the contracts' interfaces, and the files of
// the browser's manifest folder that list the keys each level accepts, with the shapes the generators read (the key
// lists, and which of them say where a level lies) and none of the code around them.

export const CONTRACTS_CAPABILITIES = `export type Pattern = string

export interface Capabilities {
  readonly net?: NetCapability
  readonly fs?: FsCapability
  readonly id?: IdCapability
  readonly web?: WebCapability
  readonly media?: MediaCapability
  /** Declared in the contract, and refused by the browser's reader until the capability has a door. */
  readonly clipboard?: ClipboardCapability
  readonly secrets?: SecretsCapability
  readonly trust?: TrustCapability
  readonly fetch?: FetchCapability
  readonly integrations?: IntegrationsCapability
  readonly install?: InstallCapability
  readonly devices?: DevicesCapability
  readonly resources?: ResourcesCapability
  readonly protocols?: readonly string[]
}

export interface NetCapability {
  readonly tcp?: TcpCapability
  readonly udp?: UdpCapability
  readonly https?: HttpsCapability
  readonly concurrentSockets?: number
}

export interface TcpCapability {
  readonly connect?: readonly Pattern[]
  readonly listen?: BindScopes
}

export interface UdpCapability {
  readonly bind?: BindScopes
  readonly send?: readonly Pattern[]
  readonly discovery?: true
}

export interface BindScopes {
  readonly local?: readonly Pattern[]
  readonly network?: readonly Pattern[]
}

export interface HttpsCapability {
  readonly connect?: readonly Pattern[]
}

export interface FsCapability {
  readonly quotaBytes?: number
}

export interface IdCapability {
  readonly curves?: readonly string[]
}

export interface WebCapability {
  readonly contexts?: readonly string[]
  readonly embed?: EmbedCapability
}

export interface MediaCapability {
  readonly camera?: true
  readonly microphone?: true
  readonly screen?: true
}

export interface ClipboardCapability {
  readonly read?: true
}

export interface ResourcesCapability {
  readonly openFiles?: number
  readonly threads?: number
}

export interface SecretsCapability {}

export interface TrustCapability { readonly score?: true }
export interface IntegrationsCapability { readonly list?: true }
export interface InstallCapability { readonly id?: true }
export interface FetchCapability {}

  readonly pack: string
  readonly entries: readonly string[]
}
`

export const CONTRACTS_DEVICES = `export interface HidDeviceFilter {
  readonly vendorId: number
  readonly productId?: number
  readonly usagePage?: number
  readonly usage?: number
}

export interface DevicesCapability {
  readonly hid: readonly HidDeviceFilter[]
}
`

export const CONTRACTS_EMBED = `export interface EmbedCapability {
  readonly origins: readonly string[]
}
`

/** The lists of the browser's capabilities.ts, each as that file writes it. */
export const CAPABILITIES_SOURCE = `import type { Capabilities } from '../../contracts/index.js'
import { readBrowserReads } from './browser-reads.js'
import { readDevices } from './devices.js'
import { readWeb } from './web.js'
import { readResources } from './resources.js'
import { readMedia } from './media.js'
import { readPresenceCapabilities } from './presence-capabilities.js'

const CAPABILITIES_KEYS = ['net', 'fs', 'id', 'web', 'secrets', 'media', 'trust', 'fetch', 'integrations', 'install', 'devices', 'resources', 'protocols']
const NET_KEYS = ['tcp', 'udp', 'https', 'concurrentSockets']
const TCP_KEYS = ['connect', 'listen']
const UDP_KEYS = ['bind', 'send', 'discovery']
const BIND_SCOPES_KEYS = ['local', 'network']
const HTTPS_KEYS = ['connect']
const FS_KEYS = ['quotaBytes']
const ID_CAPABILITY_KEYS = ['curves']

export const readers = [CAPABILITIES_KEYS, NET_KEYS, TCP_KEYS, UDP_KEYS, BIND_SCOPES_KEYS, HTTPS_KEYS, FS_KEYS, ID_CAPABILITY_KEYS, readBrowserReads, readDevices, readResources, readWeb, readMedia, readPresenceCapabilities]
export type Read = Capabilities
`

/** The capabilities a manifest declares by presence alone: a list of no keys, and one of one. */
export const PRESENCE_SOURCE = `/** The parity guard reads these lists against the contract's interfaces. */
const SECRETS_CAPABILITY_KEYS: string[] = []
const TRUST_CAPABILITY_KEYS = ['score']
const FETCH_CAPABILITY_KEYS: string[] = []

export function readPresenceCapabilities (): readonly string[][] {
  return [SECRETS_CAPABILITY_KEYS, TRUST_CAPABILITY_KEYS, FETCH_CAPABILITY_KEYS]
}
`

/** The two declarations that let a page read the browser's own facts: lists written with `as const`, one flag each. */
export const BROWSER_READS_SOURCE = `const INTEGRATIONS_CAPABILITY_KEYS = ['list'] as const
const INSTALL_CAPABILITY_KEYS = ['id'] as const

export function readBrowserReads (): readonly (readonly string[])[] {
  return [INTEGRATIONS_CAPABILITY_KEYS, INSTALL_CAPABILITY_KEYS]
}
`

export const MEDIA_SOURCE = `/** The parity guard reads this list against the contract's MediaCapability. */
const MEDIA_CAPABILITY_KEYS = ['camera', 'microphone', 'screen'] as const

export function readMedia (raw: unknown): readonly string[] {
  return raw === undefined ? [] : MEDIA_CAPABILITY_KEYS
}
`

export const DEVICES_SOURCE = `const DEVICES_CAPABILITY_KEYS = ['hid']
const HID_DEVICE_FILTER_KEYS = ['vendorId', 'productId', 'usagePage', 'usage']

export function readDevices (raw: unknown): readonly string[] {
  return raw === undefined ? [] : [...DEVICES_CAPABILITY_KEYS, ...HID_DEVICE_FILTER_KEYS]
}
`

export const WEB_SOURCE = `import { readEmbed } from './embed.js'

const WEB_CAPABILITY_KEYS = ['contexts', 'embed']

export function readWeb (raw: unknown): readonly string[] {
  return raw === undefined ? [] : [...WEB_CAPABILITY_KEYS, ...readEmbed(raw)]
}
`

export const RESOURCES_SOURCE = `const RESOURCES_KEYS = ['openFiles', 'threads']

export function readResources (raw: unknown): readonly string[] {
  return raw === undefined ? [] : RESOURCES_KEYS
}
`

export const EMBED_SOURCE = `const EMBED_CAPABILITY_KEYS = ['origins']

export function readEmbed (raw: unknown): readonly string[] {
  return raw === undefined ? [] : EMBED_CAPABILITY_KEYS
}
`

/** What the generators read of the fixture's six files, level by level. */
export const FIXTURE_CAPABILITIES_SHAPE = {
  keys: ['net', 'fs', 'id', 'web', 'secrets', 'media', 'trust', 'fetch', 'integrations', 'install', 'devices', 'resources', 'protocols'],
  below: {
    net: {
      keys: ['tcp', 'udp', 'https', 'concurrentSockets'],
      below: {
        tcp: { keys: ['connect', 'listen'], below: { listen: { keys: ['local', 'network'] } } },
        udp: { keys: ['bind', 'send', 'discovery'], below: { bind: { keys: ['local', 'network'] } } },
        https: { keys: ['connect'] }
      }
    },
    fs: { keys: ['quotaBytes'] },
    id: { keys: ['curves'] },
    web: { keys: ['contexts', 'embed'], below: { embed: { keys: ['origins'] } } },
    secrets: { keys: [] },
    media: { keys: ['camera', 'microphone', 'screen'] },
    trust: { keys: ['score'] },
    fetch: { keys: [] },
    integrations: { keys: ['list'] },
    install: { keys: ['id'] },
    devices: { keys: ['hid'], below: { hid: { keys: ['vendorId', 'productId', 'usagePage', 'usage'], list: true } } },
    resources: { keys: ['openFiles', 'threads'] }
  }
}
