// tests/systems/archives.mjs, in a release whose library archives are all those of an earlier one.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it } from 'vitest'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

it('goes on where no library changed, and leaves each archive where it is', () => {
  dir = mkdtempSync(join(tmpdir(), 'archives-'))
  mkdirSync(join(dir, 'tests/systems'), { recursive: true })
  const script = join(dir, 'tests/systems/archives.mjs')
  copyFileSync(fileURLToPath(new URL('../systems/archives.mjs', import.meta.url)), script)
  // An address nothing answers at: none is asked.
  const list = { from: 'http://127.0.0.1:9/v2/', files: { 'orivon-linux-runtime.tar.xz': { from: 'http://127.0.0.1:9/v1/' }, 'orivon-wasix-1-linux-x64.tar.xz': {} } }
  const file = join(dir, 'downloads.json')
  writeFileSync(file, JSON.stringify(list))
  expect(execFileSync(process.execPath, [script], { encoding: 'utf8' })).toContain('of an earlier release')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(list)
  execFileSync(process.execPath, [script, '/archives/'])
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ from: '/archives/', files: { 'orivon-linux-runtime.tar.xz': {} } })
  expect(readFileSync(file, 'utf8')).not.toContain('v1')
})
