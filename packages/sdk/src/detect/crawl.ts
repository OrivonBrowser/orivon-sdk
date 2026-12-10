// The walk from a project's entries through what each file imports: every file is read once and scanned, its uses kept
// with their place and role, and each import it loads followed when it is the project's own code. A component of Vue or
// Svelte is read as its scripts in place, with its template's `<webview>` tags (`sfc.ts`). An import that leads
// into a package is handed to `intoPackage`, which answers the files of the package to read as well: none, until
// packages are read. A constant one module of the project imports from another is read from that module's exports.
import { readFileSync } from 'node:fs'
import { extname, relative, sep } from 'node:path'
import type { UseNotes } from './args.ts'
import type { Entry } from './entries.ts'
import type { Resolver } from './resolve.ts'
import { scanSource } from './scan.ts'
import type { FileScan } from './scan.ts'
import { componentCode, isComponent } from './sfc.ts'
import { exportedConstants } from './source.ts'
import type { Literal, Use } from './types.ts'

/** An import the crawl met that leads into a package. */
export interface PackageImport { name: string, file: string | null, from: Entry }

export interface CrawlOptions {
  /** The project folder: a use's file is written from it. */
  dir: string
  resolver: Resolver
  /** The packages the project depends on, which a bare name such as `buffer` then means. */
  packages: ReadonlySet<string>
  /** The files of a package that the crawl reads too. */
  intoPackage?: (found: PackageImport) => readonly Entry[]
}

export interface Crawled {
  /** Every use the files hold, by file, line and column. */
  uses: Use[]
  /** Every file read. */
  files: string[]
  /** What the scanner noted of the arguments of a use that do not fold, for the uses that have a note. */
  notes: ReadonlyMap<Use, UseNotes>
}

/** What a file must end with to be read as code. */
const CODE = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'])
const NODE_MODULES = /[\\/]node_modules[\\/]/

/** Every use the files reached from `entries` hold, by file, line and column, and every file read. */
export function crawl (entries: readonly Entry[], options: CrawlOptions): Crawled {
  const scanned = new Map<string, FileScan>()
  const exports = new Map<string, ReadonlyMap<string, Literal>>()
  const walked = new Set<string>()
  const uses: Use[] = []
  const notes = new Map<Use, UseNotes>()
  const queue = [...entries]

  /** The constant `name` that the module `specifier` exports, when it is a module of the project and reads as code. */
  const importedFrom = (from: string) => (specifier: string, name: string): Literal | undefined => {
    const resolved = options.resolver.resolve(specifier, from)
    if (resolved.kind !== 'own' || !CODE.has(extname(resolved.file).toLowerCase())) return undefined
    let constants = exports.get(resolved.file)
    if (constants === undefined) {
      constants = exportedConstants(readFileSync(resolved.file, 'utf8'), resolved.file)
      exports.set(resolved.file, constants)
    }
    return constants.get(name)
  }

  for (let at = 0; at < queue.length; at += 1) {
    const entry = queue[at] as Entry
    const key = `${entry.role}\0${entry.file}`
    if (walked.has(key)) continue
    walked.add(key)
    if (entry.text === undefined && ((!CODE.has(extname(entry.file).toLowerCase()) && !isComponent(entry.file)) || (entry.package === null && NODE_MODULES.test(entry.file)))) continue
    let scan = scanned.get(entry.file)
    if (scan === undefined) {
      const text = entry.text ?? readFileSync(entry.file, 'utf8')
      const code = entry.text === undefined && isComponent(entry.file) ? componentCode(text, entry.file) : { text, parseAs: entry.file, markup: entry.markup ?? [] }
      scan = scanSource(code.text, code.parseAs, { packages: options.packages, imported: importedFrom(entry.file) })
      scan = code.markup.length === 0 ? scan : { ...scan, uses: [...scan.uses, ...code.markup] }
      scanned.set(entry.file, scan)
    }
    const file = relative(options.dir, entry.file).split(sep).join('/')
    for (const { notes: noted, ...scannedUse } of scan.uses) {
      const use: Use = { ...scannedUse, file, own: entry.package === null, package: entry.package, role: entry.role }
      uses.push(use)
      if (noted !== undefined) notes.set(use, noted)
    }
    for (const found of scan.imports) {
      const resolved = options.resolver.resolve(found.specifier, entry.file)
      if (resolved.kind === 'own') queue.push({ file: resolved.file, role: entry.role, package: entry.package })
      else if (resolved.kind === 'package') queue.push(...(options.intoPackage?.({ name: resolved.name, file: resolved.file, from: entry }) ?? []))
    }
  }
  const order = (a: Use, b: Use): number => (a.file === b.file ? a.line - b.line || a.column - b.column : a.file < b.file ? -1 : 1)
  return { uses: uses.sort(order), files: [...scanned.keys()].sort(), notes }
}
