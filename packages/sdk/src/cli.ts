#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import type { Prompter } from './prompt.ts'

// A reader that closes the pipe early (`| head`) ends the command quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(process.exitCode ?? 0)
    throw error
  })
}

const [{ main }, { updateCheck }] = await Promise.all([import('./main.ts'), import('./update-check.ts')])
const updateNotice = updateCheck(process.env, process.stderr.isTTY === true, fileURLToPath(import.meta.url))
// Answers come from a person at a terminal, or from standard input when that is a pipe or a file; a terminal whose
// output is redirected has nobody to see a question, so it gets each default. The reader is made at the first question,
// so a command that asks nothing never touches standard input.
const piped = process.stdin.isTTY !== true
const asks = piped || process.stdout.isTTY === true
let prompter: Prompter | undefined
const ask = async (question: string): Promise<string | undefined> => {
  prompter ??= (await import('./prompt.ts')).createPrompter(process.stdin, process.stdout)
  return prompter.ask(question)
}
process.exitCode = await main(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  ...(asks ? { ask, scripted: piped } : {}),
  ...(updateNotice === undefined ? {} : { updateNotice })
})
prompter?.close()
