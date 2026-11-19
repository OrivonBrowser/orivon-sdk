// What an address is, as far as the store reads one: parsed into parts, never fetched. Four protocols can be verified from the
// bytes (`ipfs`, `bzz`, `ethfs`) or from a signature (`ipns`, which only names where a listing's metadata is read); an `https`
// address is parsed so that it can be shown and is never read. Pure.

/** @typedef {'ipfs' | 'bzz' | 'ethfs' | 'ipns' | 'https'} Protocol */
/** @typedef {{ protocol: Protocol, root: string, path: string, text: string }} Address `text` is the one spelling of it the store keeps */

/** The protocols whose bytes the store checks against the address that names them. */
export const VERIFIABLE = Object.freeze(['ipfs', 'bzz', 'ethfs'])

/** The file a listing's metadata is, in the folder an IPNS name or a Swarm feed points at; an EthFS pointer is the file itself. */
export const LISTING_FILE = 'listing.json'
/** The file of a bundle that says what it is (the app manifest). */
export const MANIFEST_FILE = '.well-known/orivon.json'

const MAX_ADDRESS = 2048
const MAX_PATH = 1024
const MAX_SEGMENTS = 16
const MAX_CID_TEXT = 120
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'
/** A segment of a path inside content: no `%`, `?`, `#`, slash or space, so a path is spelled one way and read as spelled. */
const SEGMENT = /^[A-Za-z0-9._~@+=,-]{1,255}$/
const SWARM_REFERENCE = /^[0-9a-f]{64}$/
const POINTER = /^0x[0-9a-fA-F]{40}$/
/** The shapes an IPNS name takes: a libp2p key as a base36 or base32 CID, or as a base58 multihash. */
const IPNS_KEY = /^(?:k[0-9a-z]{40,100}|b[a-z2-7]{40,100}|12D3Koo[1-9A-HJ-NP-Za-km-z]{30,60}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/
const UNSAFE = /[\x00-\x20\x7f-\x9f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/

/** @param {string} text lower-case base32 without padding @returns {Uint8Array | null} null when it is not canonical */
function base32Decode (text) {
  let bits = 0
  let value = 0
  /** @type {number[]} */
  const out = []
  for (const letter of text) {
    const index = BASE32.indexOf(letter)
    if (index < 0) return null
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >> bits) & 0xff)
      value &= (1 << bits) - 1
    }
  }
  return value === 0 ? Uint8Array.from(out) : null
}

/** @param {Uint8Array} bytes @param {number} at @returns {{ value: number, next: number } | null} */
function varint (bytes, at) {
  let value = 0
  for (let step = 0; step < 5; step++) {
    const byte = bytes[at + step]
    if (byte === undefined) return null
    value += (byte & 0x7f) * 2 ** (7 * step)
    if ((byte & 0x80) === 0) return { value, next: at + step + 1 }
  }
  return null
}

/**
 * Whether `text` is a CID of version 1 in base32, spelled the one way the browser reads: a version, a codec, a multihash of the
 * length it says and nothing after it.
 * @param {unknown} text
 * @returns {text is string}
 */
export function isCid (text) {
  if (typeof text !== 'string' || text.length < 8 || text.length > MAX_CID_TEXT || text[0] !== 'b') return false
  const bytes = base32Decode(text.slice(1))
  if (bytes === null || bytes[0] !== 1) return false
  const codec = varint(bytes, 1)
  const code = codec === null ? null : varint(bytes, codec.next)
  const size = code === null ? null : varint(bytes, code.next)
  return size !== null && size.value >= 1 && size.value <= 64 && size.next + size.value === bytes.length
}

/** @param {string} path a path as it follows the root, with its leading slash @returns {boolean} */
function isPath (path) {
  if (path === '') return true
  if (path.length > MAX_PATH || path[0] !== '/') return false
  const segments = path.slice(1).split('/')
  return segments.length <= MAX_SEGMENTS && segments.every((segment) => segment !== '.' && segment !== '..' && SEGMENT.test(segment))
}

/** @param {string} text @returns {Address | null} */
function httpsAddress (text) {
  if (UNSAFE.test(text)) return null
  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname === '' || url.username !== '' || url.password !== '') return null
  return { protocol: 'https', root: url.host, path: '', text }
}

/**
 * The parts of an address the store knows: `ipfs://<cid>[/path]`, `ipns://<key>[/path]`, `bzz://<64 hex>[/path]`,
 * `ethfs:0x<40 hex>` and `https://...`. Anything else, an encrypted Swarm reference and a CIDv0 included, is null.
 * @param {unknown} text
 * @returns {Address | null}
 */
export function parseAddress (text) {
  if (typeof text !== 'string' || text === '' || text.length > MAX_ADDRESS) return null
  if (text.startsWith('https://')) return httpsAddress(text)
  if (text.startsWith('ethfs:')) {
    const pointer = text.slice('ethfs:'.length)
    return POINTER.test(pointer) ? { protocol: 'ethfs', root: pointer.toLowerCase(), path: '', text: `ethfs:${pointer.toLowerCase()}` } : null
  }
  const match = /^(ipfs|ipns|bzz):\/\/([^/]+)(\/.*)?$/.exec(text)
  if (match === null) return null
  const protocol = /** @type {'ipfs' | 'ipns' | 'bzz'} */ (match[1])
  const root = match[2] ?? ''
  const path = match[3] ?? ''
  const rooted = protocol === 'ipfs' ? isCid(root) : protocol === 'bzz' ? SWARM_REFERENCE.test(root) : IPNS_KEY.test(root)
  return rooted && isPath(path) ? { protocol, root, path, text: `${protocol}://${root}${path}` } : null
}

/**
 * Where a listing's metadata is read, from the `metadataUri` the contract holds: `ipns://<key>` and `bzz://<feed manifest>` name
 * a folder that holds `listing.json`, and `ethfs:<pointer>` is the file itself.
 * @param {unknown} uri
 * @returns {{ kind: 'ipns' | 'swarm-feed' | 'ethfs', address: string } | null}
 */
export function metadataSource (uri) {
  const parsed = parseAddress(uri)
  if (parsed === null || parsed.path !== '') return null
  if (parsed.protocol === 'ipns') return { kind: 'ipns', address: `${parsed.text}/${LISTING_FILE}` }
  if (parsed.protocol === 'bzz') return { kind: 'swarm-feed', address: `${parsed.text}/${LISTING_FILE}` }
  return parsed.protocol === 'ethfs' ? { kind: 'ethfs', address: parsed.text } : null
}
