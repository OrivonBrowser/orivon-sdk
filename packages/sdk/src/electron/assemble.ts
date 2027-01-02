// The Electron stage of a build: what turns a folder of built pages into an app that starts in a tab. The main process, the
// preload and each process are bundled into `orivon-electron/` of the folder (`bundles.ts`), the files the app reads by path are
// packed beside them (`files-pack.ts`), the shim's boot script is written there with the call that hands it the config, and each
// page `orivon.json` lists is held behind it (`page-hold.ts`). The same stage runs for `build` and, with `dev` set, each time
// `start` makes the app again.
import { isUtf8 } from 'node:buffer'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { callsRequire } from '../adapters/static-scan.ts'
import { baseFolder, folderOf } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { scriptKind } from '../bundle/page-script.ts'
import type { OwnBundler } from '../bundle/own-bundler.ts'
import { NOTHING_BUILT } from '../plugins/build.ts'
import type { BuiltPlugins } from '../plugins/build.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { APP_PATH, ELECTRON_FOLDER, layoutOf, mainPlaceOf } from './app.ts'
import type { AppLayout } from './app.ts'
import type { BootConfig } from './boot-config.ts'
import { BUILT_FILE, bundleParts, hashed, partsRefused } from './bundles.ts'
import type { AppParts, PartsResult } from './bundles.ts'
import { autoFiles, composedFor } from './auto-files.ts'
import { packFiles } from './files-pack.ts'
import { identityOf } from './identity.ts'
import { inflatePages } from './inflate.ts'
import { fetchLinksFor, holdPage, siteFile } from './page-hold.ts'
import { appServesScheme, letSchemesLoad } from './scheme-policy.ts'
import { letWorkerStart } from './worker-policy.ts'

export interface AssembleInput {
  project: Project
  /** The folder that holds the built pages, which the site is staged from: the stage writes into it. */
  rawDir: string
  bundle: OwnBundler
  /** What the manifest declares (`composedFor`): the files the code reads are packed only where it holds `fs`. */
  capabilities?: unknown
  /** Set by `start`: the boot then shows in the page a main process that opens no window. */
  dev?: boolean
  /** The shim's folder; `shimRoot()` when left out. */
  shim?: string
  /** What the plugins of the project built; nothing when left out. */
  plugins?: BuiltPlugins
}

export interface Assembled {
  /** What was found, of every level: a warning or a hint among them stops nothing. */
  problems: Finding[]
  /** The source files the bundles were made from, absolute: an edit of one changes the app. */
  inputs: string[]
  /** The boot script written, from the root of `rawDir`; left out when there is a problem, and for a project that is no Electron app. */
  boot?: string
  /** How many pages wait for the main process. */
  pages?: number
}

