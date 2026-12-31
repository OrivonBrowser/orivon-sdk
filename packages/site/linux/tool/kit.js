// @ts-check
// The compiler and the C library: the orivon-wasix kit that ORIVON_KIT names or that is on PATH, else the released one,
// fetched once into the cache; its own orivon-setup fetches the compiler by its pins.
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { cacheBase, downloads, fetched } from './downloads.js'
import { LinuxError } from './errors.js'
import { locked } from './lock.js'
import { run } from './run.js'
import { unpackAs } from './unpack.js'

/** @typedef {(line: string) => void} Say */

/** The kit that needs no fetching, or nothing. */
export function kitAt (env = process.env) {
  if (env.ORIVON_KIT) return env.ORIVON_KIT
  for (const dir of (env.PATH ?? '').split(delimiter)) {
    const cc = join(dir, 'orivon-cc')
    if (dir !== '' && existsSync(cc)) return dirname(dirname(realpathSync(cc)))
  }
  return undefined
}

function platform () {
  if (process.platform === 'win32') throw new LinuxError('the compiler for Linux programs runs on Linux and macOS: on Windows, build in WSL')
  return `${process.platform === 'darwin' ? 'darwin' : 'linux'}-${process.arch === 'arm64' ? 'arm64' : 'x64'}`
}

async function unpacked (/** @type {Say} */ say, /** @type {NodeJS.ProcessEnv} */ env) {
  const list = downloads()
  const name = Object.keys(list.files).find((each) => each.startsWith('orivon-wasix-') && each.endsWith(`-${platform()}.tar.xz`))
  if (name === undefined) throw new LinuxError(`there is no compiler kit for ${platform()}: put the bin/ of an orivon-wasix kit on PATH`)
  // By its own sum: the kit and its compiler are most of the cache, and stay when only the libraries change.
  const kit = join(cacheBase(env), 'kit', /** @type {{ sha256: string }} */ (list.files[name]).sha256.slice(0, 12))
  await locked(`${kit}.lock`, async () => {
    if (!existsSync(join(kit, 'VERSION'))) await unpackAs(await fetched(name, { say, env }), kit, name.slice(0, -'.tar.xz'.length))
  })
  return kit
}

export async function ensureKit (/** @type {{ say: Say, env?: NodeJS.ProcessEnv }} */ { say, env = process.env }) {
  const kit = kitAt(env) ?? await unpacked(say, env)
  if (!existsSync(join(kit, 'toolchain/llvm/bin/clang'))) {
    const into = env.ORIVON_DOWNLOADS ?? join(cacheBase(env), 'compiler')
    mkdirSync(into, { recursive: true })
    await locked(join(into, '.lock'), async () => {
      if (existsSync(join(kit, 'toolchain/llvm/bin/clang'))) return
      say('linux: fetching the compiler once (210 MB)')
      await run(join(kit, 'bin/orivon-setup'), [], { env: { ...env, ORIVON_DOWNLOADS: into }, say })
    })
  }
  return kit
}

const NO_SIBLING_CALLS = '+-fno-optimize-sibling-calls'
/** The kits that give C++ tail calls and do not keep the compiler from making its own. A later one does. */
const MAKES_TAIL_CALLS = /^orivon-wasix 0\.(3\.\d+|4\.[01])$/m

/**
 * What an older kit's compiler (one of the developer's own, on PATH or named by ORIVON_KIT) has to be told besides, in the
 * variable clang reads its own extra options from: in a build with exceptions it makes a tail call where a struct is handed
 * on by value as well, and the callee then reads the struct from a frame that is gone. Coroutines keep the ones they ask for.
 * @param {string} kit @param {NodeJS.ProcessEnv} [env]
 * @returns {{ CCC_OVERRIDE_OPTIONS?: string }}
 */
export function compilerEnv (kit, env = process.env) {
  const version = join(kit, 'VERSION')
  if (!existsSync(version) || !MAKES_TAIL_CALLS.test(readFileSync(version, 'utf8'))) return {}
  const own = env.CCC_OVERRIDE_OPTIONS
  // The # keeps clang from naming the options it adds on every line it compiles.
  if (own === undefined || own === '') return { CCC_OVERRIDE_OPTIONS: `# ${NO_SIBLING_CALLS}` }
  return { CCC_OVERRIDE_OPTIONS: own.includes(NO_SIBLING_CALLS) ? own : `${own} ${NO_SIBLING_CALLS}` }
}
