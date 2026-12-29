#!/usr/bin/env node
// run.mjs <browser checkout> [name...]: copies the specs of this folder below the checkout's test folder, runs them with
// its end-to-end configuration, and removes them. The checkout is built already (scripts/build/build-e2e.mjs).
// ORIVON_LINUX_SITES names what sites.mjs wrote; a spec whose site is not there is skipped. On Linux, under xvfb-run.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [checkout, ...names] = process.argv.slice(2)
if (checkout === undefined) {
  console.error('usage: run.mjs <browser checkout> [name...]')
  process.exit(2)
}
const here = fileURLToPath(new URL('./', import.meta.url))
const to = join(resolve(checkout), 'test/orivon-linux')
const specs = readdirSync(here).filter((name) => name.endsWith('.test.ts') && (names.length === 0 || names.some((one) => name.includes(one))))
mkdirSync(to, { recursive: true })
let status = 0
try {
  for (const shared of ['support.ts', 'peers.ts']) cpSync(join(here, shared), join(to, shared))
  for (const spec of specs) cpSync(join(here, spec), join(to, spec))
  for (const spec of specs) {
    const ran = spawnSync(process.execPath, ['scripts/run/run-headless.mjs', 'npx', 'vitest', 'run', '--config', 'test/vitest.e2e.config.ts', `test/orivon-linux/${spec}`], { cwd: resolve(checkout), stdio: 'inherit', env: { ...process.env, ORIVON_LINUX_SDK: process.env['ORIVON_LINUX_SDK'] ?? join(import.meta.dirname, '../../../../sdk/bin/orivon-sdk.js') } })
    status ||= ran.status ?? 1
  }
} finally {
  rmSync(to, { recursive: true, force: true })
}
process.exit(status)
