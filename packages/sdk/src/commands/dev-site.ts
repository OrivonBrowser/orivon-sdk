// `orivon-sdk start` in a project whose site is made: the project served, and in front of it the proxy of `src/dev/` on the port
// Orivon keeps a site's grant for, so the pages run under the policy Orivon serves an installed site with, beside the manifest
// composed from `orivon.json` and what the source needs. A project a command serves has that command started as its dev server;
// any other is started by the adapter of its framework, with the Permissions block printed first and again when an edit changes
// it; an Electron app with a build of its own has the block printed once that build has run for the first time, since it writes
// what the block is read from. The proxy changes each page through one hook: the adapter's own, or the one that tells a page that
// imports `electron` that it runs in Electron (`electron/identity-script.ts`). A site whose code needs its permissions has each
// page wait for them as its built page does: whether it waits is read from the project as it is now, and said in one line when an
// edit changes it. A framework that runs its own Vite is stopped before its dev server starts when its config lacks the SDK's
// plugin and the code imports a Node module (`plugin-line.ts`). It says the one address to open, with the line every framework
// prints (`Web3site ready: open ...`), and on a line of its own what Ctrl+C ends; and it ends everything on Ctrl+C, or when the
// command's dev server ends. An Astro project's command is given the variable that keeps its dev server in the foreground where an
// AI agent runs `start` (`dev/framework-env.ts`).
import { failureFindings } from '../adapters/failure.ts'
import { adapterFor } from '../adapters/index.ts'
import { pluginLineMissing } from '../adapters/plugin-line.ts'
import type { Adapter } from '../adapters/types.ts'
import type { Parsed } from '../args.ts'
import { sourceOf } from '../bundle/build-source.ts'
import type { Source } from '../bundle/build-source.ts'
import { problem, warning } from '../findings.ts'
import { startDevProxy } from '../dev/proxy.ts'
import type { DevProxy, PageHook } from '../dev/proxy.ts'
import type { PageWait } from '../dev/proxy-fit.ts'
import { devEnvOf } from '../dev/framework-env.ts'
import { forkedServer } from '../dev/forked.ts'
import { startServer } from '../dev/server-process.ts'
import type { Ended, ServerProcess, Spawner } from '../dev/server-process.ts'
import { accepts, waitForAddress } from '../dev/wait.ts'
import type { Clock } from '../dev/wait.ts'
import { interrupts } from '../interrupt.ts'
import type { Io } from '../main.ts'
import type { Detection } from '../detect/types.ts'
import { identityHook } from '../electron/identity-script.ts'
import { workletHook } from '../worklets.ts'
import { detectionOf } from '../manifest/compose.ts'
import type { PluginManifest } from '../manifest/compose.ts'
import { NO_PLUGINS, bundleExtras, pluginManifests } from '../plugins/find.ts'
import { livePlugins } from '../plugins/live.ts'
import type { Answer } from '../plugins/live.ts'
import { servedPlugins } from '../plugins/site.ts'
import { answerServerFile } from '../server/files.ts'
import { gateOf, loadProject, makingOf, readProject } from '../project.ts'
import type { Project, Start } from '../project.ts'
import { RELEASE_FOLDER, STATE_FOLDER } from '../project-settings.ts'
import { isReportRow } from '../report/support.ts'
import { startProgram } from '../linux/start.ts'
import { shimRoot } from '../shim-location.ts'
import { watchTree } from '../watch-tree.ts'
import * as words from '../words.ts'
import { siteReport } from './site-report.ts'

/** The switches of the folder flow, which a project with a build has no use for. */
const FOLDER_SWITCHES = ['no-watch', 'recipe']
/** The switch of a project whose own command is its dev server. */
const COMMAND_SWITCH = 'no-run'
/** How long the project's folder is quiet before an edit is read, in milliseconds. */
const QUIET_MS = 100
const LOOPBACK = '127.0.0.1'
/** The folders of a project an edit in which changes nothing `start` reads. */
const UNREAD_FOLDERS = ['node_modules', '.git', STATE_FOLDER, RELEASE_FOLDER]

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
  /** The adapter of a project its framework serves, in place of the one `adapterFor` gives. */
  adapter?: Adapter
  /** How long the project's folder is quiet before an edit is read; a tenth of a second by default. */
  quietMs?: number
}

/** The project as `dev` reads it when it has a build, and its file as a finding names it. */
export interface SiteProject {
  project: Project
  file: string
}

