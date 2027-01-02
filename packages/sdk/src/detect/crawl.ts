// The walk from a project's entries through every module each file loads by a written name: the project's own files, and
// from them the files of the packages they import, each on the side its code is bundled for (a site's page's as a browser
// build takes them; the main process's, the preload's and an Electron app's pages' as Node does, as the SDK bundles them),
// which the files an entry loads keep. Each file is read once and its uses kept with their place and
// role; a use in a package is not the project's own and names the package. A package's file is first read for what it
// loads: one that loads no built-in and names none of the page's functions the rules read is not parsed, though what it
// loads is followed. A component of Vue or Svelte is read as its scripts and its template's code in place, with its
// template's `<webview>` tags (`sfc.ts`), an Astro file as its scripts and the components it hydrates (`astro.ts`). The cache (`cache.ts`) answers for a file that has not changed. A constant one
// module of the project imports from another is read from that module's exports.
import { realpathSync } from 'node:fs'
import { extname, relative, sep } from 'node:path'
import type ts from 'typescript'
import type { UseNotes } from './args.ts'
import { fromKey, openCache } from './cache.ts'
import type { DetectionCache, Kept } from './cache.ts'
import { astroCode, isAstro } from './astro.ts'
import type { Entry } from './entries.ts'
import { locate } from './fork-file.ts'
import { loadsIn } from './loads.ts'
import type { Resolver, Side } from './resolve.ts'
import { moduleOf, scanSource } from './scan.ts'
import type { FileScan, ScannedUse, TemplateNames } from './scan.ts'
import { componentCode, isComponent } from './sfc.ts'
import { exportedConstants } from './source.ts'
import { TooDeep } from './parse-file.ts'
import type { ForkedScript, Literal, Use } from './types.ts'

export interface CrawlOptions {
  /** The project folder: a use's file is written from it. */
  dir: string
  resolver: Resolver
  /** Whether a bare name of a built-in means a package where `importer` stands (`builtins.ts`); never, without one. */
  builtins?: (specifier: string, importer: string, side: Side) => boolean
  /**
   * Whether a plugin's module takes the place of `specifier` where `importer` loads it (`adapters/replaced.ts`): that import is
   * not followed. It is asked of the loads a file's reading gives, never of the reading, so the cache holds nothing of it.
   */
  replaced?: (specifier: string, importer: string, role: Use['role']) => boolean
  /** The folder the cache is kept in; with none, nothing is kept. */
  cache?: string
  /** `false`: the walk keeps to the project's own files, and neither resolves nor reads a package they import. */
  packages?: boolean
  /** Filled with the tree of each file of the project's own the walk parses, by its absolute path, for a caller that reads the code further. */
  trees?: Map<string, ts.SourceFile>
  /**
   * The folder of an Electron app's pages, absolute: the SDK bundles a script of a page there for Node over the app's one runtime,
   * so a page entry inside it is read on Node's side. Left out, every page is read as a browser build takes it.
   */
  nodePages?: string
  /**
   * The folders a path that starts with `/` leads into on the site, absolute (`fork-file.ts`). With them, the crawl follows a script
   * the page's own code starts with `child_process.fork` as it follows an import, and says the ones it cannot read; left out, it
   * follows none.
   */
  siteRoots?: readonly string[]
}

/** A `fork` in the project's own code, from the project's folder. */
export interface ForkPlace { file: string, line: number }

export interface Crawled {
  /** Every use the files hold, by file, line and column. */
  uses: Use[]
  /** Every file the uses were taken from, from the project folder. */
  files: string[]
  /** The files this run read, from the project folder: the ones the cache could not answer for. */
  read: string[]
  /** Each parse this run made, by its file from the project folder: a file parsed twice is named twice. */
  parsed: string[]
  /** What the scanner noted of the arguments of a use that do not fold, for the uses that have a note. */
  notes: ReadonlyMap<Use, UseNotes>
  /** Where the project's own code of main, the preload or a process loads a module by a name it computes as it runs. */
  computed: { file: string, line: number }[]
  /** Each file only a forked script reaches, from the project folder, with the fork that starts the script (the one that starts the script it imports, for a file it imports). */
  forks: ReadonlyMap<string, ForkPlace>
  /** Each `fork` of the page's own code whose script cannot be read: its place, and the path from the project folder where there is one the code writes. */
  unreadForks: (ForkPlace & { path: string | null })[]
  /** Each script a `fork` of the page's own code starts that was read, once, in the order the walk found it. */
  forkScripts: ForkedScript[]
  /** Where the code of the page, a package's among it, first loads a module into a worklet, when some of that code makes an address of a `Blob` too: the worklet may be made from text. The project's own file, where one does. */
  worklet?: { file: string, line: number }
}

