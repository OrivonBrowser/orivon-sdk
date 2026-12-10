// `orivon-sdk dev` in a project with a build and a `start` section: the project's own dev server started, and in front of it the
// proxy of `src/dev/` on the port Orivon keeps a site's grant for, so the pages the dev server writes run under the policy Orivon
// serves an installed site with. It says the one address to open, and ends both on Ctrl+C or when the dev server ends.
import type { Parsed } from '../args.ts'
import { sourceOf } from '../bundle/build-source.ts'
import type { Source } from '../bundle/build-source.ts'
import { problem } from '../findings.ts'
import { startDevProxy } from '../dev/proxy.ts'
import type { DevProxy } from '../dev/proxy.ts'
import { startServer } from '../dev/server-process.ts'
import type { Ended, ServerProcess, Spawner } from '../dev/server-process.ts'
import { accepts, waitForAddress } from '../dev/wait.ts'
import type { Clock } from '../dev/wait.ts'
import { interrupts } from '../interrupt.ts'
import type { Io } from '../main.ts'
import type { Detection } from '../detect/types.ts'
import { detectionOf } from '../manifest/compose.ts'
import { readProject } from '../project.ts'
import type { Project, Start } from '../project.ts'
import * as words from '../words.ts'

/** The switches of the folder flow, which a project with a build has no use for. */
const FOLDER_SWITCHES = ['no-watch', 'recipe']

export interface DevSiteOptions {
  /** Ends the command: the watch of a folder, or the proxy and the dev server; by default Ctrl+C and a termination request do. */
  signal?: AbortSignal
  /** The port of the proxy, in place of the project's `port`; 0 asks the system for a free one. */
  port?: number
  /** Called once the proxy listens, with where. */
  listening?: (at: { port: number }) => void
  /** The time the wait for the dev server reads; the system's by default. */
  clock?: Clock
  /** How long the dev server's group is given to end before it is ended; five seconds by default. */
  graceMs?: number
  /** Where the dev server's output goes: this process's own by default, or a file descriptor. */
  output?: number
  /** Starts the dev server's shell command; Node's `spawn` by default. */
  spawn?: Spawner
}

/** The project as `dev` reads it when it has a build, and its file as a finding names it. */
export interface SiteProject {
  project: Project
  file: string
}

/** The manifest the proxy serves, composed again from `orivon.json` as it is now, so an edit there shows on the next request; none while the file is refused. */
function servedManifest (dir: string, detected: Detection): Source['bytes'] | undefined {
  const { project } = readProject(dir)
  return project === undefined ? undefined : sourceOf(project, detected).source?.bytes
}

type Outcome = { kind: 'wait', result: 'answered' | 'aborted' } | { kind: 'ended', ended: Ended }

/** What the dev server's ending is told as, and the code the command ends in: its own, or 1 for a signal or a start that failed. */
function endingOf (ended: Ended): { code: number, said: string | undefined } {
  if ('code' in ended) return { code: ended.code, said: words.devServerEnded(ended.code) }
  return { code: 1, said: 'signal' in ended ? words.devServerSignalled(ended.signal) : undefined }
}

