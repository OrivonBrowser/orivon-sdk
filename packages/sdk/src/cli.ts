#!/usr/bin/env node
// This file imports nothing from the workspace at its top. From source, Node must run the standards package with
// --experimental-transform-types (two of its synced files declare constructor parameter properties, which type
// stripping cannot run), and the shim npm writes on Windows drops a flag from a shebang, so the file re-runs itself
// with the flag before it loads the commands. A release is built to JavaScript and never takes this path.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { cannotRerun } from './words.ts'

const FLAG = '--experimental-transform-types'

if (import.meta.url.endsWith('.ts') && !process.execArgv.includes(FLAG) && !(process.env['NODE_OPTIONS'] ?? '').includes(FLAG)) {
  const run = spawnSync(process.execPath, [FLAG, '--disable-warning=ExperimentalWarning', fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' })
  if (run.error !== undefined) process.stderr.write(`${cannotRerun(run.error.message)}\n`)
  process.exit(run.status ?? 1)
}

// A reader that closes the pipe early (`| head`) ends the command quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0)
    throw error
  })
}

const { main } = await import('./main.ts')
// Questions are asked only where a person can answer them: a script or a pipe gets each default.
const prompter = process.stdin.isTTY && process.stdout.isTTY ? (await import('./prompt.ts')).createPrompter(process.stdin, process.stdout) : undefined
process.exitCode = await main(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  ...(prompter === undefined ? {} : { ask: prompter.ask })
})
prompter?.close()
