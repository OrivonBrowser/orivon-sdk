// @ts-check
// The program a build made: the WebAssembly files of the build tree that can be run, objects and libraries left out.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'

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

/** Whether `programs` would come across `path`, which lies below the build's folder. */
const seen = (/** @type {string} */ path) => !path.split('/').slice(0, -1).some((part) => SKIP.test(part))

/**
 * The programs a configured CMake project is about to make, before anything is compiled: those of its `all`, by CMake's
 * file API and the Makefile it wrote. Empty where it wrote none.
 * @returns {string[]} paths as `programs` and `cmakeElsewhere` give them
 */
export function cmakeAhead (/** @type {string} */ out) {
  const reply = join(out, '.cmake/api/v1/reply')
  const makefile = join(out, 'CMakeFiles/Makefile2')
  if (!existsSync(reply) || !existsSync(makefile)) return []
  const below = /** @type {Map<string, string[]>} */ (new Map())
  for (const [, from, to] of readFileSync(makefile, 'utf8').matchAll(/^((?:\S+\/)?all): (\S+)$/gm)) below.set(String(from), [...below.get(String(from)) ?? [], String(to)])
  const made = new Set(['all'])
  for (const one of made) for (const next of below.get(one) ?? []) made.add(next)
  return readdirSync(reply).filter((name) => name.startsWith('target-')).flatMap((name) => {
    const target = JSON.parse(readFileSync(join(reply, name), 'utf8'))
    const at = target.paths?.build === '.' ? '' : `${target.paths?.build}/`
    if (target.type !== 'EXECUTABLE' || !made.has(`${at}CMakeFiles/${target.name}.dir/all`)) return []
    return (target.artifacts ?? []).slice(0, 1).map((/** @type {{ path: string }} */ one) => {
      const path = resolve(out, one.path)
      const from = relative(resolve(out), path)
      return from.startsWith('..') ? path : from
    }).filter(seen)
  }).sort()
}

/**
 * The same of a Meson project, from what `meson introspect --targets` says: a program this computer's compiler makes for
 * the build itself is none of them.
 * @returns {string[]}
 */
export function mesonAhead (/** @type {string} */ out, /** @type {string} */ targets) {
  const ours = (/** @type {{ compiler?: string[] }} */ source) => source.compiler?.some((part) => basename(part).startsWith('orivon-')) === true
  return /** @type {any[]} */ (JSON.parse(targets))
    .filter((target) => target.type === 'executable' && target.build_by_default === true && target.target_sources?.some(ours) === true)
    .map((target) => relative(resolve(out), target.filename[0])).filter((path) => !path.startsWith('..') && seen(path)).sort()
}

/** The one to ship: what was asked for, or the only one, or the one with the project's name. */
export function choose (/** @type {string[]} */ found, /** @type {string | undefined} */ name, /** @type {string} */ project) {
  const base = (/** @type {string} */ path) => String(path.split('/').pop()).replace(/\.wasm$/, '')
  if (name !== undefined) return found.find((path) => path === name || base(path) === name.replace(/\.wasm$/, ''))
  if (found.length === 1) return found[0]
  const named = found.filter((path) => base(path).toLowerCase() === project.toLowerCase())
  return named.length === 1 ? named[0] : undefined
}
