// A folder of pages made ready to serve or to pack: each file copied as it is, and each script of a page that loads a Node
// module, `electron` or calls `require()` bundled by the SDK's own bundler into a file beside it, with the page's tag pointed
// at that file. The script files a bundle replaced are not copied where no page names them, and in an Electron app neither are
// the files of its desktop side (`static-few.ts`). One pass brings the output folder to what the pages folder holds now and
// writes only what changed, so `start` runs it again after every edit.
import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { baseFolder, folderOf } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import type { PageElement } from '../bundle/page-read.ts'
import { repeatedOnScript, scriptKind, takenOffScript } from '../bundle/page-script.ts'
import { applySplices } from '../bundle/page-splice.ts'
import type { Splice } from '../bundle/page-splice.ts'
import { withLinuxPage } from '../linux/page-bundle.ts'
import { linuxPages } from '../linux/pages.ts'
import { ownBundler, releaseOf } from '../bundle/own-bundler.ts'
import type { BundleExtras, OwnBundleInput, OwnBundleResult, WritingBundler } from '../bundle/own-bundler.ts'
import { blankedOutside } from '../detect/entries.ts'
import { isFields, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { bundleExtras } from '../plugins/find.ts'
import { FRAMEWORKS } from '../frameworks.ts'
import type { Project } from '../project.ts'
import { DEFAULTS, RELEASE_FOLDER, STATE_FOLDER } from '../project-settings.ts'
import * as words from '../words.ts'
import { bundledSources, isBundledSource, unnamedFiles } from './static-few.ts'
import { scriptScan, stampOf } from './static-scan.ts'
import type { AdapterContext } from './types.ts'

const PAGE = /\.html?$/i
const WELL_KNOWN = '.well-known'
const DEPENDENCY_LISTS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
/** A made-up address for the site, so the URL parser does the resolving. */
const SITE = 'http://site.invalid'
/** What a pages folder that is the project's own folder holds that is the project's and no page's. */
const PROJECT_FILES = ['orivon.json', 'package.json', 'package-lock.json']

const posix = (path: string): string => path.split(sep).join('/')
const withoutExtension = (path: string): string => path.replace(/\.[^./]*$/, '')
const attribute = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

/**
 * The folder that holds the pages: `site` of `orivon.json`, else the ones a plugin brings, else the first of the project folder and the folders a site of plain
 * pages is kept in that has an index page; else the folders that were tried, as the project names them.
 */
export function pagesFolder (project: Project): { dir: string } | { tried: string[] } {
  if (project.settings.site !== undefined) return { dir: join(project.dir, project.settings.site) }
  if (project.pluginPages !== undefined) return { dir: project.pluginPages }
  // A Linux program's folders of documents are no site.
  const folders = ['', ...(project.settings.linux === undefined ? FRAMEWORKS.find((row) => row.id === 'plain')?.site ?? [] : [])]
  const found = folders.find((folder) => existsSync(join(project.dir, folder, 'index.html')))
  if (found === undefined && project.settings.linux !== undefined) return { dir: linuxPages(project) }
  return found === undefined ? { tried: folders.map((folder) => (folder === '' ? '.' : folder)) } : { dir: join(project.dir, found) }
}

/** The file of the site an address written in a page leads to, from the site's root, for a page whose relative addresses resolve against `folder`; undefined for an address that leads anywhere else. */
function fileIn (address: string, folder: string): string | undefined {
  try {
    const url = new URL(address, `${SITE}/${folder.split('/').map(encodeURIComponent).join('/')}page`)
    if (url.origin !== SITE) return undefined
    const path = decodeURIComponent(url.pathname.slice(1))
    return path.split('/').some((part) => part === '' || part === '.' || part === '..' || part.includes('\\')) ? undefined : path
  } catch {
    return undefined
  }
}

/** `address` with the file it names replaced by `name`, a file of the same folder: the folders, the query and the fragment stay as the page wrote them. */
function renamed (address: string, name: string): string {
  const cut = address.search(/[?#]/)
  const path = cut === -1 ? address : address.slice(0, cut)
  return `${path.slice(0, path.lastIndexOf('/') + 1)}${encodeURIComponent(name)}${cut === -1 ? '' : address.slice(cut)}`
}

interface Listed { relative: string, absolute: string, stamp: string }

/** One script to bundle: `name` is where its bundle goes, from the site's root and without extension; `written` its text when it is written in a page. */
interface Job { name: string, source: string, format: 'iife' | 'esm', shimModules: OwnBundleInput['shimModules'], written?: string }

/** What tells two jobs apart: one script is bundled once for each way its pages ask for it. */
const keyOf = (job: Job): string => `${job.format}\n${job.shimModules}\n${job.name}`

export interface PagesPass {
  findings: Finding[]
  /** The files of the output folder this pass wrote or removed, from its root. */
  changed: string[]
}

export interface Pages {
  /** The folder of pages, and the folder they are made ready in. */
  dir: string
  out: string
  /** Whether the file at `path`, from the pages folder, is part of the site: an edit of any other changes nothing. */
  holds (path: string): boolean
  pass (): Promise<PagesPass>
  close (): Promise<void>
}

/**
 * How the scripts of the pages are bundled where it is not as a page of its own is: the pages of an Electron app share the app's one
 * runtime. `pages` (from the folder's root) names the pages that do; a page it leaves out has its modules bundled in (`bundled`), as a
 * page of a plain site has, since no boot loads the runtime before it. Every page does when it is left out.
 */
export type PageBundles = Partial<Pick<OwnBundleInput, 'shimModules' | 'dirname' | 'define'> & { pages: readonly string[], extras: () => BundleExtras }>

/**
 * The pages of `dir`, made ready in `out`, which is emptied by the first pass. `desktop`, for the pages of an Electron app, answers
 * at each pass which files of the folder are its desktop side (by absolute path): each is left out where no page names, imports or
 * writes it.
 */
export function pagesOf (ctx: AdapterContext, dir: string, out: string, bundles: PageBundles = {}, desktop?: () => (file: string) => boolean): Pages {
  const { project } = ctx
  const own = new Set(relative(project.dir, dir) === '' ? [...PROJECT_FILES, project.settings.out, DEFAULTS.electronOut, STATE_FOLDER, RELEASE_FOLDER] : [])
  const scan = scriptScan(new Set(DEPENDENCY_LISTS.flatMap((name) => {
    const listed = project.packageJson?.[name]
    return isFields(listed) ? Object.keys(listed) : []
  })))
  const shownOf = (file: string): string => posix(relative(project.dir, file))
  /** What this session wrote into `out`, each with what tells whether it has to be written again. */
  const wrote = new Map<string, string>()
  /** The bundles made, by job, each with the state of the files it was made from. */
  const kept = new Map<string, { stamps: string, written: string | undefined, result: OwnBundleResult }>()
  let bundler: Promise<WritingBundler> | undefined
  let emptied = false
  /** What the plugins asked of the last pass's bundles: another asking makes a new bundler and every bundle again. */
  let extras: BundleExtras = {}
  let asked = JSON.stringify(extras)

  /** The packages a plugin replaces, which only a bundle answers. */
  const replacedNames = (): ReadonlySet<string> => new Set(Object.keys(extras.replace ?? {}))

  async function follow (): Promise<void> {
    extras = withLinuxPage(ctx.project, bundles.extras?.() ?? (ctx.plugins === undefined ? {} : bundleExtras(ctx.project, ctx.plugins)))
    const now = JSON.stringify(extras)
    if (now === asked) return
    asked = now
    kept.clear()
    const made = bundler
    bundler = undefined
    if (made !== undefined) await made.then((one) => one.close(), () => undefined)
  }

  /** A name left out of the site: a hidden one (but the `.well-known` folder at the top), `node_modules` anywhere, and the project's own files at the top. */
  const leftOut = (parent: string, name: string, isFolder: boolean): boolean =>
    (name.startsWith('.') && !(isFolder && parent === '' && name === WELL_KNOWN)) || name === 'node_modules' || (parent === '' && own.has(name))

  function holds (path: string): boolean {
    const parts = path.split('/')
    return parts.every((part, index) => !leftOut(parts.slice(0, index).join('/'), part, index < parts.length - 1 || part === WELL_KNOWN))
  }

  function list (parent: string, found: Listed[], findings: Finding[]): void {
    let names: string[]
    try {
      names = readdirSync(join(dir, parent)).sort()
    } catch (error) {
      findings.push(problem(shownOf(join(dir, parent)) || '.', words.walkUnreadable((error as Error).message)))
      return
    }
    for (const name of names) {
      const path = parent === '' ? name : `${parent}/${name}`
      let stat: Stats
      try {
        stat = lstatSync(join(dir, path))
      } catch {
        continue
      }
      if (leftOut(parent, name, stat.isDirectory())) continue
      if (stat.isSymbolicLink()) findings.push(problem(shownOf(join(dir, path)), words.walkSymlink))
      else if (stat.isDirectory()) list(path, found, findings)
      else if (stat.isFile()) found.push({ relative: path, absolute: join(dir, path), stamp: `${String(stat.size)}:${String(stat.mtimeMs)}` })
      else findings.push(problem(shownOf(join(dir, path)), words.walkSpecial))
    }
  }

  const stampsOf = (files: readonly string[]): string => files.map((file) => `${file}:${stampOf(file) ?? ''}`).join('\n')

  /** The bundle of `job`: the one kept while every file it was made from is as it was, else made now. */
  async function bundled (job: Job, findings: Finding[]): Promise<OwnBundleResult | undefined> {
    const key = keyOf(job)
    const had = kept.get(key)
    if (had !== undefined && had.written === job.written && had.stamps === stampsOf(had.result.inputs)) {
      findings.push(...had.result.problems)
      return had.result
    }
    let result: OwnBundleResult
    try {
      bundler ??= ownBundler(project, ctx.shim, extras)
      const made = await bundler.catch((error: unknown) => {
        bundler = undefined
        throw error
      })
      result = await made.bundle({
        entries: { [job.name]: job.source },
        outDir: out,
        role: 'page',
        format: job.format,
        shimModules: job.shimModules,
        define: bundles.define ?? { 'process.env.NODE_ENV': JSON.stringify(ctx.mode === 'build' ? 'production' : 'development') },
        alias: {},
        // A script with its own modules is one no boot holds, and `dirname` is read from the boot's config.
        dirname: job.shimModules === 'shared' ? bundles.dirname ?? null : null,
        ...releaseOf(project, ctx.mode)
      }, job.written === undefined ? {} : { [job.name]: job.written })
    } catch (error) {
      findings.push(problem(shownOf(job.source), (error as Error).message))
      return undefined
    }
    kept.set(key, { stamps: stampsOf(result.inputs), written: job.written, result })
    findings.push(...result.problems)
    return result
  }

  /** The splices that point the tag of `element` at `address`, the bundle of its script: a script written in the page loses its text and what a moved script's tag does not carry, one of a file its `integrity`. */
  function repointed (source: string, element: PageElement, kind: 'classic' | 'module', address: string): Splice[] {
    const open = element.open as { start: number, end: number }
    const written = element.spans.get('src')
    const gone = written === undefined ? takenOffScript(kind) : ['integrity']
    const splices: Splice[] = gone.flatMap((name) => {
      const span = element.spans.get(name)
      return span === undefined ? [] : [{ from: /\s/.test(source[span.start - 1] ?? '') ? span.start - 1 : span.start, to: span.end, text: '', rank: 0 }]
    })
    if (written !== undefined) return [...splices, { from: written.start, to: written.end, text: `src="${attribute(address)}"`, rank: 0 }]
    const at = open.start + '<script'.length
    return [...splices, { from: at, to: at, text: ` src="${attribute(address)}"`, rank: 0 }, { from: open.end, to: element.close?.start ?? source.length, text: '', rank: 0 }]
  }

  /** The text of the page at `file` with each script the SDK bundles pointed at its bundle, or undefined when the page is copied as it is. `run` bundles a job once a pass; `outputs` takes each bundle the page loads. */
  async function pageText (file: Listed, run: (job: Job) => Promise<OwnBundleResult | undefined>, outputs: Set<string>, findings: Finding[]): Promise<string | undefined> {
    const bytes = readFileSync(file.absolute)
    if (!isUtf8(bytes)) return undefined
    const whole = bytes.toString('utf8')
    const bom = whole.startsWith('\uFEFF') ? '\uFEFF' : ''
    const source = whole.slice(bom.length)
    const page = readPage(source)
    const folder = folderOf(file.relative)
    const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
    const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
    const shimModules = bundles.pages === undefined || bundles.pages.includes(file.relative) ? bundles.shimModules ?? 'bundled' : 'bundled'
    const splices: Splice[] = []
    let inline = 0
    for (const element of page.elements) {
      const kind = scriptKind(element.attrs)
      if (!element.html || element.name !== 'script' || element.open === undefined || (kind !== 'classic' && kind !== 'module')) continue
      const line = page.lineAt(element.open.start)
      const format = kind === 'module' ? 'esm' : 'iife'
      const address = element.attrs.get('src')
      let job: Job
      if (address === undefined) {
        if ((element.text ?? '').trim() === '') continue
        const written = blankedOutside(source, [{ start: element.open.end, end: element.close?.start ?? source.length }])
        if (!scan.needs(written, file.absolute, kind, replacedNames())) continue
        if (baseDir !== folder) {
          findings.push(warning(shownOf(file.absolute), words.staticInlineUnderBase(line)))
          continue
        }
        inline += 1
        job = { name: `${withoutExtension(file.relative)}.script${String(inline)}`, source: file.absolute, format, shimModules, written }
      } else {
        const target = baseDir === undefined ? undefined : fileIn(address, baseDir)
        if (target === undefined || !holds(target) || stampOf(join(dir, target)) === undefined) continue
        const code = readFileSync(join(dir, target), 'utf8')
        if (!scan.needs(code, join(dir, target), kind, replacedNames())) continue
        job = { name: withoutExtension(target), source: join(dir, target), format, shimModules }
      }
      const repeated = repeatedOnScript(element, kind)
      if (repeated.length > 0) {
        findings.push(warning(shownOf(file.absolute), words.staticScriptRepeats(line, repeated)))
        continue
      }
      const output = (await run(job))?.files[job.name]
      if (output === undefined) continue
      outputs.add(output)
      const name = output.slice(output.lastIndexOf('/') + 1)
      splices.push(...repointed(source, element, kind, address === undefined ? encodeURIComponent(name) : renamed(address, name)))
    }
    return splices.length === 0 ? undefined : bom + applySplices(source, splices)
  }

  async function pass (): Promise<PagesPass> {
    const findings: Finding[] = []
    const changed: string[] = []
    if (!emptied) rmSync(out, { recursive: true, force: true })
    emptied = true
    await follow()
    const listed: Listed[] = []
    list('', listed, findings)
    const jobs = new Map<string, Promise<OwnBundleResult | undefined>>()
    const run = (job: Job): Promise<OwnBundleResult | undefined> => {
      const key = keyOf(job)
      const running = jobs.get(key) ?? bundled(job, findings)
      jobs.set(key, running)
      return running
    }
    const outputs = new Set<string>()
    const texts = new Map<string, string>()
    for (const file of listed) {
      if (!PAGE.test(file.relative)) continue
      const text = await pageText(file, run, outputs, findings)
      if (text !== undefined) texts.set(file.relative, text)
    }
    for (const key of [...kept.keys()]) if (!jobs.has(key)) kept.delete(key)
    // An Electron app's pages leave out its desktop side as well, and keep a file whose path a shipped text writes: the app may
    // read one by its path as it runs.
    const results = await Promise.all(jobs.values())
    const inputs = new Set(results.flatMap((result) => result?.inputs ?? []))
    const ofDesktop = desktop?.()
    const left = project.settings.electron === undefined
      ? bundledSources(listed, texts, inputs, fileIn)
      : unnamedFiles(listed, texts, (file) => isBundledSource(file, inputs) || ofDesktop?.(file.absolute) === true, fileIn, { written: true })
    // What a program the page starts may ask the site for, unless the folder of pages has a file of its own there.
    const holdsFile = new Set(listed.map((file) => file.relative))
    for (const { name, path } of results.flatMap((result) => result?.programs ?? [])) {
      if (!holdsFile.has(name)) listed.push({ relative: name, absolute: path, stamp: stampOf(path) ?? '' })
      holdsFile.add(name)
    }
    for (const output of outputs) {
      if (wrote.get(output) !== 'bundle') changed.push(output)
      wrote.set(output, 'bundle')
    }
    const wanted = new Set(outputs)
    for (const file of listed) {
      if (outputs.has(file.relative)) {
        findings.push(problem(shownOf(file.absolute), words.pageFileTaken))
        continue
      }
      if (left.has(file.relative)) continue
      wanted.add(file.relative)
      const text = texts.get(file.relative)
      const stamp = text === undefined ? file.stamp : createHash('sha256').update(text).digest('hex')
      if (wrote.get(file.relative) === stamp) continue
      try {
        mkdirSync(dirname(join(out, file.relative)), { recursive: true })
        if (text === undefined) copyFileSync(file.absolute, join(out, file.relative))
        else writeFileSync(join(out, file.relative), text)
        wrote.set(file.relative, stamp)
        changed.push(file.relative)
      } catch (error) {
        findings.push(problem(shownOf(join(out, file.relative)), words.cannotWrite(shownOf(join(out, file.relative)), (error as Error).message)))
      }
    }
    for (const path of [...wrote.keys()]) {
      if (wanted.has(path)) continue
      rmSync(join(out, path), { force: true })
      wrote.delete(path)
      changed.push(path)
    }
    return { findings, changed }
  }

  return {
    dir,
    out,
    holds,
    pass,
    async close () {
      const made = bundler
      bundler = undefined
      if (made !== undefined) await made.then((one) => one.close(), () => undefined)
    }
  }
}
