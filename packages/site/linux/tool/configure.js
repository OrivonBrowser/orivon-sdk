// @ts-check
// A configure script's build: apart from the sources in build/orivon, and in a copy of them for a project that only builds in
// its own folder. The copy follows the sources.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LinuxError } from './errors.js'
import { guessedNo } from './missing.js'
import { run } from './run.js'

/** What is no source. Of `build/`, only the tool's own folders: some projects keep sources beside them. */
const LEFT = /^(node_modules|\.git|\.orivon|build\/orivon[^/]*)$/
/** In a copy: how each source looked when it was last copied. */
const RECORD = '.orivon-sources'
/** Autoconf 2.13 tries the compiler with a program that has no return type, which clang refuses and gcc 13 accepts. */
const OLD_AUTOCONF = 'main(){return(0);}'
const GCC_ACCEPTS = '-O2 -Wno-error=implicit-int -Wno-error=implicit-function-declaration -Wno-error=int-conversion'

/** @param {string} dir @param {NodeJS.ProcessEnv} env */
export function configureEnv (dir, env) {
  const old = readFileSync(join(dir, 'configure'), 'utf8').includes(OLD_AUTOCONF)
  return old && env.CFLAGS === undefined ? { ...env, CFLAGS: GCC_ACCEPTS } : env
}

/** Every source below `from`, by its path there, with what a change of it shows in. */
function sources (/** @type {string} */ from, under = '', found = /** @type {Map<string, string>} */ (new Map())) {
  for (const entry of readdirSync(join(from, under), { withFileTypes: true })) {
    const path = under === '' ? entry.name : `${under}/${entry.name}`
    if (LEFT.test(path)) continue
    if (entry.isDirectory()) {
      found.set(path, 'folder')
      sources(from, path, found)
    } else {
      const { mtimeMs, size } = lstatSync(join(from, path))
      found.set(path, `${mtimeMs} ${size}`)
    }
  }
  return found
}

/**
 * Brings the sources in `to` level with `from` and leaves what was built there. A file that changed gets the time of now,
 * so that make builds it again; with `asTheyAre` (a copy from nothing) the times stay, as autotools reads their order.
 * @param {string} from @param {string} to
 */
export function refreshSources (from, to, asTheyAre = false) {
  const record = join(to, RECORD)
  const before = /** @type {Record<string, string>} */ (existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {})
  const found = sources(from)
  // What went is removed first, while its folder is still a folder here.
  for (const [path, was] of Object.entries(before)) if (was !== 'folder' && !found.has(path)) rmSync(join(to, path), { force: true })
  for (const [path, is] of found) {
    // What was a file may be a folder by now, and the other way around.
    if (is === 'folder') {
      if (before[path] !== undefined && before[path] !== 'folder') rmSync(join(to, path), { force: true })
      mkdirSync(join(to, path), { recursive: true })
    } else if (before[path] !== is) {
      rmSync(join(to, path), { recursive: true, force: true })
      cpSync(join(from, path), join(to, path), { verbatimSymlinks: true, preserveTimestamps: asTheyAre })
    }
  }
  writeFileSync(record, JSON.stringify(Object.fromEntries(found)))
}

/** @param {string} from @param {string} to */
export function copySources (from, to) {
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  refreshSources(from, to, true)
}

/**
 * @param {string} dir @param {{ args: string[], out: string, env: NodeJS.ProcessEnv, say: (line: string) => void, log: (from: string) => string }} options
 * @returns {Promise<string>} the folder that holds the products
 */
export async function configureAndMake (dir, { args, out, env, say, log }) {
  const vars = configureEnv(dir, env)
  const configure = async (/** @type {string} */ cwd, /** @type {string} */ script) => {
    try {
      return await run('orivon-configure', [script, ...args], { cwd, env: vars, say, log: () => log(cwd) })
    } catch (error) {
      const guess = guessedNo(readFileSync(join(cwd, script), 'utf8'), log(cwd))
      throw guess === undefined || !(error instanceof LinuxError) ? error : new LinuxError(`${error.message}\n${guess}`, { cause: error })
    }
  }
  const make = (/** @type {string} */ cwd) => run('make', ['-j2'], { cwd, env: vars, say })
  const own = `${out}-src`
  if (!existsSync(join(own, 'Makefile'))) {
    mkdirSync(out, { recursive: true })
    if (!existsSync(join(out, 'Makefile'))) await configure(out, '../../configure')
    try {
      await make(out)
      return out
    } catch (error) {
      say(`the build apart from the sources failed; trying again in a copy of them (${own})`)
    }
    try {
      copySources(dir, own)
      await configure(own, './configure')
      await make(own)
    } catch (error) {
      // A copy that does not build either proves nothing about the project: the next build starts apart again.
      rmSync(own, { recursive: true, force: true })
      throw error
    }
    return own
  }
  // What the developer changed since is compiled, not what the copy was made from.
  refreshSources(dir, own)
  await make(own)
  return own
}
