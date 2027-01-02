// `start` for an Electron app whose page has a dev server of its own (`electron.start`, a server of the page alone, such as Vite's).
// The command is started as a site's dev server is, and the proxy is put in front of the address it prints (`dev-server.ts`). The
// main process, the preload and each process are bundled as `build` bundles them, and the boot script is made with its config
// (`dev: true`); each page of the list the dev server answers, and each answer at a route of the app, is held behind that boot as
// the proxy sends it (`holdPage`, through the proxy's page hook), and the boot and the bundles are answered from memory beside it.
// Whether a page calls `require` is read from the dev server, as `build` reads it from the built page: such a page is given `require`
// by the boot, and the scripts the dev server serves are not bundled again, so a call of `require` in them is answered by the runtime
// when it runs. The files the app reads by path (`electron.files`) are packed as `build` packs them and named in the boot's config;
// the index, the parts and what a bundle needs beside it (`sqlite3.wasm`) stay in the folder and are answered from there. An edit of
// a file a bundle was made from bundles the parts again, an edit of a listed file packs the files again, and either reloads the open
// pages; any other edit is the dev server's, whose own hot reload goes on.
// The pages are the dev server's, so `electron.build` runs only where a part `orivon.json` names is not there yet, as a file that
// build writes: once, before anything is bundled.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { join, posix, relative, resolve, sep } from 'node:path'
import { AdapterFailure, failureFindings } from '../adapters/failure.ts'
import { callsRequire } from '../adapters/static-scan.ts'
import type { Adapter, AdapterContext } from '../adapters/types.ts'
import { fitPage } from '../bundle/page.ts'
import type { PageFile } from '../bundle/page.ts'
import { readPage } from '../bundle/page-read.ts'
import { scriptKind } from '../bundle/page-script.ts'
import { ownBundler } from '../bundle/own-bundler.ts'
import type { OwnBundler } from '../bundle/own-bundler.ts'
import type { Ended } from '../dev/server-process.ts'
import type { PageHook } from '../dev/proxy.ts'
import { commandEnv } from '../command-env.ts'
import { RELOAD_CODE, RELOAD_SCRIPT, RELOAD_TAG } from '../dev/proxy-reload.ts'
import type { DiskFile } from '../dev/proxy-store.ts'
import { NOTICE_MS } from '../dev/wait.ts'
import { countOf, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { interrupts } from '../interrupt.ts'
import type { BuiltPlugins } from '../plugins/build.ts'
import { bundleExtras, scratchOf } from '../plugins/find.ts'
import { livePlugins } from '../plugins/live.ts'
import { placePlugins, placedPaths } from '../plugins/place.ts'
import type { ElectronSettings } from '../project.ts'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'
import * as words from '../words.ts'
import { ELECTRON_FOLDER, layoutOf, sourcesOf } from './app.ts'
import type { AppLayout } from './app.ts'
import { bootScript } from './assemble.ts'
import { autoFiles, composedFor } from './auto-files.ts'
import { BUILT_FILE, bundleParts, partsRefused } from './bundles.ts'
import type { AppParts } from './bundles.ts'
import { reached, startDevServer } from './dev-server.ts'
import { packFiles } from './files-pack.ts'
import type { PackedFiles } from './files-pack.ts'
import { appServesScheme, letSchemesLoad } from './scheme-policy.ts'
import { letWorkerStart } from './worker-policy.ts'
import { fetchLinksFor, holdPage } from './page-hold.ts'
import type { FetchLinks } from './page-hold.ts'

/** How long after the last change of a file the parts are bundled again: an editor that saves writes more than once. */
const SETTLE_MS = 100
/** How long the dev server is given to answer a page or a script of it while the app is made. */
const READ_MS = 30_000
const RELOAD_FILE: PageFile = { path: RELOAD_SCRIPT, text: RELOAD_CODE }

/** What one making leaves for the pages: the boot they are held behind, and every file the proxy answers beside them. */
interface Made {
  boot: string
  /** How the pages' links to their held scripts are written for that boot. */
  links: FetchLinks
  /** The boot and the scripts it loads, held in memory. */
  files: PageFile[]
  /** What stays in the folder: the index and the parts of the packed files, and what a bundle needs beside it. */
  disk: DiskFile[]
  /** Whether a page's policy must allow a plugin's WebAssembly program, and a digest of the plugins' files. */
  wasm: boolean
  /** Whether the parts import WebAssembly of their own, which the page's policy is widened for too. */
  imports: boolean
  plugins: string
  /** The scripts and the index of the packed files, by name: what tells a making that changed the one from a making that changed the other. */
  scripts: string
  index: string | undefined
}

type Started = Awaited<ReturnType<Adapter['start']>>

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/** The files of the app's own folder that a making wrote and the pages load: the runtime, each bundle, the script a process starts from. */
const partFiles = (parts: AppParts): string[] =>
  [parts.runtime, parts.main.url, parts.preload?.url, parts.processRuntime, parts.programKernel, ...Object.values(parts.processes).map((part) => part.url)].filter((path): path is string => path !== undefined)

const digestOf = (built: BuiltPlugins): string => createHash('sha256').update([...built.files].flatMap(([name, own]) => [...own].map(([path, bytes]) => `${name}/${path}\0${createHash('sha256').update(bytes).digest('hex')}\n`)).join('')).digest('hex')

/** The text the dev server answers at `url`, or why it gave none. */
async function fetched (url: URL, accept: string): Promise<{ status: number, type: string, text: string } | { failed: string }> {
  try {
    const answer = await fetch(url, { headers: { accept }, signal: AbortSignal.timeout(READ_MS) })
    return { status: answer.status, type: answer.headers.get('content-type') ?? '', text: await answer.text() }
  } catch (error) {
    return { failed: error instanceof Error ? error.message : String(error) }
  }
}

/** Whether a script of the page `text`, which the dev server answered at `at`, calls `require` itself: one written in the page, or the file of one it names on the dev server. */
async function callsRequireAt (text: string, at: URL): Promise<boolean> {
  const page = readPage(text.replace(/^\uFEFF/, ''))
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  let from = at
  try {
    if (base !== undefined) from = new URL(base.attrs.get('href') ?? '', at)
  } catch {
    return false
  }
  for (const element of page.elements) {
    const kind = scriptKind(element.attrs)
    if (!element.html || element.name !== 'script' || (kind !== 'classic' && kind !== 'module')) continue
    const address = element.attrs.get('src')
    if (address === undefined) {
      if (callsRequire(element.text ?? '')) return true
      continue
    }
    let file: URL
    try {
      file = new URL(address, from)
    } catch {
      continue
    }
    if (file.origin !== at.origin) continue
    const script = await fetched(file, '*/*')
    if ('text' in script && script.status === 200 && callsRequire(script.text)) return true
  }
  return false
}

/** Whether each page of the list calls `require`, read from the dev server at `upstream`; a page it does not answer with HTML is a problem. */
async function readPages (upstream: string, layout: AppLayout): Promise<{ requires: boolean[], findings: Finding[] }> {
  const requires: boolean[] = []
  const findings: Finding[] = []
  for (const page of layout.pages) {
    const url = new URL(page.path.split('/').map(encodeURIComponent).join('/'), `${upstream}/`)
    const answer = await fetched(url, 'text/html')
    if ('failed' in answer || answer.status !== 200 || !/^text\/html/i.test(answer.type)) {
      findings.push(problem(words.PROJECT_FILE, words.electronStartNoPage(page.source, url.href, 'failed' in answer ? answer.failed : answer.status)))
      continue
    }
    requires.push(await callsRequireAt(answer.text, url))
  }
  return { requires, findings }
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** The app's own build `command`, run to its end in the project's folder; why it did not succeed, or undefined when it did. */
function builtOnce (ctx: AdapterContext, command: string): string | undefined {
  ctx.log(words.buildRunning(command))
  const ran = spawnSync(command, { cwd: ctx.project.dir, env: commandEnv(ctx.project.dir, process.env), shell: true, stdio: 'inherit' })
  if (ran.error !== undefined) return words.electronBuildNotStarted(command, ran.error.message)
  if (ran.signal !== null) return words.electronBuildSignal(command, ran.signal)
  return ran.status === 0 ? undefined : words.electronBuildFailed(command, ran.status ?? 1)
}

/** What stops the start of the dev server, said of `orivon.json`. */
function endedFirst (command: string, ended: Ended): Finding {
  if ('failed' in ended) return problem(words.PROJECT_FILE, words.electronStartNotStarted(command, ended.failed))
  if ('signal' in ended) return problem(words.PROJECT_FILE, words.electronStartSignal(command, ended.signal))
  return problem(words.PROJECT_FILE, words.electronStartEnded(command, ended.code))
}

/**
 * The app of `ctx` started with its own dev server `command`: the parts bundled into `out` (a folder of the project's state folder),
 * the dev server started and reached, and the page hook the proxy holds each page with. Rejects with an `AdapterFailure` when the
 * first making or the dev server fails, with everything it started ended.
 */
export async function startWithDevServer (ctx: AdapterContext, electron: ElectronSettings, command: string, out: string): Promise<Started> {
  const { project, shim } = ctx
  const layout = layoutOf(electron)
  if (electron.build !== undefined && sourcesOf(electron).some((path) => !isFile(join(project.dir, path)))) {
    const failed = builtOnce(ctx, electron.build)
    if (failed !== undefined) throw new AdapterFailure([problem(words.PROJECT_FILE, failed)])
  }
  const before = [...layout.outside.map((page) => problem(words.PROJECT_FILE, words.electronPageOutside(page, layout.folder))), ...partsRefused(project, electron, shim)]
  if (before.length > 0) throw new AdapterFailure(before)
  const root = real(project.dir)
  let bundler: Promise<OwnBundler> | undefined
  /** What `bundler` was made with. */
  let bundlerAsks = ''
  /** The holder of the plugins: the command's, which says what they found, else one of this app's own. */
  const live = ctx.live ?? livePlugins(project)
  /** The answer the last making took. */
  let taken: string | undefined
  /** Whether any making has placed plugins' files, so that a later one with none removes them. */
  let placed = false
  let line: string | undefined
  /** The source files the last makings read: an edit of one of them makes the app again. */
  let inputs = new Set<string>()
  /** How many edits of a listed file were seen, the packing of the files as they were at one count of them, and that count: packing reads every listed file, so it is done again only after such an edit. */
  let edits = 0
  let packed: PackedFiles | undefined
  let packedAt = -1
  /** What the code read at the packing before: a change of it packs again, as an edit of a listed file does. */
  let readBefore = ''
  /** The files packed by what the code reads (`auto-files.ts`), from the project's folder. */
  let readFiles: ReadonlySet<string> = new Set()
  const entries = (electron.files ?? []).map((entry) => posix.normalize(entry).replace(/\/+$/, ''))
  const written = [project.outDir, project.stateDir].map((folder) => relative(project.dir, folder).split(sep).join('/'))
  /** Whether `name`, from the project's folder, is a file `electron.files` lists: an entry or below one, and in no folder the SDK writes. */
  const isListed = (name: string): boolean =>
    readFiles.has(name) || !written.some((folder) => name === folder || name.startsWith(`${folder}/`)) && entries.some((entry) => entry === '.' || name === entry || name.startsWith(`${entry}/`))

  /**
   * The parts bundled, the pages read from the dev server at `upstream`, the listed files packed, and the boot made; nothing for the
   * pages when there is a problem, and nothing of the making before is removed then. A making that succeeds removes the scripts and the
   * packed files of the one before, as `build` does (`BUILT_FILE`).
   */
  async function make (upstream: string): Promise<{ made?: Made, findings: Finding[] }> {
    // Every plugin's build ends before anything is bundled.
    const answer = await live.answer()
    taken = answer.signature
    const { loaded, built } = answer
    if (ctx.live === undefined && answer.line !== line) {
      if (answer.line !== undefined) ctx.log(answer.line)
      line = answer.line
    }
    const fromPlugins = ctx.live === undefined ? answer.findings : []
    if (answer.failed) return { findings: fromPlugins }
    const extras = bundleExtras(project, loaded)
    if (bundler !== undefined && JSON.stringify(extras) !== bundlerAsks) {
      const before = bundler
      bundler = undefined
      await before.then((one) => one.close(), () => undefined)
    }
    bundlerAsks = JSON.stringify(extras)
    bundler ??= ownBundler(project, shim, extras)
    const bundle = await bundler.catch((error: unknown) => {
      bundler = undefined
      throw error
    })
    const parts = await bundleParts({ project, electron, outDir: out, bundle, shim, early: built.early !== undefined })
    inputs = new Set([...inputs, ...parts.inputs.map(real)])
    if (parts.parts === undefined) return { findings: [...fromPlugins, ...parts.findings] }
    const read = await readPages(upstream, layout)
    const seen = edits
    const auto = autoFiles(project, electron, await composedFor(project, loaded))
    const reads = JSON.stringify(auto)
    if (packed === undefined || packedAt !== seen || reads !== readBefore) packed = packFiles(project, out, undefined, auto)
    packedAt = seen
    readBefore = reads
    readFiles = new Set(auto.paths)
    const { files: index, written: kept, findings: said } = packed
    const findings = [...fromPlugins, ...parts.findings, ...read.findings, ...said]
    if (countOf(said, 'problem') > 0) packed = undefined
    if (countOf(findings, 'problem') > 0) return { findings }
    if (placed || built.files.size > 0) {
      const made = placePlugins(out, built)
      findings.push(...made.findings)
      placed ||= built.files.size > 0
      if (countOf(made.findings, 'problem') > 0) return { findings }
    }
    const boot = bootScript({ project, rawDir: out, dev: true, shim, plugins: built }, layout, parts.parts, index, read.requires)
    const scripts = partFiles(parts.parts)
    const files = [boot, ...scripts.map((path) => ({ path, text: readFileSync(join(out, path), 'utf8') }))]
    const disk: DiskFile[] = []
    for (const entry of readdirSync(join(out, ELECTRON_FOLDER), { withFileTypes: true })) {
      const path = `${ELECTRON_FOLDER}/${entry.name}`
      if (!entry.isFile() || scripts.includes(path)) continue
      if (BUILT_FILE.test(entry.name) && !kept.includes(path) && parts.parts.wasm?.includes(path) !== true) rmSync(join(out, path), { force: true })
      else disk.push({ path, file: join(out, path) })
    }
    for (const path of placedPaths(built)) disk.push({ path, file: join(out, path) })
    // A plugin's answer may follow from a file it read; a module in its scratch is no source of the project.
    const scratch = real(scratchOf(project, '.')) + sep
    const followed = [...loaded.read(), ...built.sources].map((path) => real(join(project.dir, path)))
    inputs = new Set([...parts.inputs.map(real), ...followed].filter((file) => !file.startsWith(scratch)))
    return { made: { wasm: built.wasm, imports: parts.parts.wasm !== undefined, plugins: digestOf(built), boot: boot.path, links: fetchLinksFor(parts.parts.bootText), files, disk, scripts: scripts.join(' '), index: index?.index }, findings }
  }

  const server = startDevServer(command, project.dir, process.env)
  const letGo = async (): Promise<void> => {
    if (ctx.live === undefined) live.close()
    await server.process.stop()
    const made = bundler
    bundler = undefined
    if (made !== undefined) await made.then((one) => one.close(), () => undefined)
  }
  ctx.log(words.buildRunning(command))
  let current: Made | undefined
  let upstream: string
  /** The findings of the last making, as lines: one that is still there after an edit is not said again. */
  let said = new Set<string>()
  try {
    const interrupted = interrupts()
    const found = await reached(server, interrupted.signal, (address) => { ctx.log(words.electronStartWaiting(command, address)) }, NOTICE_MS).finally(() => { interrupted.release() })
    if (found.kind === 'stopped') throw new AdapterFailure([])
    if (found.kind === 'ended') throw new AdapterFailure([endedFirst(command, found.ended)])
    if (found.kind === 'https') throw new AdapterFailure([problem(words.PROJECT_FILE, words.electronStartHttps(command, found.address))])
    upstream = found.upstream
    const first = await make(upstream)
    if (first.made === undefined) throw new AdapterFailure(first.findings)
    for (const finding of first.findings) ctx.log(words.findingLine(finding))
    said = new Set(first.findings.map((finding) => words.findingLine(finding)))
    current = first.made
  } catch (error) {
    await letGo()
    throw error
  }
  ctx.log(words.electronAssembled(layout.pages.length, electron.preload !== undefined, (electron.processes ?? []).length))
  let closed = false
  // The proxy cannot be told that the dev server is gone, and answers that it is unreached: the developer is told why.
  void server.process.ended.then((how) => {
    if (!closed) ctx.log(words.findingLine(problem(words.PROJECT_FILE, words.electronStartGone(command, 'code' in how ? how.code : 'signal' in how ? how.signal : how.failed))))
  })

  const listeners = new Set<() => void>()
  const say = (findings: readonly Finding[]): void => {
    const lines = findings.map((finding) => words.findingLine(finding))
    for (const line of new Set(lines)) if (!said.has(line)) ctx.log(line)
    said = new Set(lines)
  }
  let timer: NodeJS.Timeout | undefined
  let running: Promise<void> | undefined
  let again = false
  const remake = async (): Promise<void> => {
    do {
      again = false
      try {
        const next = await make(upstream)
        if (closed) return
        say(next.findings)
        if (next.made !== undefined && (next.made.boot !== current?.boot || next.made.plugins !== current.plugins)) {
          const filesAlone = next.made.scripts === current?.scripts && next.made.index !== current.index
          current = next.made
          ctx.log(filesAlone ? words.electronStartFilesChanged : words.electronStartChanged)
          for (const listener of listeners) listener()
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
  live.onChange(() => { if (live.held()?.signature !== taken) edited() })
  let watcher: TreeWatch | undefined
  try {
    watcher = watchTree(project.dir, (name) => {
      const listed = (entries.length > 0 || readFiles.size > 0) && (name === null || isListed(name))
      if (listed) edits += 1
      if (name === null || listed || inputs.has(join(root, name.split('/').join(sep)))) edited()
    }, (error) => { ctx.log(words.electronWatchFailed(project.dir, error.message)) })
  } catch (error) {
    ctx.log(words.electronWatchFailed(project.dir, (error as Error).message))
  }

  const pageFolder = join(project.dir, layout.folder)
  /**
   * Whether an HTML answer at `path` is a route of the app: an address that is no file of the page folder, nor a folder of it with an
   * index page, and whose last part has no dot. Orivon answers a built site there with its first page (`synced/path.ts`), so the
   * answer is held behind the boot as that page is, and the main process starts at a reload there as at the first page.
   */
  const isRoute = (path: string): boolean =>
    !path.slice(path.lastIndexOf('/') + 1).includes('.') && !isFile(join(pageFolder, path)) && !isFile(join(pageFolder, path, 'index.html'))

  const pages: PageHook = {
    change (text, path) {
      const made = current
      if (made === undefined || !(layout.pages.some((page) => page.path === path) || isRoute(path))) return { text, files: [], findings: [] }
      const shown = letSchemesLoad(text, path, () => appServesScheme(inputs))
      const open = letWorkerStart(shown.text, path, { program: made.wasm, imports: made.imports })
      const held = holdPage(open.text, path, made.boot, made.links)
      if (countOf(held.findings, 'problem') > 0) return { text, files: [], findings: held.findings }
      const reloading = fitPage(held.text, path, { form: 'relative', aheadOfCode: RELOAD_TAG, placedScript: RELOAD_SCRIPT })
      return { text: reloading.text, files: [...held.files, ...reloading.files, RELOAD_FILE, ...made.files], findings: [...shown.findings, ...open.findings, ...held.findings, ...reloading.findings], disk: made.disk }
    },
    watch (changed) {
      listeners.add(changed)
      return () => { listeners.delete(changed) }
    }
  }
  return {
    upstream,
    pages,
    async close () {
      closed = true
      clearTimeout(timer)
      watcher?.close()
      listeners.clear()
      await server.process.stop()
      await running
      await letGo()
    }
  }
}
