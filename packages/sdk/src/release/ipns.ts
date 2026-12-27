// An IPNS name, its Ed25519 key and its signed record, in the bytes Kubo reads and writes: the `k51...` name is a CIDv1
// of codec libp2p-key in base36 with the public key inside; the key file is libp2p's cleartext protobuf, as
// `ipfs key export` writes it; the record carries the V1 copies and the V2 signature
// (https://specs.ipfs.tech/ipns/ipns-record/).
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'

export interface IpnsKey {
  /** The 32 bytes the private key is made from. */
  seed: Buffer
  publicKey: Buffer
}

/** DER of a PKCS#8 Ed25519 private key up to the seed. */
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex')
/** CIDv1, libp2p-key, identity multihash of 36 bytes: the protobuf `PublicKey { Type = Ed25519, Data = 32 bytes }`. */
const NAME_PREFIX = Buffer.from('0172002408011220', 'hex')
/** Protobuf `PrivateKey { Type = Ed25519, Data = 64 bytes }`, up to the seed and the public key. */
const KEY_FILE_PREFIX = Buffer.from('08011240', 'hex')
const NAME_TEXT = /^k[0-9a-z]{61}$/
const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz'

const privateKeyOf = (seed: Buffer): ReturnType<typeof createPrivateKey> =>
  createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' })

export const publicKeyOf = (seed: Buffer): Buffer => Buffer.from(createPublicKey(privateKeyOf(seed)).export({ format: 'jwk' }).x ?? '', 'base64url')

export function newKey (): IpnsKey {
  const seed = generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(PKCS8_PREFIX.length)
  return { seed: Buffer.from(seed), publicKey: publicKeyOf(seed) }
}

export function nameOf (publicKey: Buffer): string {
  let value = BigInt(`0x${Buffer.concat([NAME_PREFIX, publicKey]).toString('hex')}`)
  let text = ''
  for (; value > 0n; value /= 36n) text = BASE36.charAt(Number(value % 36n)) + text
  return `k${text}`
}

/** The public key inside an Ed25519 name, or undefined when `name` is not one in its `k51...` spelling. */
export function publicKeyInName (name: string): Buffer | undefined {
  if (!NAME_TEXT.test(name)) return undefined
  let value = 0n
  for (const character of name.slice(1)) value = value * 36n + BigInt(BASE36.indexOf(character))
  const hex = value.toString(16)
  const bytes = Buffer.from(hex.length % 2 === 0 ? hex : `0${hex}`, 'hex')
  const publicKey = bytes.subarray(NAME_PREFIX.length)
  return publicKey.length === 32 && bytes.subarray(0, NAME_PREFIX.length).equals(NAME_PREFIX) && nameOf(publicKey) === name ? publicKey : undefined
}

export const encodeKeyFile = (key: IpnsKey): Buffer => Buffer.concat([KEY_FILE_PREFIX, key.seed, key.publicKey])

/** The key a key file holds, or undefined when the bytes are no Ed25519 key file or its two halves do not belong together. */
export function decodeKeyFile (bytes: Buffer): IpnsKey | undefined {
  if (bytes.length !== KEY_FILE_PREFIX.length + 64 || !bytes.subarray(0, KEY_FILE_PREFIX.length).equals(KEY_FILE_PREFIX)) return undefined
  const seed = Buffer.from(bytes.subarray(4, 36))
  const publicKey = Buffer.from(bytes.subarray(36))
  return publicKeyOf(seed).equals(publicKey) ? { seed, publicKey } : undefined
}

function varint (value: bigint | number): Buffer {
  let rest = BigInt(value)
  const out: number[] = []
  for (; rest >= 0x80n; rest >>= 7n) out.push(Number(rest & 0x7fn) | 0x80)
  out.push(Number(rest))
  return Buffer.from(out)
}

const fieldVarint = (field: number, value: bigint | number): Buffer => Buffer.concat([varint(field << 3), varint(value)])
const fieldBytes = (field: number, bytes: Buffer): Buffer => Buffer.concat([varint((field << 3) | 2), varint(bytes.length), bytes])

/** A DAG-CBOR head: the major type, then the argument in its shortest form. */
function cborHead (major: number, value: bigint | number): Buffer {
  const n = BigInt(value)
  if (n < 24n) return Buffer.from([(major << 5) | Number(n)])
  const size = n < 0x100n ? 1 : n < 0x10000n ? 2 : n < 0x100000000n ? 4 : 8
  const out = Buffer.alloc(1 + size)
  out[0] = (major << 5) | (24 + Math.log2(size))
  for (let i = 0; i < size; i++) out[size - i] = Number((n >> BigInt(8 * i)) & 0xffn)
  return out
}

const cborText = (text: string): Buffer => Buffer.concat([cborHead(3, text.length), Buffer.from(text)])
const cborBytes = (bytes: Buffer): Buffer => Buffer.concat([cborHead(2, bytes.length), bytes])

export interface RecordFields {
  /** A path such as `/ipfs/<cid>`. */
  value: string
  /** When the record runs out, RFC 3339. */
  validity: string
  ttlSeconds: number
  sequence: number
}

/** The record signed by `key`, marshalled. */
export function signRecord (key: IpnsKey, fields: RecordFields): Buffer {
  const value = Buffer.from(fields.value)
  const validity = Buffer.from(fields.validity)
  const ttlNs = BigInt(fields.ttlSeconds) * 1_000_000_000n
  // DAG-CBOR orders map keys by length, then bytes.
  const data = Buffer.concat([
    cborHead(5, 5),
    cborText('TTL'), cborHead(0, ttlNs),
    cborText('Value'), cborBytes(value),
    cborText('Sequence'), cborHead(0, fields.sequence),
    cborText('Validity'), cborBytes(validity),
    cborText('ValidityType'), cborHead(0, 0)
  ])
  const privateKey = privateKeyOf(key.seed)
  const signatureV2 = sign(null, Buffer.concat([Buffer.from('ipns-signature:'), data]), privateKey)
  const signatureV1 = sign(null, Buffer.concat([value, validity, Buffer.from('EOL')]), privateKey)
  return Buffer.concat([
    fieldBytes(1, value), fieldBytes(2, signatureV1), fieldVarint(3, 0), fieldBytes(4, validity),
    fieldVarint(5, fields.sequence), fieldVarint(6, ttlNs), fieldBytes(8, signatureV2), fieldBytes(9, data)
  ])
}
