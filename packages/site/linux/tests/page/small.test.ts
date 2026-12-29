// small.mjs serves no file a site cannot hold: a program that rewriting ahead makes too large is its gzip copy alone.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, expect, it } from 'vitest'

const small = fileURLToPath(new URL('../../scripts/small.mjs', import.meta.url))
const folder = mkdtempSync(join(tmpdir(), 'small-'))
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

it('serves only the gzip copy where rewriting ahead passes what a site may hold', () => {
  // A stand-in of the shim's rewriter that only makes the file large.
  mkdirSync(join(folder, 'shim/scripts'), { recursive: true })
  writeFileSync(join(folder, 'shim/scripts/wasix-runnable.mjs'), "import { truncateSync } from 'node:fs'\ntruncateSync(process.argv[2], 65 * 1024 * 1024)\n")
  const module = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])
  writeFileSync(join(folder, 'app.wasm'), module)
  execFileSync(process.execPath, [small, join(folder, 'app.wasm'), join(folder, 'out')], { env: { ...process.env, SHIM: join(folder, 'shim') }, stdio: 'ignore' })
  expect(existsSync(join(folder, 'out/app.wasm'))).toBe(false)
  expect(statSync(join(folder, 'out/app.wasm.gz')).size).toBeLessThan(64 * 1024 * 1024)
}, 120_000)
