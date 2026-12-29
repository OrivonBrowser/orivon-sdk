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

/** @param {{ say: (line: string) => void, env?: NodeJS.ProcessEnv }} options */
export async function ensureRuntime ({ say, env = process.env }) {
  const entry = downloads().files[RUNTIME]
  if (entry === undefined) throw new LinuxError('this version of orivon-sdk names no runtime to download')
  const at = join(cacheBase(env), 'runtime', entry.sha256.slice(0, 12))
  await locked(`${at}.lock`, async () => {
    if (!existsSync(at)) await unpackAs(await fetched(RUNTIME, { say, env }), at)
  })
  return at
}
