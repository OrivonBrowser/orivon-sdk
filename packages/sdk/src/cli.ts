#!/usr/bin/env node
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
