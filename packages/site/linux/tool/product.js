// @ts-check
// The program a build made: the WebAssembly files of the build tree that can be run, objects and libraries left out.
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'

const WASM = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])
const SKIP = /^(CMakeFiles|meson-private|node_modules|dist|orivon-libs|program|CMakeScratch|\..*)$|\.p$/

/** A relocatable object carries a custom section named "linking"; a program does not. */
function isProgram (/** @type {string} */ path) {
  const file = openSync(path, 'r')
  try {
    const head = Buffer.alloc(8)
    if (readSync(file, head, 0, 8, 0) !== 8 || !head.equals(WASM)) return false
    const size = statSync(path).size
    for (let at = 8; at < size;) {
      const some = Buffer.alloc(24)
      readSync(file, some, 0, 24, at)
      let length = 0; let shift = 0; let i = 1
      for (;;) { const byte = /** @type {number} */ (some[i++]); length += (byte & 127) * 2 ** shift; shift += 7; if (byte < 128) break }
      if (some[0] === 0 && some.subarray(i + 1, i + 1 + /** @type {number} */ (some[i])).toString() === 'linking') return false
      at += i + length
    }
    return true
  } finally {
    closeSync(file)
  }
}

/** @returns {string[]} */
export function programs (/** @type {string} */ dir, since = 0, below = '') {
  return readdirSync(join(dir, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`
    if (entry.isDirectory()) return SKIP.test(entry.name) ? [] : programs(dir, since, path)
    if (!entry.isFile() || /\.(o|obj|a|so|wo)$/.test(entry.name)) return []
    const at = join(dir, path)
    return statSync(at).mtimeMs >= since && isProgram(at) ? [path] : []
  })
}

/** The one to ship: what was asked for, or the only one, or the one with the project's name. */
export function choose (/** @type {string[]} */ found, /** @type {string | undefined} */ name, /** @type {string} */ project) {
  const base = (/** @type {string} */ path) => String(path.split('/').pop()).replace(/\.wasm$/, '')
  if (name !== undefined) return found.find((path) => path === name || base(path) === name.replace(/\.wasm$/, ''))
  if (found.length === 1) return found[0]
  const named = found.filter((path) => base(path).toLowerCase() === project.toLowerCase())
  return named.length === 1 ? named[0] : undefined
}
