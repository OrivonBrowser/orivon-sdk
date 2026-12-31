// @ts-check
// The sets of prebuilt libraries: adding them, and showing them to a compiler. They lie in one folder a kind of build:
// where ORIVON_LIBS says, else orivon-libs/ beside the project where there is one, else the cache.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { cacheBase, downloads, fetched } from './downloads.js'
import { LinuxError } from './errors.js'
import { compilerEnv, ensureKit, kitAt } from './kit.js'
import { locked } from './lock.js'
import { archiveName, SETS, withNeeds } from './sets.js'
import { unpackInto } from './unpack.js'

/** @typedef {(line: string) => void} Say */
/** @typedef {'fork' | 'eh'} Kind */

export function libsRoot (env = process.env, dir = process.cwd()) {
  if (env.ORIVON_LIBS) return resolve(env.ORIVON_LIBS)
  if (existsSync(join(dir, 'orivon-libs'))) return resolve(dir, 'orivon-libs')
  return cacheRoot(env)
}

function cacheRoot (/** @type {NodeJS.ProcessEnv} */ env) {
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

const recordOf = (/** @type {string} */ root, /** @type {Kind} */ kind, /** @type {string} */ set) => join(root, kind, `set-${set}.json`)

/**
 * Whether an added set is another version's: only in a folder that is kept (orivon-libs/, ORIVON_LIBS), since the cache has
 * one for each version. A record with no sum is from a version that wrote none.
 */
function stale (/** @type {string} */ root, /** @type {Kind} */ kind, /** @type {string} */ set, /** @type {string | undefined} */ sum) {
  if (sum === undefined) return false
  try { return JSON.parse(readFileSync(recordOf(root, kind, set), 'utf8')).sha256 !== sum } catch { return true }
}

/** Says in the set's record which archive it is. */
function stamp (/** @type {string} */ root, /** @type {Kind} */ kind, /** @type {string} */ set, /** @type {string | undefined} */ sha256) {
  const file = recordOf(root, kind, set)
  const record = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(`${file}.new`, `${JSON.stringify({ ...record, sha256 }, null, 1)}\n`)
  renameSync(`${file}.new`, file)
}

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
  const sets = known(names)
  const lacking = kind === undefined ? undefined : names.find((name) => !SETS[/** @type {keyof typeof SETS} */ (name)].kinds.includes(kind))
  if (lacking !== undefined) throw new LinuxError(`${lacking} has no ${kind} build, only ${SETS[/** @type {keyof typeof SETS} */ (lacking)].kinds.join(', ')}`)
  const entries = (list ?? downloads()).files
  const kept = root !== cacheRoot(env)
  const sumOf = (/** @type {string} */ name, /** @type {Kind} */ one) => (kept ? entries[archiveName(name, one)]?.sha256 : undefined)
  /** @type {Set<string>} */
  const asked = new Set()
  for (const name of sets) {
    const set = /** @type {{ kinds: Kind[] }} */ (SETS[/** @type {keyof typeof SETS} */ (name)])
    for (const one of kind === undefined ? set.kinds : set.kinds.filter((each) => each === kind)) {
      // A set every kind of build has is taken in the kinds the named sets are built for, and no others.
      if (kind === undefined && set.kinds.length > 1 && !names.some((n) => SETS[/** @type {keyof typeof SETS} */ (n)].kinds.includes(one))) continue
      asked.add(`${name} ${one}`)
    }
  }
  // Every set of a kept folder is from one version: what was added before is brought along, or a program links old with new.
  for (const [name, set] of Object.entries(SETS)) {
    for (const one of /** @type {Kind[]} */ (set.kinds)) if (installed(root, one, name) && stale(root, one, name, sumOf(name, one))) asked.add(`${name} ${one}`)
  }
  // In the order of SETS, which is that of their needs.
  for (const name of Object.keys(SETS)) {
    for (const one of /** @type {Kind[]} */ (['fork', 'eh'])) {
      if (!asked.has(`${name} ${one}`)) continue
      await locked(join(root, `.${one}.lock`), async () => {
        const there = installed(root, one, name)
        if (there && !stale(root, one, name, sumOf(name, one))) return
        const at = await fetched(archiveName(name, one), { say, env, ...(from === undefined ? {} : { from }), ...(list === undefined ? {} : { list }) })
        await unpackInto(at, join(root, one), /^set-/)
        stamp(root, one, name, entries[archiveName(name, one)]?.sha256)
        say(`linux: ${there ? 'renewed' : 'added'} ${name} (${one}) ${there ? 'in' : 'to'} ${join(root, one)}${there ? ': it was another version\'s' : ''}`)
      })
    }
  }
}

