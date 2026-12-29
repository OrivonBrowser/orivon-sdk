// The command line without its process: which command runs, with what, and the exit code it ends in. Exit codes:
// 0 nothing found, 1 problems found, 2 the command line was wrong.
import { parseArgs } from './args.ts'
import type { CommandSpec, Parsed } from './args.ts'
import * as words from './words.ts'

export interface Io {
  cwd: string
  env: NodeJS.ProcessEnv
  /** One line to standard output. */
  out(line: string): void
  /** One line to standard error. */
  err(line: string): void
  /** One question to the person at the keyboard: the line they answer, or undefined when the input ended. Absent when nobody is there to ask. */
  ask?(question: string): Promise<string | undefined>
  /** True when `ask` reads answers a script wrote ahead (a pipe or a file) and not a person who can correct one: a refused answer ends `init`, and the end of the input leaves each question its default. */
  scripted?: boolean
  /** The line that says npm holds a newer orivon-sdk, or undefined; absent when this run does not ask (`update-check.ts`). */
  updateNotice?(): Promise<string | undefined>
}

interface Command {
  spec: CommandSpec
  run(parsed: Parsed, io: Io): Promise<number>
}

/** One row per command, loaded when it is asked for: a later step adds its own row and its line of `HELP`. */
const COMMANDS: Readonly<Record<string, () => Promise<Command>>> = {
  build: () => import('./commands/build.ts'),
  check: () => import('./commands/check.ts'),
  dev: () => import('./commands/dev.ts'),
  doctor: () => import('./commands/doctor.ts'),
  hash: () => import('./commands/hash.ts'),
  init: () => import('./commands/init.ts'),
  listing: () => import('./commands/listing.ts'),
  pack: () => import('./commands/pack.ts'),
  preview: () => import('./commands/preview.ts'),
  release: () => import('./commands/release.ts'),
  start: () => import('./commands/dev.ts'),
  test: () => import('./commands/test.ts')
}

const HELP_FLAGS = ['--help', '-h']
const VERSION_FLAGS = ['--version', '-v']

/** The SDK's version and the newest Orivon it is synced to, in the words of the `doctor` row. */
async function versionText (): Promise<string> {
  const [{ SDK_VERSION }, { loadCompat }] = await Promise.all([import('./version.ts'), import('./compat.ts')])
  const newest = loadCompat().at(-1)
  return words.versionLine(SDK_VERSION, newest === undefined ? words.doctorSyncedNone : words.doctorSyncedAt(newest.commit, newest.orivonVersion))
}

export async function main (argv: readonly string[], io: Io): Promise<number> {
  const [name, ...rest] = argv
  if (name === undefined) {
    io.err(words.usageError(words.noCommand))
    io.err(words.HELP)
    return 2
  }
  // `linux` passes a program's own flags on, so its arguments are read by itself.
  if (name === 'linux' && !HELP_FLAGS.includes(rest[0] ?? '')) return (await import('./commands/linux.ts')).runLinux(rest, io)
  if (name === 'help' || HELP_FLAGS.includes(name) || rest.some((argument) => HELP_FLAGS.includes(argument))) {
    io.out(words.HELP)
    return 0
  }
  if (VERSION_FLAGS.includes(name)) {
    io.out(await versionText())
    return 0
  }
  const load = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined
  if (load === undefined) {
    io.err(words.usageError(words.unknownCommand(name)))
    io.err(words.HELP)
    return 2
  }
  const command = await load()
  const parsed = parseArgs(name, rest, command.spec)
  if (!parsed.ok) {
    io.err(words.usageError(parsed.message))
    return 2
  }
  const notice = await io.updateNotice?.()
  if (notice !== undefined) io.err(notice)
  return command.run(parsed.parsed, io)
}
