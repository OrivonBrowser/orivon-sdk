// A reader of the stored ZIP `release` writes, for the specs: each entry from the central directory, its checksum held.
import { crc32 } from 'node:zlib'
import type { ZipEntry } from '../src/release/zip.ts'

export function unzip (zip: Buffer): ZipEntry[] {
  const end = zip.length - 22
  if (zip.readUInt32LE(end) !== 0x06054b50) throw new Error('no end record')
  let at = zip.readUInt32LE(end + 16)
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    const size = zip.readUInt32LE(at + 20)
    const named = zip.readUInt16LE(at + 28)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.subarray(at + 46, at + 46 + named).toString()
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const bytes = Buffer.from(zip.subarray(start, start + size))
    if (crc32(bytes) !== zip.readUInt32LE(at + 16)) throw new Error(`bad checksum of ${name}`)
    at += 46 + named
    return { name, bytes }
  })
}
