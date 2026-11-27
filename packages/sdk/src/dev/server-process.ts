// The project's own dev server, as a process this command answers for. It is started the way `build` starts its command (the
// system shell, the project's folder, `node_modules/.bin` first on the `PATH`), with its input closed and its output passed
// through, and where the platform has process groups, in a group of its own: the tree it starts is then ended with it, a Ctrl+C
// at the terminal reaches this command alone, and nothing the command started outlives it.
import { spawn } from 'node:child_process'
import type { ChildProcess, SpawnOptions } from 'node:child_process'
import { commandEnv } from '../command-env.ts'
import { systemKiller, taskkillCommand } from './tree-end.ts'
import type { TreeKiller } from './tree-end.ts'

export { taskkillArgs } from './tree-end.ts'

/** `child_process.spawn` for a shell command; a spec passes one that records what it was asked. */
export type Spawner = (command: string, options: SpawnOptions) => ChildProcess

/** How the shell's process ended: with a code, with a signal, or not at all because it could not be started. */
export type Ended = { code: number } | { signal: string } | { failed: string }

export interface ServerOptions {
  command: string
  /** The project's folder: where the command runs and whose `node_modules/.bin` leads the `PATH`. */
  root: string
  env: NodeJS.ProcessEnv
  /** Where the command's standard output and error output go: this process's own, or a file descriptor. */
  output: number | 'inherit'
  spawn?: Spawner
  /** How long a group is given to end after it is asked to, before it is ended; `GRACE_MS` when left out. */
  graceMs?: number
  /** Runs the program that ends a tree where there is no group to signal (Windows); the system's `taskkill` by default. */
  killer?: TreeKiller
}

export interface ServerProcess {
  /** Settles once the process the shell started has ended, by itself or ended by `stop`. */
  ended: Promise<Ended>
  /** Asks everything the command started to end and, past the grace period, ends it; settles once none is left. Safe to call again, and after the process ended on its own. */
  stop: () => Promise<void>
}

/** What a dev server is given to finish what it is doing when it is asked to end, in milliseconds. */
export const GRACE_MS = 5000
/** What is waited, after the group is ended outright, for the system to report it gone. */
const ENDED_WITHIN_MS = 2000
const POLL_MS = 25

const posix = (platform: NodeJS.Platform): boolean => platform !== 'win32'

/** Whether any process is left in the group `pid` leads. The group of a pid that is not a leader is no group: nothing here signals one. */
function groupAlive (pid: number): boolean {
  try {
    process.kill(-pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function signalGroup (pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal)
  } catch {
    // The group is gone: that is what was wanted.
  }
}

/** Settles with whether the group `pid` led is empty, once it is or after `ms`. */
async function emptiedWithin (pid: number, ms: number): Promise<boolean> {
  for (let waited = 0; groupAlive(pid); waited += POLL_MS) {
    if (waited >= ms) return false
    await new Promise((done) => setTimeout(done, POLL_MS))
  }
  return true
}

export function startServer (options: ServerOptions, platform: NodeJS.Platform = process.platform): ServerProcess {
  const launch: Spawner = options.spawn ?? ((command, spawnOptions) => spawn(command, spawnOptions))
  const child = launch(options.command, {
    cwd: options.root,
    env: commandEnv(options.root, options.env),
    shell: true,
    stdio: ['ignore', options.output, options.output],
    detached: posix(platform),
    windowsHide: true
  })
  const pid = child.pid
  const ended = new Promise<Ended>((resolve) => {
    child.once('error', (error) => { resolve({ failed: error.message }) })
    child.once('exit', (code, signal) => { resolve(signal === null ? { code: code ?? 1 } : { signal }) })
  })
  const killer = options.killer ?? systemKiller
  // Once the process has ended its pid is no longer its own, and a tree is never ended by it where there is no group to tell.
  let leaderGone = false
  child.once('exit', () => { leaderGone = true })
  // A command that stops without reaching `stop` (a failure of its own) still leaves nothing running.
  const last = (): void => {
    if (pid === undefined) return
    if (posix(platform)) {
      signalGroup(pid, 'SIGKILL')
      return
    }
    if (leaderGone) return
    const { file, args } = taskkillCommand(pid, process.env)
    killer.runNow(file, args)
  }
  process.once('exit', last)
  let stopping: Promise<void> | undefined
  const end = async (): Promise<void> => {
    if (pid === undefined) return
    if (!posix(platform)) {
      if (leaderGone) return
      const { file, args } = taskkillCommand(pid, process.env)
      await killer.run(file, args)
      return
    }
    if (!groupAlive(pid)) return
    signalGroup(pid, 'SIGTERM')
    if (await emptiedWithin(pid, options.graceMs ?? GRACE_MS)) return
    signalGroup(pid, 'SIGKILL')
    await emptiedWithin(pid, ENDED_WITHIN_MS)
  }
  return {
    ended,
    stop: () => stopping ??= end().finally(() => { process.off('exit', last) })
  }
}
