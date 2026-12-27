// The electron adapter, for a project whose `orivon.json` has an `electron` block. `build` runs the app's own command when it has
// one, makes the pages of the folder that command writes ready in the project's state folder (`adapters/static-pages.ts`, with each
// script of a listed page that loads a Node module or `electron` bundled over the app's one runtime), and runs the Electron stage
// on them (`assemble.ts`). The main process, the preload and a process may be files that command writes too: they are looked for once
// it has run. `start` does the same into a folder of its own, serves it, and makes the app again after each edit, which
// reloads the open pages; an app whose page has a dev server of its own (`electron.start`) is started with it instead (`dev.ts`).
// The folder the app's own command writes is read and never written: it belongs to the desktop build. The files of the app's
// desktop side in its pages' folder (`desktop-files.ts`) are no files of the site: they reach the tab as bundles. `build` says,
// as a hint, each file of the project main, the preload or a process reads from the app's folder that `electron.files` does not
// list (`file-reads.ts`).
import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { AdapterFailure, failureFindings } from '../adapters/failure.ts'
import { RAW } from '../adapters/raw.ts'
import { pagesOf } from '../adapters/static-pages.ts'
import type { PageBundles, Pages } from '../adapters/static-pages.ts'
import { servePages } from '../adapters/static-serve.ts'
import type { Adapter, AdapterContext } from '../adapters/types.ts'
import { ownBundler, releaseOf } from '../bundle/own-bundler.ts'
import type { BundleExtras, OwnBundler } from '../bundle/own-bundler.ts'
import { commandEnv } from '../command-env.ts'
import { startServer } from '../dev/server-process.ts'
import type { ServerProcess } from '../dev/server-process.ts'
import { countOf, hint, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ElectronSettings } from '../project.ts'
import { DEFAULTS, RELEASE_FOLDER, STATE_FOLDER } from '../project-settings.ts'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'
import * as words from '../words.ts'
import { layoutOf, sourcesOf } from './app.ts'
import type { AppLayout } from './app.ts'
import { placeParts } from './assemble.ts'
import { buildPlugins } from '../plugins/build.ts'
import type { BuiltPlugins } from '../plugins/build.ts'
import { bundleExtras, loadPlugins, pluginsLine } from '../plugins/find.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import { livePlugins } from '../plugins/live.ts'
import type { LivePlugins } from '../plugins/live.ts'
import { placePlugins } from '../plugins/place.ts'
import { bundleParts, partsRefused } from './bundles.ts'
import { desktopFiles } from './desktop-files.ts'
import { startWithDevServer } from './dev.ts'

/** The folder of the project's state folder the app is made ready in for `start`: `build` has its own (`RAW`). */
const SERVED = 'start'
/** How long after the last change of a file the app is made again: an editor that saves writes more than once. */
const SETTLE_MS = 100
/** How long after the app's own command ended a change of a file is still taken for the command's own: the notice of a write comes after the write. */
const OWN_WRITES_MS = 250
/** The folders of a project whose files are no source of the app. */
const UNWATCHED = ['node_modules', '.git', STATE_FOLDER, RELEASE_FOLDER]

interface Made {
  findings: Finding[]
  /** The boot script the pages now load; undefined when the app could not be made, and the pages are as the last making left them. */
  boot: string | undefined
  /** How many files of the pages this making wrote or removed. */
  changed: number
}