/** What an answer of the plugins says, as lines. */
const pluginLines = (answer: Answer): string[] =>
  [...(answer.line === undefined ? [] : [answer.line]), ...answer.findings.map(words.findingLine), ...(answer.kept ? [words.PLUGINS_KEPT] : [])]

/** The manifest the proxy serves, composed again from `orivon.json` as it is now, so an edit there shows on the next request; none while the file is refused. */
function servedManifest (dir: string, detected: Detection, plugins: readonly PluginManifest[]): Source['bytes'] | undefined {
  const { project } = readProject(dir)
  return project === undefined ? undefined : sourceOf(project, detected, plugins).source?.bytes
}

/**
 * What the pages of `project` are made to wait with when its source `waits` for its permissions (`waitsForGrant`): the mode of its
 * visitor page. Nothing for a site that does not wait, and with `gate` off, where `build` places no visitor page either.
 */
function waitOf (project: Project, waits: boolean): PageWait | undefined {
  const { mode } = gateOf(project.settings)
  return waits && mode !== 'off' ? { mode } : undefined
}

/** What is said of the `start` the project's file writes; nothing for a project that writes none. */
function ownStartLines ({ settings }: Project): string[] {
  if (settings.electron !== undefined) return settings.electron.start === undefined ? [] : words.startOwnCommand(settings.electron.build === undefined ? 'app-no-build' : 'app')
  return settings.start === undefined ? [] : words.startOwnCommand(settings.build === undefined ? 'framework' : 'site')
}

type Outcome = { kind: 'wait', result: 'answered' | 'aborted' } | { kind: 'ended', ended: Ended }

/** What the dev server's ending is told as, and the code the command ends in: its own, or 1 for a signal or a start that failed. */
function endingOf (ended: Ended): { code: number, said: string | undefined } {
  if ('code' in ended) return { code: ended.code, said: words.devServerEnded(ended.code) }
  return { code: 1, said: 'signal' in ended ? words.devServerSignalled(ended.signal) : undefined }
}

/** The command, once the proxy listens and the dev server (unless `--no-run`) is started: waits for the address, says where to open, and holds until it is told to stop or the dev server ends. */
async function hold (io: Io, project: SiteProject, dev: Start, proxy: DevProxy, server: ServerProcess | undefined, stop: AbortSignal, options: DevSiteOptions): Promise<number> {
  const { file } = project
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
    for (const line of ownStartLines(project.project)) io.out(line)
    return 'code' in ended && ended.code !== 0 ? ended.code : 1
  }
  if (first.result === 'aborted') return 0
  io.out(words.devAnswersAt(dev.url))
  io.out(words.startReady(`http://${LOOPBACK}:${String(proxy.port)}`))
  io.out(words.devStops(server !== undefined))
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

/** Settles when `signal` aborts. */
function aborted (signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (signal.aborted) done()
    else signal.addEventListener('abort', () => { done() }, { once: true })
  })
}

/**
 * Calls `changed` once the folder of `project` has been quiet for `quietMs` after an edit, one call at a time, until the returned
 * function is called; an edit under `node_modules`, `.git`, `.orivon` or the out folder is none. Says so once, with `failed`, when
 * the folder cannot be watched.
 */
function watchProject (project: Project, quietMs: number, changed: () => Promise<void>, say: (line: string) => void, failed: (reason: string) => string = words.startWatchFailed): () => void {
  const unread = [...UNREAD_FOLDERS, project.settings.out]
  const isUnread = (name: string): boolean => unread.some((folder) => name === folder || name.startsWith(`${folder}/`))
  let timer: NodeJS.Timeout | undefined
  let running = false
  let again = false
  const settle = async (): Promise<void> => {
    if (running) {
      again = true
      return
    }
    running = true
    do {
      again = false
      await changed().catch(() => undefined)
    } while (again)
    running = false
  }
  try {
    const watcher = watchTree(project.dir, (name) => {
      if (name !== null && isUnread(name)) return
      clearTimeout(timer)
      timer = setTimeout(() => { void settle() }, quietMs)
    })
    return () => {
      clearTimeout(timer)
      watcher.close()
    }
  } catch (error) {
    say(words.findingLine(warning(words.PROJECT_FILE, failed((error as Error).message))))
    return () => undefined
  }
}

