// @ts-check
// What is taken from a program before it is served, and the compressed copies served beside it. Debug information and
// function names are of use to a developer alone: they are left in the file the developer built.
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const HEADER = 8
const CUSTOM = 0

/** @returns {[number, number]} the value and where it ends; throws past the end of the bytes or of 32 bits */
function leb (/** @type {Uint8Array} */ bytes, /** @type {number} */ at) {
  let value = 0
  for (let shift = 0; shift < 35; shift += 7) {
    const byte = bytes[at++]
    if (byte === undefined) break
    value += (byte & 127) * 2 ** shift
    if (byte < 128) return [value, at]
  }
  throw new Error('not a WebAssembly module: a length that does not end')
}

const unwanted = (/** @type {string} */ name) => name.startsWith('.debug') || name === 'name' || name === 'producers' || name === 'sourceMappingURL' || name === 'external_debug_info'

/** The module without its debug information and names; the same bytes where it holds none. */
export function strip (/** @type {Uint8Array} */ bytes) {
  const kept = [bytes.subarray(0, HEADER)]
  let left = false
  for (let at = HEADER; at < bytes.length;) {
    const id = bytes[at]
    const [size, body] = leb(bytes, at + 1)
    const end = body + size
    if (end > bytes.length) throw new Error('not a WebAssembly module: a section runs past the end')
    let drop = false
    if (id === CUSTOM) {
      const [length, from] = leb(bytes, body)
      drop = unwanted(new TextDecoder().decode(bytes.subarray(from, Math.min(from + length, end))))
    }
    if (drop) left = true
    else kept.push(bytes.subarray(at, end))
    at = end
  }
  return left ? new Uint8Array(Buffer.concat(kept)) : bytes
}

/** The largest file Orivon keeps for a site. */
export const MOST_ASSET = 64 * 1024 * 1024
/** The copies a server can send in place of `bytes`, by the ending of their names. */
export const gzipped = (/** @type {Uint8Array} */ bytes) => new Uint8Array(gzipSync(bytes, { level: 9 }))

export const brotlied = (/** @type {Uint8Array} */ bytes) => new Uint8Array(brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length, [constants.BROTLI_PARAM_LGWIN]: 24 } }))

/**
 * What a site of files no larger than `most` holds of the program: `ready` and its gzip copy; of one larger than a file
 * may be, the copy alone (`only`); where the copy is too large too, `built`, which each start then rewrites.
 */
export function carried (/** @type {Uint8Array} */ ready, /** @type {Uint8Array} */ built, /** @type {number} */ most, zip = gzipped) {
  for (const bytes of ready === built ? [ready] : [ready, built]) {
    const gzip = zip(bytes)
    if (bytes.length <= most) return { bytes, gzip, only: false }
    if (gzip.length <= most) return { bytes, gzip, only: true }
  }
  return undefined
}