/** The command, once the proxy listens and the dev server (unless `--no-run`) is started: waits for the address, says where to open, and holds until it is told to stop or the dev server ends. */
async function hold (io: Io, project: SiteProject, proxy: DevProxy, server: ServerProcess | undefined, stop: AbortSignal, options: DevSiteOptions): Promise<number> {
  const { file } = project
  const dev = project.project.settings.start as Start
  const waiting = new AbortController()
  const answered = waitForAddress(new URL(dev.url), {
    signal: AbortSignal.any([stop, waiting.signal]),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    // The wait ends the moment the command does, so a notice is only ever said while the command runs.
    onNotice: () => { io.out(server === undefined ? words.devWaiting(dev.url) : words.devWaitingForCommand(dev.command, dev.url)) },
    onFound: (address) => { proxy.found(address) }
  })
  const first = await Promise.race<Outcome>([
    answered.then((result) => ({ kind: 'wait' as const, result })),
    ...(server === undefined ? [] : [server.ended.then((ended) => ({ kind: 'ended' as const, ended }))])
  ])
  waiting.abort()
  await answered
  if (first.kind === 'ended') {
    const ended = first.ended
    const why = 'code' in ended ? words.devServerEndedFirst(dev.command, ended.code, dev.url) : 'signal' in ended ? words.devServerSignalledFirst(dev.command, ended.signal, dev.url) : words.devServerNotStarted(dev.command, ended.failed)
    io.out(words.findingLine(problem(file, why)))
    return 'code' in ended && ended.code !== 0 ? ended.code : 1
  }
  if (first.result === 'aborted') return 0
  io.out(words.devAnswersAt(dev.url))
  io.out(words.devOpen(`http://127.0.0.1:${String(proxy.port)}`, server !== undefined))
  const stopped = new Promise<'stopped'>((done) => {
    if (stop.aborted) done('stopped')
    else stop.addEventListener('abort', () => { done('stopped') }, { once: true })
  })
  const last = await Promise.race<'stopped' | Ended>([stopped, ...(server === undefined ? [] : [server.ended])])
  if (last === 'stopped') return 0
  const { code, said } = endingOf(last)
  if (said !== undefined) io.out(said)
  return code
}

export async function runSite (parsed: Parsed, shell: Io, project: SiteProject, options: DevSiteOptions): Promise<number> {
  // Every line this command prints carries a value of the project's own file (the command, the address, the folder): what a terminal acts on is shown as its code point.
  const io: Io = { ...shell, out: (line) => { shell.out(words.withCodePoints(line)) } }
  const { file } = project
  const { dir: root, settings } = project.project
  const dev = settings.start
  if (dev === undefined) {
    io.out(words.findingLine(problem(file, words.devNoDevSection)))
    return 1
  }
  for (const name of FOLDER_SWITCHES) {
    if (parsed.switches.has(name)) {
      io.err(words.usageError(words.devFlagWithBuild(`--${name}`)))
      return 2
    }
  }
  const detected = await detectionOf(project.project)
  const source = sourceOf(project.project, detected)
  for (const finding of source.findings) io.out(words.findingLine(finding))
  if (source.source === undefined) return 1
  const ending = options.signal === undefined ? interrupts() : { signal: options.signal, release: () => undefined }
  // A dev server started where another program answers moves to the next port, and the proxy would serve that program as the site.
  if (!parsed.switches.has('no-run') && (await accepts(new URL(dev.url), ending.signal)) !== undefined) {
    ending.release()
    io.out(words.findingLine(problem(file, words.devAddressTaken(dev.url))))
    return 1
  }
  const wanted = options.port ?? settings.port
  let proxy: DevProxy
  try {
    proxy = await startDevProxy({
      upstream: new URL(dev.url),
      port: wanted,
      manifest: () => servedManifest(root, detected),
      log: (line) => { io.out(line) }
    })
  } catch (error) {
    ending.release()
    const failed = error as NodeJS.ErrnoException
    io.out(words.findingLine(problem(file, failed.code === 'EADDRINUSE' ? words.devPortInUse(wanted) : words.devListenFailed(wanted, failed.message))))
    return 1
  }
  options.listening?.({ port: proxy.port })
  let server: ServerProcess | undefined
  try {
    if (!parsed.switches.has('no-run')) {
      io.out(words.devStarting(dev.command))
      try {
        server = startServer({ command: dev.command, root, env: io.env, output: options.output ?? 'inherit', ...(options.spawn === undefined ? {} : { spawn: options.spawn }), ...(options.graceMs === undefined ? {} : { graceMs: options.graceMs }) })
      } catch (error) {
        io.out(words.findingLine(problem(file, words.devServerNotStarted(dev.command, (error as Error).message))))
        return 1
      }
    }
    return await hold(io, project, proxy, server, ending.signal, options)
  } finally {
    await proxy.close()
    await server?.stop()
    ending.release()
  }
}