/**
 * `start` in a project its framework serves: what the source needs said first, the project started by its adapter, the proxy put
 * in front of it with the manifest composed from the file and the source, and the one line that says where to open it. Every edit
 * is read again: the manifest served is the one the project gives now (none while its file is refused), what the source needs
 * is said again when it changed, and whether the pages wait for the site's permissions is the answer of that reading, said in one
 * line when it changed. Holds until it is told to stop.
 */
async function runMade (parsed: Parsed, io: Io, site: SiteProject, options: DevSiteOptions): Promise<number> {
  const { file, project } = site
  for (const name of [...FOLDER_SWITCHES, COMMAND_SWITCH]) {
    if (parsed.switches.has(name)) {
      io.err(words.usageError(name === COMMAND_SWITCH ? words.startFlagNotHere(`--${name}`, project.settings.electron === undefined ? 'framework' : 'electron') : words.devFlagWithBuild(`--${name}`)))
      return 2
    }
  }
  const say = (lines: readonly string[]): void => { for (const line of lines) io.out(line) }
  const served = servedPlugins()
  const report = { full: parsed.switches.has('full') }
  const electron = project.settings.electron !== undefined
  const live = livePlugins(project, { env: io.env })
  const atStart = await live.answer()
  // An Electron app's own stage places its plugins' files; the lines of its plugins are said apart from the report.
  const take = (answer: Answer): void => { if (!electron && !answer.failed) served.take(answer.built) }
  take(atStart)
  // Taken as soon as an answer differs: a page told to reload asks for the files of this one.
  live.onChange(() => { const held = live.held(); if (held !== undefined) take(held) })
  let toldPlugins = pluginLines(atStart).join('\n')
  if (electron) say(pluginLines(atStart))
  if (atStart.failed) {
    if (!electron) say(pluginLines(atStart))
    live.close()
    return 1
  }
  const ownStart = ownStartLines(project)
  /** What `project` as it is now serves and says of itself. */
  const read = async (now: Project, answer: Answer): Promise<{ manifest: Buffer | undefined, lines: string[], detected: Detection, wait: PageWait | undefined }> => {
    const detected = await detectionOf(now, answer.loaded)
    const source = sourceOf(now, detected, pluginManifests(answer.loaded))
    return { manifest: source.source?.bytes, lines: [...(electron ? [] : pluginLines(answer)), ...siteReport(now, detected, report), ...source.findings.map(words.findingLine)], detected, wait: waitOf(now, source.source?.waits === true) }
  }
  const first = await read(project, atStart)
  // An Electron app's own build writes files the reading takes (the scripts of its pages, a main process that build makes), and
  // its adapter may run that build as it starts: what is said and served is then the reading made once it has started.
  const readOnceStarted = project.settings.electron?.build !== undefined
  if (!readOnceStarted || first.manifest === undefined) say(first.lines)
  if (first.manifest === undefined) {
    live.close()
    return 1
  }
  let manifest: Buffer | undefined = first.manifest
  /** What the pages wait with, as the last reading that gave a manifest found it: a project that cannot be read keeps the answer it had. */
  let wait = first.wait
  /** The project and what its source needs, as the last read found them: what the identity of each page is read from. */
  let current = { project, detected: first.detected }
  let said = first.lines.join('\n')
  const ending = options.signal === undefined ? interrupts() : { signal: options.signal, release: () => undefined }
  const closing: (() => Promise<void> | void)[] = [ending.release, () => { live.close() }]
  try {
    let upstream: string
    let pages: PageHook
    let adapterId: Adapter['id'] | undefined
    try {
      const shim = shimRoot(io.env)
      say(ownStart)
      const adapter = options.adapter ?? await adapterFor(project)
      adapterId = adapter.id
      const started = await adapter.start({ project, mode: 'start', shim, log: (line) => { io.out(line) }, live, manifest: () => manifest })
      closing.push(() => started.close())
      upstream = started.upstream
      pages = served.pages(workletHook(started.pages ?? identityHook(() => current, shim), () => current.detected, shim))
    } catch (error) {
      const failed = failureFindings(error).map(words.findingLine)
      // A stop asked for by the developer fails with nothing to say.
      say(failed.length === 0 ? [] : [...failed, ...ownStart])
      return 1
    }
    if (readOnceStarted) {
      const started = await read(project, await live.answer())
      say(started.lines)
      if (started.manifest === undefined) return 1
      manifest = started.manifest
      wait = started.wait
      current = { project, detected: started.detected }
      said = started.lines.join('\n')
    }
    // Next.js and a project's own dev server read what an import leads to once, when they start.
    const readOnce = ['next', 'command'].includes(adapterId ?? '')
    let toldAgain = false
    const sayStartAgain = (answer: Answer): void => {
      if (!readOnce || toldAgain || answer.asks === atStart.asks) return
      toldAgain = true
      io.out(words.PLUGINS_START_AGAIN)
    }
    const wanted = options.port ?? project.settings.port
    const forked = forkedServer({ now: () => current, shim: shimRoot(io.env), extras: () => bundleExtras(project, live.held()?.loaded ?? NO_PLUGINS), say: (finding) => { io.out(words.findingLine(finding)) } })
    closing.push(() => forked.close())
    let proxy: DevProxy
    try {
      proxy = await startDevProxy({ upstream: new URL(upstream), port: wanted, manifest: () => manifest, log: (line) => { io.out(line) }, pages, wait: () => wait, forked: (pathname) => served.answer(pathname) ?? answerServerFile(current.project, pathname) ?? forked.answer(pathname) })
    } catch (error) {
      const failed = error as NodeJS.ErrnoException
      io.out(words.findingLine(problem(file, failed.code === 'EADDRINUSE' ? words.devPortInUse(wanted) : words.devListenFailed(wanted, failed.message))))
      return 1
    }
    closing.push(() => proxy.close())
    options.listening?.({ port: proxy.port })
    io.out(words.startReady(`http://${LOOPBACK}:${String(proxy.port)}`))
    closing.push(watchProject(project, options.quietMs ?? QUIET_MS, async () => {
      const loaded = loadProject(project.dir)
      if (loaded.project === undefined) {
        manifest = undefined
        proxy.reread()
        return
      }
      const answer = await live.answer()
      const lines = pluginLines(answer)
      if (lines.join('\n') !== toldPlugins) {
        toldPlugins = lines.join('\n')
        if (electron) say(lines)
      }
      // A plugin that failed leaves the running page and its manifest as they were.
      if (answer.failed) {
        if (!electron && lines.join('\n') !== said) {
          said = lines.join('\n')
          say(lines)
        }
        return
      }
      take(answer)
      sayStartAgain(answer)
      const now = await read(loaded.project, answer)
      manifest = now.manifest
      current = { project: loaded.project, detected: now.detected }
      if (now.lines.join('\n') !== said) {
        said = now.lines.join('\n')
        say(now.lines)
      }
      if (now.manifest !== undefined) {
        if ((now.wait === undefined) !== (wait === undefined)) io.out(now.wait === undefined ? words.startWaitsNoMore : words.startWaits)
        wait = now.wait
      }
      proxy.reread()
    }, io.out))
    await aborted(ending.signal)
    return 0
  } finally {
    for (const close of closing.reverse()) await close()
  }
}

