// The cross-check `pack --kubo` makes: what Kubo says the content id of the packed files is. The files are copied to a
// folder of their own, so a dot-file or a build folder beside them never reaches Kubo (which `-H` would hash), and the
// repository is Kubo's own new one, so the answer never depends on the person's Kubo configuration.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { constants, copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CID } from 'multiformats/cid'
import type { PackedFile } from './car.ts'
import * as words from './words.ts'

export type KuboAnswer = { cid: string } | { missing: true } | { failed: string }

function lastLine (text: string): string {
  return text.trim().split('\n').at(-1)?.trim() ?? ''
}

/** The CID `ipfs add --only-hash -r -H --cid-version=1 -Q` prints for `files`, `missing` when `ipfs` is not on the PATH of `env`. */
export function kuboCid (files: readonly PackedFile[], env: NodeJS.ProcessEnv): KuboAnswer {
  const work = mkdtempSync(join(tmpdir(), 'orivon-sdk-kubo-'))
  const folder = join(work, 'site')
  const run = (args: readonly string[]): SpawnSyncReturns<string> =>
    spawnSync('ipfs', args, { env: { ...env, IPFS_PATH: join(work, 'repository') }, encoding: 'utf8' })
  try {
    for (const file of files) {
      mkdirSync(dirname(join(folder, file.relative)), { recursive: true })
      copyFileSync(file.absolute, join(folder, file.relative), constants.COPYFILE_FICLONE)
    }
    const init = run(['init', '--profile=test'])
    if ((init.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return { missing: true }
    // A program that cannot be started has no output to read.
    if (init.error !== undefined) return { failed: words.kuboNoStart(init.error.message) }
    if (init.status !== 0) return { failed: lastLine(init.stderr) || words.kuboExit('init', init.status) }
    const add = run(['add', '--only-hash', '-r', '-H', '--cid-version=1', '-Q', folder])
    if (add.status !== 0) return { failed: lastLine(add.stderr) || words.kuboExit('add', add.status) }
    const printed = lastLine(add.stdout)
    try {
      return { cid: CID.parse(printed).toString() }
    } catch {
      return { failed: words.kuboNoCid(printed) }
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
