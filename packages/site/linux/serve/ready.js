// @ts-check
// A program rewritten once as its site is built, so that no start has to and the browser compiles it while it arrives.
// What does the rewriting is the program host's, bundled from the orivon-shim the site is built on (build/bundle.js).
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The name of the section the rewriting marks a program with, the first of the module. */
const MARK = Buffer.from('orivon.runnable')
/** After the module's header: a custom section (0), its size, and the length of its name. */
const NAME_AT = 11

/** Whether an Orivon host rewrote the program ahead, this one or an older. */
export const isReady = (/** @type {Uint8Array} */ bytes) =>
  bytes[8] === 0 && Buffer.from(bytes.subarray(NAME_AT, NAME_AT + MARK.length)).equals(MARK)

/** The program as the host of this site would have it. One it finds nothing to change in is answered as it is. */
export async function madeReady (/** @type {Uint8Array} */ bytes, /** @type {string} */ built) {
  const { runnable } = await import(pathToFileURL(join(built, 'lib/runnable.js')).href)
  // A Buffer writes itself as text, where the host compares a function's bytes as the list a Uint8Array writes.
  const plain = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const made = /** @type {Uint8Array} */ (runnable(plain))
  return made === plain ? bytes : made
}

/** A program that an older host rewrote, as the host of this site has it; any other file, and one that cannot be read, as it is. */
export async function renewed (/** @type {Uint8Array} */ bytes, /** @type {string} */ built) {
  return isReady(bytes) ? await madeReady(bytes, built).catch(() => bytes) : bytes
}
