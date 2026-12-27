// The bytes `release ipns` is made of, held to the ones Kubo writes: the name of a key, its key file and its record;
// and the ZIP and file name of the package.
import { createPublicKey, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { decodeKeyFile, encodeKeyFile, nameOf, newKey, publicKeyInName, signRecord } from '../src/release/ipns.ts'
import { packageName } from '../src/release/package.ts'
import { zipStored } from '../src/release/zip.ts'
import { VECTOR, VECTOR_PATH } from './release-vectors.ts'
import { unzip } from './release-unzip.ts'

const base64 = (text: string): Buffer => Buffer.from(text, 'base64')

describe.each([VECTOR, VECTOR_PATH])('the key and record Kubo made as $name', (vector) => {
  const key = decodeKeyFile(base64(vector.keyFile))

  it('reads the key file, names it as Kubo does and writes it back byte for byte', () => {
    expect(key).toBeDefined()
    if (key === undefined) return
    expect(nameOf(key.publicKey)).toBe(vector.name)
    expect(publicKeyInName(vector.name)).toEqual(key.publicKey)
    expect(encodeKeyFile(key)).toEqual(base64(vector.keyFile))
  })

  it('writes the record byte for byte', () => {
    if (key === undefined) return
    const record = signRecord(key, { value: vector.value, validity: vector.validity, ttlSeconds: vector.ttlMs / 1000, sequence: vector.sequence })
    expect(record.toString('base64')).toBe(vector.record)
  })
})

describe('a new key', () => {
  it('round trips through its file and its name', () => {
    const key = newKey()
    expect(decodeKeyFile(encodeKeyFile(key))).toEqual(key)
    expect(publicKeyInName(nameOf(key.publicKey))).toEqual(key.publicKey)
    expect(nameOf(key.publicKey)).toMatch(/^k51qzi5uqu5d/)
  })

  it('signs with a signature its public key verifies', () => {
    const key = newKey()
    const record = signRecord(key, { value: '/ipfs/x', validity: '2036-01-01T00:00:00.000Z', ttlSeconds: 300, sequence: 70000 })
    // The last field is the signed data (9), the one before it the V2 signature (8).
    const at = record.lastIndexOf(Buffer.from([0x42, 0x40]))
    const signature = record.subarray(at + 2, at + 66)
    const data = record.subarray(at + 66 + 2)
    const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key.publicKey.toString('base64url') }, format: 'jwk' })
    expect(verify(null, Buffer.concat([Buffer.from('ipns-signature:'), data]), publicKey, signature)).toBe(true)
  })

  it('is not read from a damaged file, and a name that is no Ed25519 name has no key', () => {
    const file = encodeKeyFile(newKey())
    file[file.length - 1] = (file.at(-1) ?? 0) ^ 1
    expect(decodeKeyFile(file)).toBeUndefined()
    for (const text of ['', 'bafybeiab4vfhk5ds6opqzurbpmkirca2giohrmy25m4bcdvtlhiicygqsu', `k${'1'.repeat(61)}`, `${VECTOR.name}x`]) expect(publicKeyInName(text)).toBeUndefined()
  })
})

describe('the package', () => {
  it('is a ZIP that reads back, the same bytes for the same files', () => {
    const files = [{ name: 'a.json', bytes: Buffer.from('{}') }, { name: 'blocks/b.car', bytes: Buffer.alloc(70000, 7) }]
    const zip = zipStored(files)
    expect(unzip(zip)).toEqual(files)
    expect(zipStored(files)).toEqual(zip)
  })

  it('is named from the site and the day, cleaned as Orivon Console cleans a name', () => {
    const now = new Date('2026-12-27T23:00:00.000Z')
    expect(packageName('My site: v2/é!', now)).toBe('My-site-v2-é-2026-12-27.orivon-console.zip')
    expect(packageName('..', now)).toBe('console-2026-12-27.orivon-console.zip')
  })
})
