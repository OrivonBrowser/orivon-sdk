// @ts-check
// The sets of prebuilt libraries: adding them, and showing them to a compiler. They lie in one folder a kind of build:
// where ORIVON_LIBS says, else orivon-libs/ beside the project where there is one, else the cache.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { cacheBase, downloads, fetched } from './downloads.js'
import { LinuxError } from './errors.js'
import { ensureKit, kitAt } from './kit.js'
import { locked } from './lock.js'
import { archiveName, SETS, withNeeds } from './sets.js'
import { unpackInto } from './unpack.js'

/** @typedef {(line: string) => void} Say */
/** @typedef {'fork' | 'eh'} Kind */

export function libsRoot (env = process.env, dir = process.cwd()) {
  if (env.ORIVON_LIBS) return resolve(env.ORIVON_LIBS)
  if (existsSync(join(dir, 'orivon-libs'))) return resolve(dir, 'orivon-libs')
  // A folder for what these sums name: another version's libraries are never mixed in.
  const sums = Object.entries(downloads().files).filter(([name]) => name.startsWith('orivon-linux-libs-')).map(([, entry]) => entry.sha256)
  return join(cacheBase(env), `libs-${createHash('sha256').update(sums.join('\n')).digest('hex').slice(0, 12)}`)
}

export function kindOf (/** @type {Kind | undefined} */ kind, env = process.env) {
  const chosen = kind ?? env.ORIVON_BUILD ?? 'eh'
  if (chosen !== 'eh' && chosen !== 'fork') throw new LinuxError(`there are no libraries for ORIVON_BUILD=${chosen}: eh or fork`)
  return chosen
}

const installed = (/** @type {string} */ root, /** @type {Kind} */ kind, /** @type {string} */ set) => existsSync(join(root, kind, `set-${set}.json`))

function known (/** @type {readonly string[]} */ names) {
  const unknown = names.find((name) => !Object.hasOwn(SETS, name))
  if (names.length === 0 || unknown !== undefined) throw new LinuxError(`${unknown === undefined ? 'name what to add' : `there is no set "${unknown}"`}: ${Object.keys(SETS).join(', ')}`)
  return withNeeds(names)
}

/**
 * @param {readonly string[]} names
 * @param {{ kind?: Kind, from?: string, say: Say, env?: NodeJS.ProcessEnv, dir?: string, list?: import('./downloads.js').Downloads }} options
 * `list`: another downloads.json than the package's.
 */
export async function addLibs (names, { kind, from, say, env = process.env, dir, list }) {
  const root = libsRoot(env, dir)
  for (const name of known(names)) {
    const set = /** @type {{ kinds: Kind[] }} */ (SETS[/** @type {keyof typeof SETS} */ (name)])
    for (const one of kind === undefined ? set.kinds : set.kinds.filter((each) => each === kind)) {
      // A set every kind of build has is taken in the kinds the named sets are built for, and no others.
      if (kind === undefined && set.kinds.length > 1 && !names.some((n) => SETS[/** @type {keyof typeof SETS} */ (n)].kinds.includes(one))) continue
      await locked(join(root, `.${one}.lock`), async () => {
        if (installed(root, one, name)) return
        const at = await fetched(archiveName(name, one), { say, env, ...(from === undefined ? {} : { from }), ...(list === undefined ? {} : { list }) })
        await unpackInto(at, join(root, one), /^set-/)
        say(`linux: added ${name} (${one}) to ${join(root, one)}`)
      })
    }
  }
}

export function listLibs (env = process.env) {
  const root = libsRoot(env)
  return Object.entries(SETS).map(([name, set]) => ({ name, kinds: /** @type {Kind[]} */ ([...set.kinds]), added: /** @type {Kind[]} */ (set.kinds.filter((kind) => installed(root, /** @type {Kind} */ (kind), name))), about: set.about }))
}

/** Where pkg-config looks: the added libraries, and the kit's own, libffi among them. */
export function pkgEnv (/** @type {Kind} */ kind, /** @type {string} */ kit, env = process.env, dir = process.cwd()) {
  const root = libsRoot(env, dir)
  const prefix = join(root, kind)
  if (!existsSync(prefix)) throw new LinuxError(`no libraries for the ${kind} build in ${root}: npx orivon-sdk linux libs add <set>... (ORIVON_BUILD chooses the build)`)
  const dirs = [join(prefix, 'lib/pkgconfig'), join(prefix, 'share/pkgconfig'), join(kit, 'sysroots', kind === 'eh' ? 'sysroot-exnref-eh' : 'sysroot', 'lib/wasm32-wasi/pkgconfig')]
  return { ORIVON_PREFIX: prefix, ORIVON_PKG_CONFIG_LIBDIR: dirs.join(delimiter), ORIVON_LIBS: root }
}

/** The variables that show the compiler and build tools the added libraries. */
export async function environment (/** @type {Kind | undefined} */ kind, { say = /** @type {Say} */ ((line) => { process.stderr.write(`${line}\n`) }), env = process.env } = {}) {
  const chosen = kindOf(kind, env)
  const kit = await ensureKit({ say, env })
  const bin = join(kit, 'bin')
  const path = (env.PATH ?? '').split(delimiter)
  return { ORIVON_KIT: kit, ORIVON_BUILD: chosen, ...pkgEnv(chosen, kit, env), ...(path.includes(bin) ? {} : { PATH: [bin, ...path].join(delimiter) }) }
}

/** pkg-config over the added libraries, always --static, which every one of them is. Answers its exit code. */
export async function pkgConfig (/** @type {readonly string[]} */ args, /** @type {Kind | undefined} */ kind, env = process.env) {
  const kit = kitAt(env) ?? await ensureKit({ say: (line) => { process.stderr.write(`${line}\n`) }, env })
  const shown = pkgEnv(kindOf(kind, env), kit, env)
  return await /** @type {Promise<number>} */ (new Promise((done, failed) => {
    const child = spawn('pkg-config', ['--static', ...args], { stdio: 'inherit', env: { ...env, ...shown, PKG_CONFIG_LIBDIR: shown.ORIVON_PKG_CONFIG_LIBDIR, PKG_CONFIG_PATH: '', PKG_CONFIG_SYSROOT_DIR: '' } })
    child.on('error', (error) => { failed(new LinuxError(`pkg-config does not start: ${error.message}`, { cause: error })) })
    child.on('close', (status) => { done(status ?? 1) })
  }))
}

/** Copies what the named sets read while running into `folder`, as the program's share/. */
export async function copyData (/** @type {readonly string[]} */ sets, /** @type {string} */ folder, /** @type {Kind | undefined} */ kind, env = process.env) {
  const from = join(libsRoot(env), kindOf(kind, env))
  for (const name of known(sets)) {
    for (const path of SETS[/** @type {keyof typeof SETS} */ (name)].data) {
      const at = join(from, path)
      if (!existsSync(at)) continue
      const to = join(folder, path.replace(/^share\/?/, ''))
      // Of the schemas only the compiled file is read; icon themes hold links, which a site cannot.
      if (path.endsWith('schemas')) { mkdirSync(to, { recursive: true }); cpSync(join(at, 'gschemas.compiled'), join(to, 'gschemas.compiled')) } else if (readdirSync(at).length > 0) cpSync(at, to, { recursive: true, dereference: true })
    }
  }
}
