// @ts-check
// What a site or a build is given and is too large for npm: fonts and their cache, GTK's data, the keyboard and Compose
// tables, the X server and the shader translator. Fetched once.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cacheBase, downloads, fetched } from './downloads.js'
import { LinuxError } from './errors.js'
import { locked } from './lock.js'
import { unpackAs } from './unpack.js'

export const RUNTIME = 'orivon-linux-runtime.tar.xz'
/** The X server, its data and its core fonts: most of the weight, which only a program that speaks X11 is given. */
export const RUNTIME_X11 = 'orivon-linux-runtime-x11.tar.xz'

/** @param {{ say: (line: string) => void, env?: NodeJS.ProcessEnv }} options */
export async function ensureRuntime ({ say, env = process.env }) {
  return ensure(RUNTIME, { say, env })
}

/**
 * The folder of the X server: from its own archive, or from the runtime's `x11/` where a release has the one archive.
 * @param {{ say: (line: string) => void, env?: NodeJS.ProcessEnv }} options
 */
export async function ensureX11Runtime ({ say, env = process.env }) {
  const own = downloads().files[RUNTIME_X11] !== undefined
  return join(await ensure(own ? RUNTIME_X11 : RUNTIME, { say, env }), 'x11')
}

/** @param {string} name @param {{ say: (line: string) => void, env: NodeJS.ProcessEnv }} options */
async function ensure (name, { say, env }) {
  const entry = downloads().files[name]
  if (entry === undefined) throw new LinuxError('this version of orivon-sdk names no runtime to download')
  const at = join(cacheBase(env), 'runtime', entry.sha256.slice(0, 12))
  await locked(`${at}.lock`, async () => {
    if (!existsSync(at)) await unpackAs(await fetched(name, { say, env }), at)
  })
  return at
}