/** What a file must end with to be read as code. */
const CODE = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'])
const NODE_MODULES = /[\\/]node_modules[\\/]/
/** What makes a package's file worth a parse beyond what it loads: a call of `fetch`, a `<webview>` tag, or a name of the page's other functions that a rule reads. */
const PAGE_WORDS = /\bfetch\s*\(|<webview|UserMedia|DisplayMedia|orivon|Orivon/

/** The side the code of `role` runs on where nothing else says: a page's is a browser build's. */
export const sideOf = (role: Use['role']): Side => (role === 'page' ? 'browser' : 'node')
const otherSide = (side: Side): Side => (side === 'browser' ? 'node' : 'browser')

/** An entry with the side it is read on, which every file it loads is read on too, and the fork that started the script it is or is loaded by. */
type Walk = Entry & { side: Side, fork?: ForkPlace }

/** What the scanner reads of a file: its text, the name it is parsed under (whose extension says how), the uses its markup holds, and how its template reads a name. */
interface Source { text: string, parseAs: string, markup: ScannedUse[], template?: TemplateNames }

/** Whether `entry` is read as code: a text it carries, or a file whose extension is code's or a component's that is not a file of the project's own in node_modules. */
const isCode = (entry: Entry): boolean =>
  entry.text !== undefined || ((CODE.has(extname(entry.file).toLowerCase()) || isComponent(entry.file) || isAstro(entry.file)) && !(entry.package === null && NODE_MODULES.test(entry.file)))

/** What a file's text says of worklets, by the names of the two functions alone: a bundler keeps both, whatever else it shortens. */
function workletWords (text: string): Pick<FileScan, 'worklet' | 'blobAddress'> {
  const at = text.search(/\baddModule\b/)
  return { ...(at === -1 ? {} : { worklet: text.slice(0, at).split('\n').length }), ...(/\bcreateObjectURL\b/.test(text) ? { blobAddress: true as const } : {}) }
}

function realOf (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** A package's file read for what it loads first, and parsed only when it loads a built-in or names one of the page's functions. */
function packageScan (source: Source, packages: { has: (specifier: string) => boolean }): { scan: FileScan, parsed: boolean } {
  const loads = loadsIn(source.text)
  if (loads.some((load) => moduleOf(load.specifier, packages) !== undefined) || PAGE_WORDS.test(source.text)) return { scan: scanSource(source.text, source.parseAs, { packages, template: source.template }), parsed: true }
  return { scan: { uses: [], imports: loads }, parsed: false }
}

/**
 * Every use the files reached from `entries` hold, by file, line and column, and the files they were taken from. A file two
 * roles reach is walked for each, since what it imports may lead elsewhere on each side; it is read once, and its uses are
 * given once, unless what its code asked (a built-in's name that means a package on one side only) reads otherwise there.
 */
export function crawl (entries: readonly Entry[], options: CrawlOptions): Crawled {
  const { dir, resolver } = options
  const cache: DetectionCache = openCache(options.cache, dir)
  const builtins = options.builtins ?? (() => false)
  const withPackages = options.packages !== false
  const realDir = realOf(dir)
  const scans = new Map<string, Kept>()
  const walked = new Set<string>()
  const files = new Set<string>()
  const parsed: string[] = []
  const uses: Use[] = []
  const notes = new Map<Use, UseNotes>()
  /** The readings whose uses are given, by file. */
  const given = new Map<string, Set<FileScan>>()
  const computed = new Map<string, { file: string, line: number }>()
  /** The scripts a fork starts, walked after every file the page reaches without one; the first walk of a file by a fork names it, a walk without one frees it. */
  const forkQueue: Walk[] = []
  const forkedFiles = new Map<string, ForkPlace>()
  const reachedWithout = new Set<string>()
  const unreadForks = new Map<string, ForkPlace & { path: string | null }>()
  const forkScripts = new Map<string, ForkedScript>()
  /** The files that load a module into a worklet, and whether any file makes an address of a `Blob`. Main and the preload run in the page; a process does not. */
  const worklets: { file: string, line: number, own: boolean }[] = []
  let blobAddress = false
  const { nodePages } = options
  const bundledForNode = (file: string): boolean => nodePages !== undefined && (file === nodePages || file.startsWith(nodePages.endsWith(sep) ? nodePages : `${nodePages}${sep}`))
  const queue: Walk[] = entries.map((entry) => ({ ...entry, side: entry.role === 'page' && bundledForNode(entry.file) ? 'node' : sideOf(entry.role) }))

  /** `file` from the project folder, posix; a package's file is named by its real path, so it is written from the folder's. */
  const shown = (file: string): string => relative(file.startsWith(`${realDir}${sep}`) && !file.startsWith(`${dir}${sep}`) ? realDir : dir, file).split(sep).join('/')

  /** The constant `name` that the module `specifier` exports, when it is a module of the project and reads as code; `deps` keeps the file it was read from. */
  const importedFrom = (from: string, deps: Map<string, string>) => (specifier: string, name: string): Literal | undefined => {
    const resolved = resolver.resolve(specifier, from)
    if (resolved.kind !== 'own' || !CODE.has(extname(resolved.file).toLowerCase())) return undefined
    const { exports, hash } = cache.exportsOf(resolved.file, (text) => exportedConstants(text, resolved.file))
    deps.set(shown(resolved.file), hash)
    return exports.get(name)
  }

  /** The one place a file's text is read and given to the scanner: an entry's own text, else the file's, a component's as its code in place with its template's tags. */
  const sourceOf = (entry: Entry): Source => {
    const text = cache.textOf(entry.file, entry.text)
    if (entry.text !== undefined) return { text, parseAs: entry.file, markup: [] }
    if (isAstro(entry.file)) return astroCode(text, entry.file)
    return isComponent(entry.file) ? componentCode(text, entry.file) : { text, parseAs: entry.file, markup: [] }
  }

  /** Where the tree of `entry`, a file of the project's own, goes when the caller asks for trees. */
  const treeOf = (entry: Entry): ((tree: ts.SourceFile) => void) | undefined => {
    const trees = options.trees
    return trees === undefined || entry.text !== undefined ? undefined : (tree) => { trees.set(entry.file, tree) }
  }

  /** What `entry` uses and loads on `side`: from this run (the other side's reading where nothing it asked reads otherwise here), from the cache, or read now. */
  const scanOf = (entry: Entry, side: Side): FileScan => {
    const inPackage = entry.package !== null
    const readingOf = (on: Side): string => (inPackage ? `${on} package` : on)
    const reading = readingOf(side)
    const key = `${reading}\0${entry.file}`
    const done = scans.get(key)
    if (done !== undefined) return done.scan
    const packages = { has: (specifier: string): boolean => (inPackage && side === 'browser' && resolver.swapsName(specifier, entry.file)) || builtins(specifier, entry.file, side) }
    const valid = (kept: Kept): boolean => kept.asked.every(([specifier, answer]) => packages.has(specifier) === answer) &&
      kept.deps.every(([file, hash]) => cache.hashOf(fromKey(dir, file)) === hash)
    const other = scans.get(`${readingOf(otherSide(side))}\0${entry.file}`)
    const shared = other !== undefined && valid(other) ? other : undefined
    const fromCache = shared === undefined ? cache.kept(entry.file, reading, entry.text, valid) : undefined
    let kept = shared ?? fromCache
    if (kept === undefined) {
      const asked = new Map<string, boolean>()
      const deps = new Map<string, string>()
      const asking = { has: (specifier: string): boolean => { const answer = packages.has(specifier); asked.set(specifier, answer); return answer } }
      const source = sourceOf(entry)
      const read = inPackage ? packageScan(source, asking) : { scan: scanSource(source.text, source.parseAs, { packages: asking, imported: importedFrom(entry.file, deps), template: source.template, tree: treeOf(entry) }), parsed: true }
      if (read.parsed) parsed.push(entry.file)
      const scan = { ...read.scan, ...(source.markup.length === 0 ? {} : { uses: [...read.scan.uses, ...source.markup] }), ...workletWords(source.text) }
      kept = { scan, asked: [...asked], deps: [...deps] }
    }
    if (kept !== fromCache) cache.keep(entry.file, reading, entry.text, kept)
    scans.set(key, kept)
    return kept.scan
  }

  /** `scanOf`, with a file too deep to read named from the project folder. */
  const readOf = (entry: Entry, side: Side): FileScan => {
    try {
      return scanOf(entry, side)
    } catch (error) {
      throw error instanceof TooDeep ? new TooDeep(shown(error.file)) : error
    }
  }

  for (let at = 0; at < queue.length || forkQueue.length > 0; at += 1) {
    if (at === queue.length) queue.push(...forkQueue.splice(0))
    const entry = queue[at] as Walk
    const { side } = entry
    const key = `${entry.role}\0${side}\0${entry.file}`
    if (walked.has(key)) continue
    walked.add(key)
    if (!isCode(entry)) continue
    const scan = readOf(entry, side)
    const file = shown(entry.file)
    files.add(file)
    if (entry.fork === undefined) reachedWithout.add(file)
    else if (!forkedFiles.has(file)) forkedFiles.set(file, entry.fork)
    if (entry.role !== 'process' && entry.fork === undefined) {
      if (scan.worklet !== undefined) worklets.push({ file, line: scan.worklet, own: entry.package === null })
      blobAddress ||= scan.blobAddress === true
    }
    const done = given.get(entry.file) ?? new Set<FileScan>()
    given.set(entry.file, done)
    if (!done.has(scan)) {
      done.add(scan)
      for (const { notes: noted, ...scannedUse } of entry.markup === undefined ? scan.uses : [...scan.uses, ...entry.markup]) {
        const use: Use = { ...scannedUse, file, own: entry.package === null, package: entry.package, role: entry.role }
        uses.push(use)
        if (noted !== undefined) notes.set(use, noted)
      }
    }
    // A page loads its own parts by names it computes; main, the preload and a process load a module so.
    if (entry.package === null && entry.role !== 'page') for (const { line } of scan.computed ?? []) computed.set(`${file}:${String(line)}`, { file, line })
    for (const found of scan.imports) {
      if (options.replaced?.(found.specifier, entry.file, entry.role) === true) continue
      const resolved = resolver.resolve(found.specifier, entry.file, { side, inPackage: entry.package !== null, packages: withPackages })
      const from = entry.fork === undefined ? {} : { fork: entry.fork }
      if (resolved.kind === 'own') queue.push({ file: resolved.file, role: entry.role, package: null, side, ...from })
      else if (resolved.kind === 'package' && resolved.file !== null && withPackages) queue.push({ file: resolved.file, role: entry.role, package: resolved.name, side, ...from })
    }
    if (options.siteRoots !== undefined && entry.package === null && entry.role === 'page') {
      for (const fork of scan.forks ?? []) {
        const place = { file, line: fork.line }
        const found = locate(fork, entry.file, options.siteRoots, dir)
        if ('file' in found) {
          forkQueue.push({ file: found.file, role: entry.role, package: null, side, fork: place })
          const script = shown(found.file)
          const key = `${script}\0${found.address ?? ''}`
          if (!forkScripts.has(key)) forkScripts.set(key, { file: script, address: found.address, fork: place })
        } else unreadForks.set(`${file}:${String(fork.line)}`, { ...place, path: found.unread })
      }
    }
  }
  cache.save()
  const order = (a: Use, b: Use): number => (a.file === b.file ? a.line - b.line || a.column - b.column : a.file < b.file ? -1 : 1)
  const named = (list: readonly string[]): string[] => [...new Set(list.map(shown))].sort()
  const places = [...computed.values()].sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1))
  const firstWorklet = worklets.find((one) => one.own) ?? worklets[0]
  const forks = new Map([...forkedFiles].filter(([file]) => !reachedWithout.has(file)))
  return { uses: uses.sort(order), files: [...files].sort(), read: named(cache.read), parsed: parsed.map(shown).sort(), notes, computed: places, forks, unreadForks: [...unreadForks.values()], forkScripts: [...forkScripts.values()], ...(firstWorklet === undefined || !blobAddress ? {} : { worklet: { file: firstWorklet.file, line: firstWorklet.line } }) }
}
