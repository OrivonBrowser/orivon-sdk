#!/usr/bin/env node
// run.mjs <browser checkout> [name...]: runs the specs of this folder as tests/orivon/run.mjs runs its own.
// LIFE_SITE names the site `orivon-sdk build` made of life.c.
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
const to = join(resolve(checkout), 'test/life')
const specs = readdirSync(here).filter((name) => name.endsWith('.e2e.ts') && (names.length === 0 || names.some((one) => name.includes(one))))
mkdirSync(to, { recursive: true })
let status = 0
try {
  cpSync(join(here, '../../orivon/support.ts'), join(to, 'support.ts'))
  for (const spec of specs) cpSync(join(here, spec), join(to, spec.replace('.e2e.ts', '.test.ts')))
  for (const spec of specs) {
    const ran = spawnSync(process.execPath, ['scripts/run/run-headless.mjs', 'npx', 'vitest', 'run', '--config', 'test/vitest.e2e.config.ts', `test/life/${spec.replace('.e2e.ts', '.test.ts')}`], { cwd: resolve(checkout), stdio: 'inherit', env: { ...process.env, ORIVON_LINUX_SDK: process.env['ORIVON_LINUX_SDK'] ?? join(here, '../../../../../sdk/bin/orivon-sdk.js') } })
    status ||= ran.status ?? 1
  }
} finally {
  rmSync(to, { recursive: true, force: true })
}
process.exit(status)
