// @ts-check
// An archive is unpacked beside where it belongs and moved into place, so that a build that stops half way, or two that
// start at once, leave nothing half there.
import { execFile } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { LinuxError } from './errors.js'

async function extract (/** @type {string} */ archive, /** @type {string} */ into) {
  try {
    await promisify(execFile)('tar', ['-C', into, '--no-same-owner', '-xf', archive], { maxBuffer: 1 << 20 })
  } catch (error) {
    throw new LinuxError(`${archive} could not be unpacked: ${/** @type {Error} */ (error).message.trim()}`, { cause: error })
  }
}

/** Runs `use` on a folder beside `into` that holds the archive, then removes what is left of it. */
async function staged (/** @type {string} */ archive, /** @type {string} */ into, /** @type {(work: string) => void} */ use) {
  mkdirSync(dirname(into), { recursive: true })
  const work = mkdtempSync(join(dirname(into), '.new-'))
  try {
    await extract(archive, work)
    use(work)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** The archive's content, or its one folder `root`, as the folder `into`, which must not be there yet. */
export async function unpackAs (/** @type {string} */ archive, /** @type {string} */ into, /** @type {string} */ root = '') {
  await staged(archive, into, (work) => {
    try { renameSync(join(work, root), into) } catch (error) {
      if (!existsSync(into)) throw error
    }
  })
}

/** Moves what lies below `from` into `to`, one file at a time; `last` names files that say the rest is there. */
function move (/** @type {string} */ from, /** @type {string} */ to, /** @type {RegExp} */ last, below = '') {
  const names = readdirSync(join(from, below)).sort((a, b) => Number(below === '' && last.test(a)) - Number(below === '' && last.test(b)))
  for (const name of names) {
    const path = below === '' ? name : `${below}/${name}`
    const there = join(to, path)
    if (lstatSync(join(from, path)).isDirectory()) { mkdirSync(there, { recursive: true }); move(from, to, last, path) } else renameSync(join(from, path), there)
  }
}

/** The archive's files added to the folder `into`, which other archives share; the files `last` matches go in last. */
export async function unpackInto (/** @type {string} */ archive, /** @type {string} */ into, /** @type {RegExp} */ last) {
  mkdirSync(into, { recursive: true })
  await staged(archive, into, (work) => { move(work, into, last) })
}
