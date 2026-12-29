// @ts-check
// One builder at a time over a folder that several may want: a lock folder that names its holder, taken over where the
// holder is gone.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { LinuxError } from './errors.js'

const MOST_WAIT_MS = 30 * 60_000
const STEP_MS = 250

const alive = (/** @type {number} */ pid) => {
  try { process.kill(pid, 0); return true } catch (error) { return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM' }
}

/** Whether the lock at `at` was left behind: its holder ended, or it names none for longer than taking it lasts. */
function stale (/** @type {string} */ at, /** @type {number} */ seen) {
  try { return !alive(Number(readFileSync(join(at, 'pid'), 'utf8'))) } catch { return Date.now() - seen > 5000 }
}

/**
 * Runs `work` while holding `at`.
 * @template T @param {string} at @param {() => Promise<T>} work @returns {Promise<T>}
 */
export async function locked (at, work) {
  mkdirSync(dirname(at), { recursive: true })
  const started = Date.now()
  for (;;) {
    try { mkdirSync(at); break } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error
    }
    if (stale(at, started)) { rmSync(at, { recursive: true, force: true }); continue }
    if (Date.now() - started > MOST_WAIT_MS) throw new LinuxError(`another build has held ${at} for half an hour: remove that folder if none is running`)
    await sleep(STEP_MS)
  }
  try {
    writeFileSync(join(at, 'pid'), String(process.pid))
    return await work()
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}
