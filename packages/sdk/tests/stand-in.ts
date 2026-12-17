// A program the tests put on a PATH of their own in place of a real one (npm, pnpm), and the program of a real package as npm puts
// it in `node_modules/.bin`: a Node script, started by a `.cmd` file where Windows' shell looks for a program and by a shell script
// elsewhere, so a command the SDK runs by name finds it on every system.
import { chmodSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'

/** Writes the program `name` into `bin`; `script` is the JavaScript it runs, its arguments in `process.argv.slice(2)`. */
export function writeStandIn (bin: string, name: string, script: string): void {
  writeFileSync(join(bin, `${name}.mjs`), script)
  writeLauncher(bin, name, join(bin, `${name}.mjs`))
}

/** Writes into `bin` the program `name`, which runs the Node script at the path `script` with its arguments. */
export function writeLauncher (bin: string, name: string, script: string): void {
  writeFileSync(join(bin, `${name}.cmd`), `@node "${script}" %*\r\n`)
  writeFileSync(join(bin, name), `#!/bin/sh\nexec node "${script}" "$@"\n`)
  chmodSync(join(bin, name), 0o755)
}

/** A PATH of `bin` and the folder of the Node that runs the tests, which runs the stand-ins. */
export const pathWith = (bin: string): string => [bin, dirname(process.execPath)].join(delimiter)

/** The script of a package manager that adds `<name> <arguments> in <folder>` to `log`, then prints `said` and ends with `FAKE_EXIT` (0 unset). */
export const managerScript = (name: string, log: string, said = ''): string => [
  "import { appendFileSync } from 'node:fs'",
  `appendFileSync(${JSON.stringify(log)}, \`${name} \${process.argv.slice(2).join(' ')} in \${process.cwd()}\\n\`)`,
  ...(said === '' ? [] : [`console.log(${JSON.stringify(said)})`]),
  "process.exitCode = Number(process.env['FAKE_EXIT'] ?? 0)",
  ''
].join('\n')
