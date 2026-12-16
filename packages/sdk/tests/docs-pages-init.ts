// What the rows of `web3sites.mdx` about the questions `init` asks share: `init` run in a folder that holds only `orivon-sdk`, as `npm install
// orivon-sdk` leaves it, with a person at a terminal who answers each question in turn, and with nobody to ask.
import { chmodSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { main } from '../src/main.ts'
import { treeOf, writeFolder } from './docs-pages-support.ts'

/** The folder `npm install orivon-sdk` leaves, and a `PATH` whose `npm` installs nothing. */
function bareFolder (): { dir: string, path: string } {
  const dir = writeFolder({ 'package.json': JSON.stringify({ dependencies: { 'orivon-sdk': '^0.0.0' } }), 'package-lock.json': '{}\n' })
  const bin = writeFolder({ npm: '#!/bin/sh\nexit 0\n' })
  chmodSync(join(bin, 'npm'), 0o755)
  return { dir, path: `${bin}:${dirname(process.execPath)}` }
}

/** `init` with a person at a terminal who answers `typed` in turn (an empty line is Enter): what it asked, its exit code, and the files of the folder after it. */
export async function initAnswered (typed: readonly string[]): Promise<{ asked: string[], code: number, files: string[] }> {
  const { dir, path } = bareFolder()
  const asked: string[] = []
  const queue = [...typed]
  const code = await main(['init'], { cwd: dir, env: { PATH: path }, out: () => undefined, err: () => undefined, ask: (question) => { asked.push(question); return Promise.resolve(queue.shift()) } })
  return { asked, code, files: Object.keys(treeOf(dir)) }
}
