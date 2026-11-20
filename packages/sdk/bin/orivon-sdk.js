#!/usr/bin/env node
// The executable: says in one line when this Node is too old to run the command line, and otherwise loads it, from `dist/` in
// a published package and from the TypeScript source in a clone. Plain JavaScript and no import of a `.ts` file, so any Node reads it.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { refusal } from './node-version.js'

const own = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const said = refusal(process.versions.node, own.engines?.node ?? '')
if (said === undefined) {
  const built = new URL('../dist/src/cli.js', import.meta.url)
  await import((existsSync(fileURLToPath(built)) ? built : new URL('../src/cli.ts', import.meta.url)).href)
} else {
  process.stderr.write(`${said}\n`)
  process.exitCode = 1
}