/** What is wrong with the project before anything is bundled: a page listed outside the site, a source or a page that is no file, a shim with no boot. */
function refused (project: Project, layout: AppLayout, rawDir: string, shim: string): Finding[] {
  const electron = project.settings.electron
  if (electron === undefined) return []
  const outside = layout.outside.map((page) => problem(words.PROJECT_FILE, words.electronPageOutside(page, layout.folder)))
  const noPage = layout.pages.filter((page) => !isFile(join(rawDir, page.path))).map((page) => problem(words.PROJECT_FILE, words.electronNoPage(page.source, electron.build)))
  return [...outside, ...partsRefused(project, electron, shim), ...noPage]
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Whether a script of the page at `path`, in the folder `dir` the app's own build wrote, calls `require` itself: the boot then
 * gives the page a `require` of its own, as a window with Node integration has. The page is read as the app has it, before any
 * script of it was bundled, since a bundle asks the runtime for its modules and never the page.
 */
export function pageCallsRequire (dir: string, path: string): boolean {
  let page
  try {
    page = readPage(readFileSync(join(dir, path), 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return false
  }
  const folder = folderOf(path)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
  return page.elements.some((element) => {
    const kind = scriptKind(element.attrs)
    if (!element.html || element.name !== 'script' || (kind !== 'classic' && kind !== 'module')) return false
    const address = element.attrs.get('src')
    if (address === undefined) return callsRequire(element.text ?? '')
    const file = baseDir === undefined ? undefined : siteFile(address, baseDir)
    try {
      return file !== undefined && callsRequire(readFileSync(join(dir, file), 'utf8'))
    } catch {
      return false
    }
  })
}

/** The config the boot is called with, its keys in the order the contract declares them, so the same app gives the same bytes. */
function configOf (project: Project, layout: AppLayout, parts: AppParts, dev: boolean, shim: string, files: BootConfig['files'], plugins: BuiltPlugins): BootConfig {
  const electron = project.settings.electron
  const pagesDir = join(project.dir, layout.folder)
  return {
    schema: 1,
    runtime: parts.runtime,
    main: parts.main,
    preload: parts.preload,
    pages: layout.pages.map((page, index) => ({ path: page.path, hidden: index > 0, require: pageCallsRequire(pagesDir, page.path) })),
    processes: parts.processes,
    ...(parts.processRuntime === undefined ? {} : { processRuntime: parts.processRuntime }),
    ...(plugins.sources.length === 0 ? {} : { sources: plugins.sources }),
    ...(plugins.early === undefined || parts.programKernel === undefined ? {} : { early: earlyOf(parts.programKernel, plugins.early) }),
    dev,
    files,
    identity: identityOf(project, shim),
    appPath: APP_PATH,
    mainDirname: electron === undefined ? APP_PATH : mainPlaceOf(project, electron).mainDirname
  }
}

/** The program started early as the config holds it, its members in the order the contract declares them. */
function earlyOf (kernel: string, { command, argv0, args, env, cwd, pipes, sha256, files }: NonNullable<BuiltPlugins['early']>): NonNullable<BootConfig['early']> {
  return { kernel, command, argv0, args: [...args], env: { ...env }, cwd, pipes: [...pipes], sha256, files: files.map(({ path, url, sha256: hash }) => ({ path, url, sha256: hash })) }
}

/** Whether the file at `path` is free, holds `text` already, or holds anything else. */
function claim (path: string, text: string): 'free' | 'same' | 'taken' {
  try {
    return readFileSync(path).equals(Buffer.from(text, 'utf8')) ? 'same' : 'taken'
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'free' : 'taken'
  }
}

/**
 * The Electron app of `project` assembled in `rawDir`. Nothing of a page is written unless every part bundled and every page can
 * be held: a problem leaves the pages as they were. A second run over its own result writes the same bytes; one after an edit
 * points each page at the new boot script and removes the scripts of the run before. Does nothing for a project with no
 * `electron` block.
 */
export async function assemblePort (input: AssembleInput): Promise<Assembled> {
  const { project, rawDir } = input
  const electron = project.settings.electron
  if (electron === undefined) return { problems: [], inputs: [] }
  const shim = input.shim ?? shimRoot()
  const before = refused(project, layoutOf(electron), rawDir, shim)
  if (before.length > 0) return { problems: before, inputs: [] }
  return placeParts({ ...input, capabilities: input.capabilities ?? await composedFor(project) }, await bundleParts({ project, electron, outDir: rawDir, bundle: input.bundle, shim, early: input.plugins?.early !== undefined }))
}

/**
 * The second half of the stage, for a caller that bundled the parts itself (`bundleParts`) to learn whether they bundle before it
 * made the pages again: the boot script written with its config, each listed page held behind it, and the scripts of an earlier
 * run removed.
 */
export function placeParts (input: Omit<AssembleInput, 'bundle'>, made: PartsResult): Assembled {
  const { project, rawDir } = input
  const electron = project.settings.electron
  if (electron === undefined || made.parts === undefined) return { problems: made.findings, inputs: made.inputs }
  const { parts } = made
  const layout = layoutOf(electron)
  const findings = [...made.findings]
  // The files the app reads by path, packed beside the bundles: the config names their index.
  const packed = packFiles(project, rawDir, undefined, autoFiles(project, electron, input.capabilities))
  findings.push(...packed.findings)

  const { path: boot, text: bootText } = bootScript(input, layout, parts, packed.files)
  const writes = new Map<string, string>([[boot, bootText]])
  for (const page of layout.pages) {
    let bytes: Buffer
    try {
      bytes = readFileSync(join(rawDir, page.path))
    } catch {
      findings.push(problem(words.PROJECT_FILE, words.electronNoPage(page.source, electron.build)))
      continue
    }
    if (!isUtf8(bytes)) {
      findings.push(problem(page.path, words.electronPageNotText))
      continue
    }
    const text = bytes.toString('utf8')
    const shown = letSchemesLoad(text, page.path, () => appServesScheme(made.inputs))
    const open = letWorkerStart(shown.text, page.path, { program: input.plugins?.wasm === true, imports: parts.wasm !== undefined })
    const held = holdPage(open.text, page.path, boot, fetchLinksFor(parts.bootText))
    findings.push(...shown.findings, ...open.findings, ...held.findings)
    for (const file of held.files) {
      const claimed = writes.has(file.path) ? 'same' : claim(join(rawDir, file.path), file.text)
      if (claimed === 'free') writes.set(file.path, file.text)
      else if (claimed === 'taken') findings.push(problem(file.path, words.pageFileTaken))
    }
    if (held.text !== text) writes.set(page.path, held.text)
  }
  if (findings.some((finding) => finding.level === 'problem')) return { problems: findings, inputs: made.inputs }
  findings.push(...inflatePages({ project, folder: layout.folder, rawDir, inputs: made.inputs }))

  try {
    for (const [path, text] of writes) {
      if (claim(join(rawDir, path), text) === 'same') continue
      mkdirSync(dirname(join(rawDir, path)), { recursive: true })
      writeFileSync(join(rawDir, path), text)
    }
    const kept = new Set([boot, parts.runtime, parts.main.url, parts.preload?.url, parts.processRuntime, parts.programKernel, ...Object.values(parts.processes).map((process) => process.url), ...(parts.wasm ?? []), ...packed.written])
    for (const name of readdirSync(join(rawDir, ELECTRON_FOLDER))) {
      const script = name.replace(/\.map$/, '')
      if (BUILT_FILE.test(script) && !kept.has(`${ELECTRON_FOLDER}/${script}`)) rmSync(join(rawDir, ELECTRON_FOLDER, name), { force: true })
    }
  } catch (error) {
    return { problems: [...findings, problem(ELECTRON_FOLDER, words.cannotWrite(ELECTRON_FOLDER, (error as Error).message))], inputs: made.inputs }
  }
  return { problems: findings, inputs: made.inputs, boot, pages: layout.pages.length }
}

/**
 * The boot script of `parts` for the pages of `layout`: the shim's boot followed by the call that hands it the config, named by the
 * hash of its bytes, from the site's root. `files` names the index of the packed files, or is `null` for an app that is given none.
 * `requires` says for each page whether its scripts call `require`, where the caller read the pages itself (`start` reads them from
 * the app's own dev server); left out, each page is read where the app's own build writes it.
 */
export function bootScript (input: Omit<AssembleInput, 'bundle'>, layout: AppLayout, parts: AppParts, files: BootConfig['files'], requires?: readonly boolean[]): { path: string, text: string } {
  const config = configOf(input.project, layout, parts, input.dev === true, input.shim ?? shimRoot(), files, input.plugins ?? NOTHING_BUILT)
  const read = requires === undefined ? config : { ...config, pages: config.pages.map((page, index) => ({ ...page, require: requires[index] ?? page.require })) }
  const text = `${parts.bootText}${parts.bootText.endsWith('\n') ? '' : '\n'}__orivonElectronBoot(${JSON.stringify(read)})\n`
  return { path: hashed('boot', text), text }
}
