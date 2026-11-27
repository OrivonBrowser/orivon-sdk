// Ending a process and everything it started where there is no process group to signal, which is Windows: its own `taskkill`. The
// program is named by its full path under the system folder, never by a bare name: a program started by a bare name is looked for in
// the current folder first, and here that is the project's.
import { spawn, spawnSync } from 'node:child_process'
import { win32 } from 'node:path'

/** The arguments of the program that ends a process and everything under it. */
export const taskkillArgs = (pid: number): string[] => ['/pid', String(pid), '/T', '/F']

/** Where Windows is when its environment does not say: the folder it installs itself in. */
const DEFAULT_SYSTEM_FOLDER = 'C:\\Windows'
/** The longest the exit hook waits for the program, in milliseconds: this process is ending and must end. */
const EXIT_WAIT_MS = 5000

/** A path with a drive, which no current folder can change the meaning of. */
const hasDrive = (path: string | undefined): path is string => path !== undefined && /^[A-Za-z]:[\\/]/.test(path)

/** The system folder `SystemRoot` names (Windows sets it for every process), else `windir`; `C:\Windows` when neither is a path with a drive. */
function systemFolder (env: NodeJS.ProcessEnv): string {
  return [env.SystemRoot, env.SYSTEMROOT, env.windir].find(hasDrive) ?? DEFAULT_SYSTEM_FOLDER
}

/** The program and the arguments that end the tree of `pid`: `taskkill.exe` in the system folder's `System32`, by its full path. */
export function taskkillCommand (pid: number, env: NodeJS.ProcessEnv): { file: string, args: string[] } {
  return { file: win32.join(systemFolder(env), 'System32', 'taskkill.exe'), args: taskkillArgs(pid) }
}

/** Runs the program that ends a tree; a spec passes one that runs nothing. */
export interface TreeKiller {
  /** Runs the program and settles once it has ended, or could not be started. */
  run: (file: string, args: string[]) => Promise<void>
  /** Runs the program and waits for it, where nothing asynchronous finishes: the end of this process. */
  runNow: (file: string, args: string[]) => void
}

export const systemKiller: TreeKiller = {
  run: (file, args) => new Promise((done) => {
    const killer = spawn(file, args, { stdio: 'ignore', windowsHide: true })
    killer.once('error', () => { done() })
    killer.once('exit', () => { done() })
  }),
  runNow: (file, args) => { spawnSync(file, args, { stdio: 'ignore', windowsHide: true, timeout: EXIT_WAIT_MS }) }
}
