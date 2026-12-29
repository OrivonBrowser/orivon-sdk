import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { autogen } from '../../tool/autogen.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

function project (script: string): string {
  dir = mkdtempSync(join(tmpdir(), 'autogen-'))
  writeFileSync(join(dir, 'autogen.sh'), script)
  chmodSync(join(dir, 'autogen.sh'), 0o755)
  return dir
}

const quiet = { env: process.env, say: () => {} }
// A script as many projects write it: it configures for this computer whatever NOCONFIGURE says.
const configuring = "touch configure config.status\nprintf 'distclean:\\n\\trm -f Makefile\\n' > Makefile\n"

test('a source folder that autogen.sh configured is left unconfigured', async () => {
  await autogen(project(configuring), quiet)
  expect(existsSync(join(dir, 'configure'))).toBe(true)
  expect(existsSync(join(dir, 'config.status'))).toBe(false)
  expect(existsSync(join(dir, 'Makefile'))).toBe(false)
})

test('a configure run that fails after configure was written is not the build failing', async () => {
  await autogen(project('touch configure\nexit 1\n'), quiet)
  expect(existsSync(join(dir, 'configure'))).toBe(true)
})

test('a script that writes no configure still fails', async () => {
  await expect(autogen(project('exit 1\n'), quiet)).rejects.toThrow()
})

test('a folder configured before is left as it was', async () => {
  project('touch configure\n')
  writeFileSync(join(dir, 'config.status'), '')
  await autogen(dir, quiet)
  expect(existsSync(join(dir, 'config.status'))).toBe(true)
})