interface App {
  electron: ElectronSettings
  layout: AppLayout
  pages: Pages
  /**
   * Whether a change of a file now is taken for the app's own command writing: while it runs, and just after. A command may write
   * outside its pages too (a compiler's record of its last run), and a making that such a write started would start the next. A
   * file the developer saves meanwhile is taken for the command's as well, and is read at the next edit.
   */
  ownWrite (): boolean
  /** Makes the app in the folder: the command, the pages, the stage. Rejects with an `AdapterFailure` when the command fails or leaves no page. */
  make (): Promise<Made>
  /** Ends the app's own command if it runs, and has a making that is under way end at its next step, with nothing to say. */
  stop (): void
  /** Calls `edited` when the plugins' answer differs from the one the last making took. */
  follow (edited: () => void): void
  /** Lets go of the bundler and of the pages; for when no making is under way. */
  close (): Promise<void>
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function appOf (ctx: AdapterContext, folder: string): App {
  const { project } = ctx
  const block = project.settings.electron
  if (block === undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, words.required('electron'))])
  const electron: ElectronSettings = block
  const layout = layoutOf(electron)
  const out = join(project.stateDir, folder)
  // The scripts of the app's pages share the runtime the boot loads, as the main process and the preload do: a page with a copy
  // of `electron` of its own would talk to no one. A page the list does not name is a file of the site that no boot holds, so
  // its scripts carry their own modules, as a plain site's do. Each script of a listed page reads the folder of its own file.
  // What main and the others import is read again at each making, as an edit may change it.
  /** What the plugins of the making under way ask of every bundle. */
  let extras: BundleExtras = {}
  const shared: PageBundles = { shimModules: 'shared', pages: layout.pages.map((page) => page.path), dirname: 'source-folder', define: { 'process.env.NODE_ENV': '"production"' }, extras: () => extras }
  const pages = pagesOf(ctx, join(project.dir, layout.folder), out, shared, () => desktopFiles(project, electron))
  let bundler: Promise<OwnBundler> | undefined
  /** What `bundler` was made with. */
  let bundlerAsks = ''
  /** Under `start`, the holder of the plugins: the command's, which says what they found, else one of this app's own. */
  const live: LivePlugins | undefined = ctx.mode === 'start' ? ctx.live ?? livePlugins(project) : undefined
  /** The answer the last making took. */
  let taken: string | undefined
  /** Whether any making has placed plugins' files, so that a later one with none removes them. */
  let placed = false
  let line: string | undefined
  let command: ServerProcess | undefined
  let commandEnded = 0
  let madeOnce = false
  let stopped = false
  /** Ends a making that `stop` overtook: nothing of it is said. */
  const unlessStopped = (): void => { if (stopped) throw new AdapterFailure([]) }

  /**
   * The app's own command, started. Under `start` it is started as a dev server is, in a group of its own, so that `stop` ends
   * everything it started. Under `build` it shares the terminal with this process, and an interrupt there reaches both.
   */
  const launch = (text: string): ServerProcess => {
    if (ctx.mode === 'start') return startServer({ command: text, root: project.dir, env: process.env, output: 'inherit' })
    const child = spawn(text, { cwd: project.dir, env: commandEnv(project.dir, process.env), shell: true, stdio: 'inherit' })
    return {
      ended: new Promise((resolve) => {
        child.once('error', (error) => { resolve({ failed: error.message }) })
        child.once('exit', (code, signal) => { resolve(signal === null ? { code: code ?? 1 } : { signal }) })
      }),
      stop: () => {
        child.kill()
        return Promise.resolve()
      }
    }
  }

  /** The app's own command, run as the developer would run it; why it did not succeed, or undefined when it did. */
  const run = async (text: string): Promise<string | undefined> => {
    ctx.log(words.buildRunning(text))
    const running = launch(text)
    command = running
    const ended = await running.ended
    // What the command started and left behind ends with it.
    await running.stop()
    command = undefined
    commandEnded = Date.now()
    if ('failed' in ended) return words.electronBuildNotStarted(text, ended.failed)
    if ('signal' in ended) return words.electronBuildSignal(text, ended.signal)
    return ended.code === 0 ? undefined : words.electronBuildFailed(text, ended.code)
  }

  /** The plugins of one making, their builds ended; `built` is left out where one failed. */
  const plugins = async (): Promise<{ loaded: LoadedPlugins, built?: BuiltPlugins, said: Finding[] }> => {
    const say = (now: string | undefined): void => {
      if (now !== undefined && now !== line) ctx.log(now)
      line = now
    }
    if (live !== undefined) {
      const answer = await live.answer()
      taken = answer.signature
      if (ctx.live !== undefined) return { loaded: answer.loaded, said: [], ...(answer.failed ? {} : { built: answer.built }) }
      say(answer.line)
      return { loaded: answer.loaded, said: answer.findings, ...(answer.failed ? {} : { built: answer.built }) }
    }
    // The command that gave the plugins has said what they are and what their setup found.
    const loaded = ctx.plugins ?? await loadPlugins(project, { mode: ctx.mode })
    const said = ctx.plugins === undefined ? loaded.findings : []
    if (ctx.plugins === undefined) say(pluginsLine(loaded))
    if (loaded.findings.some((finding) => finding.level === 'problem')) return { loaded, said }
    const prepared = await buildPlugins(project, loaded)
    return { loaded, said: [...said, ...prepared.findings], ...(prepared.built === undefined ? {} : { built: prepared.built }) }
  }

  async function make (): Promise<Made> {
    const outside = layout.outside.map((page) => problem(words.PROJECT_FILE, words.electronPageOutside(page, layout.folder)))
    // A file `orivon.json` names as source may be one the app's own build writes, as its pages are: where one is missing and the
    // app has a build, the build runs first, and a part it leaves missing is the problem it is in an app with no build.
    const awaited = electron.build !== undefined && sourcesOf(electron).some((path) => !isFile(join(project.dir, path)))
    const before = awaited ? outside : [...outside, ...partsRefused(project, electron, ctx.shim)]
    if (before.length > 0) throw new AdapterFailure(before)
    if (electron.build !== undefined) {
      const failed = await run(electron.build)
      unlessStopped()
      if (failed !== undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, failed)])
      const left = awaited ? partsRefused(project, electron, ctx.shim) : []
      if (left.length > 0) throw new AdapterFailure(left)
    }
    const absent = layout.pages.filter((page) => !isFile(join(project.dir, layout.folder, page.path)))
    if (absent.length > 0) throw new AdapterFailure(absent.map((page) => problem(words.PROJECT_FILE, words.electronNoPage(page.source, electron.build))))
    // Every plugin's build ends before anything is bundled: a module a bundle takes may be one a build writes. It runs before a
    // page is touched too, so one that fails leaves the pages as the last making left them.
    const { loaded, built, said } = await plugins()
    unlessStopped()
    if (built === undefined) return { findings: said, boot: undefined, changed: 0 }
    extras = bundleExtras(project, loaded)
    if (bundler !== undefined && JSON.stringify(extras) !== bundlerAsks) {
      const before = bundler
      bundler = undefined
      await before.then((one) => one.close(), () => undefined)
    }
    bundlerAsks = JSON.stringify(extras)
    bundler ??= ownBundler(project, ctx.shim, extras)
    const bundle = await bundler.catch((error: unknown) => {
      bundler = undefined
      throw error
    })
    unlessStopped()
    const input = { project, electron, outDir: out, bundle, shim: ctx.shim, release: releaseOf(project, ctx.mode), early: built.early !== undefined }
    // The first pass over the pages empties the folder. From then on the parts are bundled before a page is touched, so when one
    // cannot be, the pages stay as the last making left them.
    const early = madeOnce ? await bundleParts(input) : undefined
    if (early !== undefined && early.parts === undefined) return { findings: [...said, ...early.findings], boot: undefined, changed: 0 }
    unlessStopped()
    const passed = await pages.pass()
    madeOnce = true
    const parts = early ?? await bundleParts(input)
    const assembled = placeParts({ project, rawDir: out, dev: ctx.mode === 'start', shim: ctx.shim, plugins: built }, parts)
    const packed = countOf(assembled.problems, 'problem') > 0 || (!placed && built.files.size === 0) ? { findings: [], changed: 0 } : placePlugins(out, built)
    placed ||= built.files.size > 0
    return { findings: [...said, ...passed.findings, ...assembled.problems, ...packed.findings], boot: assembled.boot, changed: passed.changed.length + packed.changed }
  }

  return {
    electron,
    layout,
    pages,
    ownWrite: () => electron.build !== undefined && (command !== undefined || Date.now() - commandEnded < OWN_WRITES_MS),
    make,
    follow (edited) {
      live?.onChange(() => { if (live.held()?.signature !== taken) edited() })
    },
    stop () {
      stopped = true
      void command?.stop()
    },
    async close () {
      if (ctx.live === undefined) live?.close()
      await command?.stop()
      const made = bundler
      bundler = undefined
      if (made !== undefined) await made.then((one) => one.close(), () => undefined)
      await pages.close()
    }
  }
}

