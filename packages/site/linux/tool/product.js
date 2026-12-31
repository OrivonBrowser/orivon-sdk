// @ts-check
// The program a build made: the WebAssembly files of the build tree that can be run, objects and libraries left out.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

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

/** An ELF or Mach-O file that is run: what a build that called the computer's own compiler left. */
function isNative (/** @type {string} */ path) {
  const file = openSync(path, 'r')
  try {
    const head = Buffer.alloc(18)
    if (readSync(file, head, 0, 18, 0) !== 18) return false
    if (head.readUInt32BE(0) === 0x7f454c46) return head.readUInt16LE(16) === 2 || head.readUInt16LE(16) === 3
    return head.readUInt32LE(0) === 0xfeedfacf && head.readUInt32LE(12) === 2
  } finally {
    closeSync(file)
  }
}

/** @returns {string[]} the computer's own programs the build made, libraries left out. */
export function natives (/** @type {string} */ dir, since = 0, below = '') {
  return readdirSync(join(dir, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`
    if (entry.isDirectory()) return SKIP.test(entry.name) ? [] : natives(dir, since, path)
    if (!entry.isFile() || /\.(o|obj|a|wo)$|\.so(\.[\d.]+)?$/.test(entry.name)) return []
    const at = join(dir, path)
    return statSync(at).mtimeMs >= since && isNative(at) ? [path] : []
  })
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

/** What CMake is asked, before it configures, so that it answers where each target's file is. */
export const CMAKE_QUERY = '.cmake/api/v1/query/codemodel-v2'

/**
 * The programs of a CMake build that lie outside its folder `out`, as CMake's file API names them: a project may put
 * its program anywhere. Those inside are found by `programs`.
 * @returns {string[]} absolute paths
 */
export function cmakeElsewhere (/** @type {string} */ out, since = 0) {
  const reply = join(out, '.cmake/api/v1/reply')
  if (!existsSync(reply)) return []
  const paths = readdirSync(reply).filter((name) => name.startsWith('target-')).flatMap((name) => {
    const target = JSON.parse(readFileSync(join(reply, name), 'utf8'))
    return target.type === 'EXECUTABLE' ? (target.artifacts ?? []).map((/** @type {{ path: string }} */ one) => resolve(out, one.path)) : []
  })
  return [...new Set(paths)].filter((path) => relative(out, path).startsWith('..') && existsSync(path) && statSync(path).mtimeMs >= since && isProgram(path))
}

/** The one to ship: what was asked for, or the only one, or the one with the project's name. */
export function choose (/** @type {string[]} */ found, /** @type {string | undefined} */ name, /** @type {string} */ project) {
  const base = (/** @type {string} */ path) => String(path.split('/').pop()).replace(/\.wasm$/, '')
  if (name !== undefined) return found.find((path) => path === name || base(path) === name.replace(/\.wasm$/, ''))
  if (found.length === 1) return found[0]
  const named = found.filter((path) => base(path).toLowerCase() === project.toLowerCase())
  return named.length === 1 ? named[0] : undefined
}
