// What the bundle specs share: temporary folders that go away after the test, and a runner for one command in one.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { main } from '../src/main.ts'
import { writeProject } from './bundle-fixtures.ts'
import { FIXTURES } from './support.ts'

const temporaries: string[] = []

afterEach(() => {
  for (const folder of temporaries.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A new empty folder that is removed after the test. */
export function temporary (): string {
  const folder = mkdtempSync(join(tmpdir(), 'orivon-sdk-test-'))
  temporaries.push(folder)
  return folder
}

/** A project folder (see `writeProject`) that is removed after the test. */
export function project (files: Parameters<typeof writeProject>[1], manifest?: object): string {
  return writeProject(temporary(), files, manifest)
}

/** The committed frozen project (a hashed three-file site) copied into a new folder, so a command may write beside it. */
export function frozenCopy (): string {
  const root = temporary()
  const source = `${FIXTURES}frozen`
  cpSync(source, root, { recursive: true, filter: (path) => !path.startsWith(`${source}/out`) })
  return root
}

export interface Ran {
  code: number
  out: string[]
  err: string[]
}

/** One command line run in `cwd`, with the environment `env` (empty by default: no PATH, so no `ipfs`). */
export async function run (cwd: string, env: NodeJS.ProcessEnv, ...argv: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const code = await main(argv, { cwd, env, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out, err }
}
