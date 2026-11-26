// The part of the small Orivon that holds the manifest's `capabilities`: the contracts' interfaces, and the four files of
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
  readonly devices?: DevicesCapability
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

export interface SecretsCapability {}

export interface TrustCapability { readonly score?: true }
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
import { readDevices } from './devices.js'
import { readEmbed } from './embed.js'
import { readMedia } from './media.js'

const CAPABILITIES_KEYS = ['net', 'fs', 'id', 'web', 'secrets', 'media', 'trust', 'devices', 'protocols']
const NET_KEYS = ['tcp', 'udp', 'https', 'concurrentSockets']
const TCP_KEYS = ['connect', 'listen']
const UDP_KEYS = ['bind', 'send']
const BIND_SCOPES_KEYS = ['local', 'network']
const HTTPS_KEYS = ['connect']
const FS_KEYS = ['quotaBytes']
const ID_CAPABILITY_KEYS = ['curves']
const WEB_CAPABILITY_KEYS = ['contexts', 'embed']
/** Presence alone is the ask. */
const SECRETS_CAPABILITY_KEYS: string[] = []
const TRUST_CAPABILITY_KEYS = ['score']

export const readers = [CAPABILITIES_KEYS, NET_KEYS, TCP_KEYS, UDP_KEYS, BIND_SCOPES_KEYS, HTTPS_KEYS, FS_KEYS, ID_CAPABILITY_KEYS, WEB_CAPABILITY_KEYS, SECRETS_CAPABILITY_KEYS, TRUST_CAPABILITY_KEYS, readDevices, readEmbed, readMedia]
export type Read = Capabilities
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

export const EMBED_SOURCE = `const EMBED_CAPABILITY_KEYS = ['origins']

export function readEmbed (raw: unknown): readonly string[] {
  return raw === undefined ? [] : EMBED_CAPABILITY_KEYS
}
`

/** What the generators read of the fixture's four files, level by level. */
export const FIXTURE_CAPABILITIES_SHAPE = {
  keys: ['net', 'fs', 'id', 'web', 'secrets', 'media', 'trust', 'devices', 'protocols'],
  below: {
    net: {
      keys: ['tcp', 'udp', 'https', 'concurrentSockets'],
      below: {
        tcp: { keys: ['connect', 'listen'], below: { listen: { keys: ['local', 'network'] } } },
        udp: { keys: ['bind', 'send'], below: { bind: { keys: ['local', 'network'] } } },
        https: { keys: ['connect'] }
      }
    },
    fs: { keys: ['quotaBytes'] },
    id: { keys: ['curves'] },
    web: { keys: ['contexts', 'embed'], below: { embed: { keys: ['origins'] } } },
    secrets: { keys: [] },
    media: { keys: ['camera', 'microphone', 'screen'] },
    trust: { keys: ['score'] },
    devices: { keys: ['hid'], below: { hid: { keys: ['vendorId', 'productId', 'usagePage', 'usage'], list: true } } }
  }
}