/** What the app was made of, in a line. */
const assembledLine = (app: App): string => words.electronAssembled(app.layout.pages.length, app.electron.preload !== undefined, (app.electron.processes ?? []).length)

export const electronAdapter: Adapter = {
  id: 'electron',
  async start (ctx) {
    const electron = ctx.project.settings.electron
    if (electron?.start !== undefined) return startWithDevServer(ctx, electron, electron.start, join(ctx.project.stateDir, SERVED))
    const app = appOf(ctx, SERVED)
    /** The findings of the last making, as lines: one that is still there after an edit is not said again. */
    let last = new Set<string>()
    const say = (findings: readonly Finding[]): void => {
      const lines = findings.map((finding) => words.findingLine(finding))
      for (const line of new Set(lines)) if (!last.has(line)) ctx.log(line)
      last = new Set(lines)
    }
    let boot: string | undefined
    try {
      const first = await app.make()
      say(first.findings)
      const problems = countOf(first.findings, 'problem')
      if (problems > 0) throw new Error(words.electronNotBuilt(problems))
      boot = first.boot
    } catch (error) {
      await app.close()
      throw error
    }
    ctx.log(assembledLine(app))
    const entry = ctx.project.manifestSource.entry ?? app.layout.pages[0]?.path ?? 'index.html'
    const served = await servePages({ root: app.pages.out, entry, manifest: ctx.manifest, log: (line) => { ctx.log(line) } }).catch(async (error: unknown) => {
      await app.close()
      throw error
    })

    let closed = false
    let timer: NodeJS.Timeout | undefined
    let running: Promise<void> | undefined
    let again = false
    const remake = async (): Promise<void> => {
      do {
        again = false
        try {
          const made = await app.make()
          if (closed) return
          say(made.findings)
          if (made.changed > 0 || (made.boot !== undefined && made.boot !== boot)) {
            boot = made.boot ?? boot
            ctx.log(words.electronChanged)
            served.changed()
          }
        } catch (error) {
          if (!closed) say(failureFindings(error))
        }
      } while (again && !closed)
    }
    const edited = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (running !== undefined) {
          again = true
          return
        }
        running = remake().finally(() => { running = undefined })
      }, SETTLE_MS)
    }
    app.follow(edited)
    const unwatched = [...UNWATCHED, ctx.project.settings.out, DEFAULTS.electronOut, ...(app.electron.build !== undefined && app.layout.folder !== '' ? [app.layout.folder] : [])]
    const isSource = (name: string): boolean => !name.split('/').includes('node_modules') && !unwatched.some((folder) => name === folder || name.startsWith(`${folder}/`))
    let watcher: TreeWatch | undefined
    try {
      watcher = watchTree(ctx.project.dir, (name) => { if (!app.ownWrite() && (name === null || isSource(name))) edited() }, (error) => { ctx.log(words.electronWatchFailed(ctx.project.dir, error.message)) })
    } catch (error) {
      ctx.log(words.electronWatchFailed(ctx.project.dir, (error as Error).message))
    }
    return {
      upstream: served.upstream,
      async close () {
        closed = true
        clearTimeout(timer)
        watcher?.close()
        // A making under way holds the bundler and the pages: it ends first, and then they are let go.
        app.stop()
        await running
        await served.close()
        await app.close()
      }
    }
  },
  async build (ctx) {
    const app = appOf(ctx, RAW)
    try {
      const made = await app.make()
      const problems = countOf(made.findings, 'problem')
      const { unlistedReads } = await import('./file-reads.ts')
      const { forkFindings, unlistedForks } = await import('./process-forks.ts')
      const reads = problems > 0 ? [] : unlistedReads(ctx.project, app.electron).map((read) => hint(`${read.file}:${String(read.line)}`, words.electronUnlistedRead(read.path)))
      const forks = problems > 0 ? [] : forkFindings(unlistedForks(ctx.project, app.electron))
      for (const finding of [...made.findings, ...reads, ...forks]) ctx.log(words.findingLine(finding))
      if (problems > 0) throw new Error(words.electronNotBuilt(problems))
      ctx.log(assembledLine(app))
      return { rawDir: app.pages.out }
    } finally {
      await app.close()
    }
  }
}
