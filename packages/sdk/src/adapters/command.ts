// The command adapter: starts and builds a project through commands, the ones its `orivon.json` writes or the ones of its
// framework's row. The command runs as the developer would run it, in the project's folder with its own `node_modules/.bin`
// first on the PATH; the dev server answers where the command says, and the build's output is staged from where it is written.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { outUnchanged, writesOut } from '../bundle/build-record.ts'
import { commandEnv } from '../command-env.ts'
import { devEnvOf } from '../dev/framework-env.ts'
import { startServer } from '../dev/server-process.ts'
import type { ServerProcess } from '../dev/server-process.ts'
import { waitForAddress } from '../dev/wait.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { makingOf } from '../project.ts'
import type { Build, Project } from '../project.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import * as words from '../words.ts'
import { AdapterFailure } from './failure.ts'
import { RAW, rawDirOf } from './raw.ts'
import type { Adapter } from './types.ts'

/** Runs `command` in `root` through the system shell, with the project's own `node_modules/.bin` first on the PATH and its output passed through; why it did not succeed, with the exit code to end in, or undefined when it did. */
export function runCommand (command: string, root: string, env: NodeJS.ProcessEnv): { status: number, why: string } | undefined {
  const ran = spawnSync(command, { cwd: root, env: commandEnv(root, env), shell: true, stdio: 'inherit' })
  if (ran.error !== undefined) return { status: 1, why: words.buildCommandNotStarted(command, ran.error.message) }
  if (ran.signal !== null) return { status: 1, why: words.buildCommandSignal(command, ran.signal) }
  return ran.status === 0 ? undefined : { status: ran.status ?? 1, why: words.buildCommandFailed(command, ran.status ?? 1) }
}

export function isFolder (path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** The out folder the last build left is not the framework's output: it goes, so a command that writes there writes into an empty folder. */
export function clearOwnOut (project: Project, build: Build): void {
  if (writesOut(project, build) && existsSync(project.outDir) && outUnchanged(project)) rmSync(project.outDir, { recursive: true, force: true })
}

/**
 * The folder the site is staged from: the build's output where it is, or, for an output that is the out folder itself, that output
 * moved to `.orivon/raw` (the last one moved, with `noRun`, when the out folder is still the one the last build left). Findings
 * when there is none.
 */
export function rawOf (project: Project, build: Build, noRun: boolean): { dir?: string, findings: Finding[] } {
  const output = join(project.dir, build.output)
  const none = { findings: [problem(build.output, noRun ? words.buildNoOutputNoRun : words.buildNoOutput)] }
  if (!writesOut(project, build)) return isFolder(output) ? { dir: output, findings: [] } : none
  const raw = rawDirOf(project)
  if (!isFolder(output) || outUnchanged(project)) return noRun && isFolder(raw) ? { dir: raw, findings: [] } : none
  try {
    mkdirSync(project.stateDir, { recursive: true })
    rmSync(raw, { recursive: true, force: true })
    renameSync(output, raw)
    return { dir: raw, findings: [] }
  } catch (error) {
    return { findings: [problem(`${STATE_FOLDER}/${RAW}`, words.cannotWrite(`${STATE_FOLDER}/${RAW}`, (error as Error).message))] }
  }
}

export const commandAdapter: Adapter = {
  id: 'command',
  async start (ctx) {
    const start = makingOf(ctx.project)?.start
    if (start === undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, words.devNoDevSection)])
    let server: ServerProcess
    try {
      server = startServer({ command: start.command, root: ctx.project.dir, env: devEnvOf(ctx.project, process.env), output: 'inherit' })
    } catch (error) {
      throw new AdapterFailure([problem(words.PROJECT_FILE, words.devServerNotStarted(start.command, (error as Error).message))])
    }
    const waiting = new AbortController()
    const first = await Promise.race([
      waitForAddress(new URL(start.url), { signal: waiting.signal, onNotice: () => { ctx.log(words.devWaitingForCommand(start.command, start.url)) } }),
      server.ended
    ])
    if (typeof first !== 'string') {
      waiting.abort()
      const why = 'code' in first ? words.devServerEndedFirst(start.command, first.code, start.url) : 'signal' in first ? words.devServerSignalledFirst(start.command, first.signal, start.url) : words.devServerNotStarted(start.command, first.failed)
      throw new AdapterFailure([problem(words.PROJECT_FILE, why)])
    }
    return { upstream: new URL(start.url).origin, close: () => server.stop() }
  },
  async build (ctx) {
    const build = makingOf(ctx.project)?.build
    if (build === undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, words.adaptersNoCommand('build'))])
    clearOwnOut(ctx.project, build)
    ctx.log(words.buildRunning(build.command))
    const failed = runCommand(build.command, ctx.project.dir, process.env)
    if (failed !== undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, failed.why)])
    const raw = rawOf(ctx.project, build, false)
    if (raw.dir === undefined) throw new AdapterFailure(raw.findings)
    return await Promise.resolve({ rawDir: raw.dir })
  }
}