export async function runSite (parsed: Parsed, shell: Io, project: SiteProject, options: DevSiteOptions): Promise<number> {
  // Every line this command prints carries a value of the project's own file (the command, the address, the folder): what a terminal acts on is shown as its code point.
  // A row of the support report already shows each of its values by its code points, and keeps the mark of its level.
  const io: Io = { ...shell, out: (line) => { shell.out(isReportRow(line) ? line : words.withCodePoints(line)) } }
  const { file } = project
  // A Linux program is built before anything is served, and again on each save.
  const program = await startProgram(project.project, file, io)
  if (program.failed) return 1
  try {
    return await runProject(parsed, io, project, options)
  } finally {
    program.started?.close()
  }
}

async function runProject (parsed: Parsed, io: Io, project: SiteProject, options: DevSiteOptions): Promise<number> {
  const { file } = project
  const { dir: root, settings } = project.project
  const making = makingOf(project.project)
  if (making !== undefined && making.maker !== 'command' && making.start === undefined) return runMade(parsed, io, project, options)
  const dev = making?.start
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
  const served = servedPlugins()
  const live = livePlugins(project.project, { env: io.env })
  const atStart = await live.answer()
  let plugins = atStart
  const manifests = (): PluginManifest[] => pluginManifests(plugins.loaded)
  served.take(plugins.built)
  const detected = await detectionOf(project.project, plugins.loaded)
  const source = sourceOf(project.project, detected, manifests())
  for (const line of pluginLines(plugins)) io.out(line)
  if (plugins.failed) {
    live.close()
    return 1
  }
  for (const line of siteReport(project.project, detected, { full: parsed.switches.has('full') })) io.out(line)
  for (const finding of source.findings) io.out(words.findingLine(finding))
  if (source.source === undefined) {
    live.close()
    return 1
  }
  // A framework run by its own command is stopped before its command runs when its config lacks the plugin the code needs (`plugin-line.ts`).
  const lacking = parsed.switches.has('no-run') ? undefined : await pluginLineMissing(project.project, detected)
  if (lacking !== undefined) {
    io.out(words.findingLine(lacking))
    live.close()
    return 1
  }
  const ending = options.signal === undefined ? interrupts() : { signal: options.signal, release: () => undefined }
  // A dev server started where another program answers moves to the next port, and the proxy would serve that program as the site.
  if (!parsed.switches.has('no-run') && (await accepts(new URL(dev.url), ending.signal)) !== undefined) {
    ending.release()
    live.close()
    io.out(words.findingLine(problem(file, words.devAddressTaken(dev.url))))
    return 1
  }
  /** What the pages wait with, as the last reading of `orivon.json` that gave a manifest found it. */
  let wait = waitOf(project.project, source.source.waits)
  const waitNow = (): PageWait | undefined => {
    const now = readProject(root).project
    const made = now === undefined ? undefined : sourceOf(now, detected, manifests()).source
    if (now !== undefined && made !== undefined) wait = waitOf(now, made.waits)
    return wait
  }
  const wanted = options.port ?? settings.port
  const forked = forkedServer({ now: () => ({ project: project.project, detected }), shim: shimRoot(io.env), extras: () => bundleExtras(project.project, plugins.loaded), say: (finding) => { io.out(words.findingLine(finding)) } })
  let proxy: DevProxy
  try {
    proxy = await startDevProxy({
      upstream: new URL(dev.url),
      port: wanted,
      manifest: () => servedManifest(root, detected, manifests()),
      log: (line) => { io.out(line) },
      pages: served.pages(workletHook(identityHook(() => ({ project: project.project, detected }), shimRoot(io.env)), () => detected, shimRoot(io.env))),
      wait: waitNow,
      forked: (pathname) => served.answer(pathname) ?? forked.answer(pathname)
    })
  } catch (error) {
    ending.release()
    await forked.close()
    live.close()
    const failed = error as NodeJS.ErrnoException
    io.out(words.findingLine(problem(file, failed.code === 'EADDRINUSE' ? words.devPortInUse(wanted) : words.devListenFailed(wanted, failed.message))))
    return 1
  }
  options.listening?.({ port: proxy.port })
  // An edit of the project's file is read when the next page or the manifest is asked; the watch says when the site starts or stops to wait, and tells the pages that wait.
  let waits = wait !== undefined
  let told = pluginLines(plugins).join('\n')
  let toldAgain = false
  const unwatch = watchProject(project.project, options.quietMs ?? QUIET_MS, async () => {
    // An edit of what a plugin reads changes what it gives; the dev server's own bundler reads what an import leads to once.
    const again = await live.answer()
    const lines = pluginLines(again).join('\n')
    if (lines !== told) for (const line of pluginLines(again)) io.out(line)
    told = lines
    if (!again.failed) {
      plugins = again
      served.take(again.built)
      if (!toldAgain && again.asks !== atStart.asks) {
        toldAgain = true
        io.out(words.PLUGINS_START_AGAIN)
      }
    }
    const now = waitNow() !== undefined
    if (now !== waits) io.out(now ? words.startWaits : words.startWaitsNoMore)
    waits = now
    proxy.reread()
  }, io.out, words.startWatchFailedWait)
  let server: ServerProcess | undefined
  try {
    if (!parsed.switches.has('no-run')) {
      io.out(words.devStarting(dev.command))
      for (const line of ownStartLines(project.project)) io.out(line)
      try {
        server = startServer({ command: dev.command, root, env: devEnvOf(project.project, io.env), output: options.output ?? 'inherit', ...(options.spawn === undefined ? {} : { spawn: options.spawn }), ...(options.graceMs === undefined ? {} : { graceMs: options.graceMs }) })
      } catch (error) {
        io.out(words.findingLine(problem(file, words.devServerNotStarted(dev.command, (error as Error).message))))
        return 1
      }
    }
    return await hold(io, project, dev, proxy, server, ending.signal, options)
  } finally {
    unwatch()
    live.close()
    await proxy.close()
    await forked.close()
    await server?.stop()
    ending.release()
  }
}