/** What tells the libraries of one build from those of another: the sums in the records of the sets named. */
export function setsMark (/** @type {string} */ prefix, /** @type {readonly string[]} */ sets) {
  return sets.length === 0 ? [] : withNeeds(sets).map((name) => {
    try { return `${name} ${JSON.parse(readFileSync(join(prefix, `set-${name}.json`), 'utf8')).sha256 ?? ''}` } catch { return name }
  })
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
  // CMake takes the variable where no -DCMAKE_TOOLCHAIN_FILE is given: without it, it builds for this computer.
  return { ORIVON_KIT: kit, ORIVON_BUILD: chosen, ...compilerEnv(kit, env), CMAKE_TOOLCHAIN_FILE: join(kit, 'share/orivon.cmake'), ...pkgEnv(chosen, kit, env), ...(path.includes(bin) ? {} : { PATH: [bin, ...path].join(delimiter) }) }
}

/**
 * The names of desktop OpenGL's modules before the others. libGL has EGL and the ES calls a desktop program also asks
 * for: named after libEGL or libGLESv2 the link takes theirs, and then every symbol of libGL a second time.
 * @param {readonly string[]} args
 */
export function desktopFirst (args) {
  const desktop = args.filter((arg) => DESKTOP_GL.has(arg))
  const rest = args.filter((arg) => !DESKTOP_GL.has(arg))
  const at = rest.findIndex((arg) => !arg.startsWith('-'))
  return at < 0 ? [...rest, ...desktop] : [...rest.slice(0, at), ...desktop, ...rest.slice(at)]
}
const DESKTOP_GL = new Set(['gl', 'opengl', 'glu', 'glut'])

/** pkg-config over the added libraries, always --static, which every one of them is. Answers its exit code. */
export async function pkgConfig (/** @type {readonly string[]} */ args, /** @type {Kind | undefined} */ kind, env = process.env) {
  const kit = kitAt(env) ?? await ensureKit({ say: (line) => { process.stderr.write(`${line}\n`) }, env })
  const shown = pkgEnv(kindOf(kind, env), kit, env)
  return await /** @type {Promise<number>} */ (new Promise((done, failed) => {
    const child = spawn('pkg-config', ['--static', ...desktopFirst(args)], { stdio: 'inherit', env: { ...env, ...shown, PKG_CONFIG_LIBDIR: shown.ORIVON_PKG_CONFIG_LIBDIR, PKG_CONFIG_PATH: '', PKG_CONFIG_SYSROOT_DIR: '' } })
    child.on('error', (error) => { failed(new LinuxError(`pkg-config does not start: ${error.message}`, { cause: error })) })
    child.on('close', (status) => { done(status ?? 1) })
  }))
}

/** Copies what the named sets read while running into `folder`, as the program's share/. */
export async function copyData (/** @type {readonly string[]} */ sets, /** @type {string} */ folder, /** @type {Kind | undefined} */ kind, env = process.env) {
  const all = known(sets)
  // Where no kind is named, a set built for one kind alone says which is meant: the data differs between them.
  const only = sets.map((name) => SETS[/** @type {keyof typeof SETS} */ (name)].kinds).find((kinds) => kinds.length === 1)?.[0]
  const chosen = kindOf(kind ?? (env.ORIVON_BUILD ? undefined : /** @type {Kind | undefined} */ (only)), env)
  const root = libsRoot(env)
  const absent = sets.find((name) => !installed(root, chosen, name))
  if (absent !== undefined) throw new LinuxError(`the set ${absent} is not added for the ${chosen} build: npx orivon-sdk linux libs add ${absent} (ORIVON_BUILD chooses the build)`)
  const from = join(root, chosen)
  for (const name of all) {
    for (const path of SETS[/** @type {keyof typeof SETS} */ (name)].data) {
      const at = join(from, path)
      if (!existsSync(at)) continue
      const to = join(folder, path.replace(/^share\/?/, ''))
      // Of the schemas the compiled file, and the XML that holds the descriptions; icon themes hold links, which a site cannot.
      if (path.endsWith('schemas')) { mkdirSync(to, { recursive: true }); for (const file of readdirSync(at)) if (file === 'gschemas.compiled' || file.endsWith('.xml')) cpSync(join(at, file), join(to, file)) } else if (readdirSync(at).length > 0) cpSync(at, to, { recursive: true, dereference: true })
    }
  }
}
