// @ts-check
// The files too large for npm: where they are, how one is fetched and checked, and where it is kept. A broken line is
// tried again from where it stopped; nothing is used before its size and SHA-256 are what downloads.json says.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { LinuxError } from './errors.js'

/** @typedef {(line: string) => void} Say */
/** `from`: the release a file that has not changed since is still at. @typedef {{ sha256: string, size: number, from?: string }} Entry */
/** @typedef {{ from: string, kit?: { from: string }, files: Record<string, Entry> }} Downloads */

const TRIES = 5
/** No byte for this long ends a try. */
const STALL_MS = 60_000
const LARGE = 20 * 1024 * 1024

/** @returns {Downloads} */
export function downloads (at = new URL('../downloads.json', import.meta.url)) {
  return JSON.parse(readFileSync(at, 'utf8'))
}

export const cacheBase = (env = process.env) => resolve(env.ORIVON_LINUX_CACHE || join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'orivon-sdk', 'linux'))

async function hashOf (/** @type {string} */ file) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

const mib = (/** @type {number} */ bytes) => `${Math.max(1, Math.round(bytes / 1024 / 1024))} MB`

/**
 * A part file of this process: one left by a build that ended is taken over, so what it fetched is not fetched again.
 * @param {string} folder @param {string} sha
 */
function claim (folder, sha) {
  const mine = join(folder, `${sha}.${process.pid}.part`)
  for (const name of readdirSync(folder)) {
    const found = /^([0-9a-f]{64})\.(\d+)\.part$/.exec(name)
    if (found?.[1] !== sha || Number(found[2]) === process.pid) continue
    try { process.kill(Number(found[2]), 0) } catch {
      try { renameSync(join(folder, name), mine); break } catch { /* another build took it */ }
    }
  }
  return mine
}

/** One try: the bytes from where the part file ends. @param {string} url @param {string} part @param {number} size */
async function attempt (url, part, size) {
  let have = existsSync(part) ? statSync(part).size : 0
  if (have > size) { rmSync(part); have = 0 }
  if (have === size) return
  const stop = new AbortController()
  let timer = setTimeout(() => { stop.abort() }, STALL_MS)
  try {
    const answer = await fetch(url, { signal: stop.signal, headers: have > 0 ? { range: `bytes=${have}-` } : {} })
    if (!answer.ok || answer.body === null) throw new LinuxError(`${url}: the server answered ${answer.status}`)
    // A server that ignores the range sends the whole file.
    let got = answer.status === 206 ? have : 0
    const counted = Readable.fromWeb(/** @type {any} */ (answer.body)).map((chunk) => {
      clearTimeout(timer)
      timer = setTimeout(() => { stop.abort() }, STALL_MS)
      got += chunk.length
      if (got > size) throw new LinuxError(`${url} is larger than the ${size} bytes this version expects`)
      return chunk
    })
    await pipeline(counted, createWriteStream(part, { flags: answer.status === 206 ? 'a' : 'w' }), { signal: stop.signal })
    if (got < size) throw new LinuxError(`${url} ended after ${got} of ${size} bytes`)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The file `name` as a path on this computer, checked. `from` is a folder or an https address; else what
 * `ORIVON_LINUX_FROM` or downloads.json names.
 * @param {string} name @param {{ say: Say, from?: string, env?: NodeJS.ProcessEnv, list?: Downloads }} options
 */
export async function fetched (name, { say, from, env = process.env, list = downloads() }) {
  const entry = list.files[name]
  if (entry === undefined) throw new LinuxError(`this version of orivon-sdk has no download named ${name}`)
  const address = from || env.ORIVON_LINUX_FROM || (name.startsWith('orivon-wasix-') ? list.kit?.from : undefined) || entry.from || list.from
  const differs = (/** @type {string} */ where) => new LinuxError(`${where} is not the file this version of orivon-sdk was made with (its size or SHA-256 differs); nothing was unpacked`)
  if (!/^https?:/.test(address)) {
    const at = join(address, name)
    if (!existsSync(at)) throw new LinuxError(`there is no ${at}`)
    if (statSync(at).size !== entry.size || await hashOf(at) !== entry.sha256) throw differs(at)
    return at
  }
  const folder = join(cacheBase(env), 'downloads')
  mkdirSync(folder, { recursive: true })
  const kept = join(folder, `${entry.sha256}-${name}`)
  if (existsSync(kept) && statSync(kept).size === entry.size) return kept
  const url = `${address.replace(/\/$/, '')}/${name}`
  say(`linux: fetching ${name}${entry.size > LARGE ? ` (${mib(entry.size)})` : ''}`)
  const part = claim(folder, entry.sha256)
  for (let tried = 1; ; tried++) {
    try { await attempt(url, part, entry.size); break } catch (error) {
      const why = error instanceof Error ? error.message : String(error)
      if (tried >= TRIES) throw new LinuxError(`${url} could not be fetched after ${TRIES} tries: ${why}. Run it again: it goes on from where it stopped`, { cause: error })
      say(`linux: ${name}: ${why}; trying again`)
      await sleep(Math.min(1000 * 2 ** tried, 10_000))
    }
  }
  if (await hashOf(part) !== entry.sha256) { rmSync(part); throw differs(url) }
  renameSync(part, kept)
  return kept
}
