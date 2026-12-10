// The walk from a project's entries through what each file imports: every file is read once and scanned, its uses kept
// with their place and role, and each import it loads followed when it is the project's own code. An import that leads
// into a package is handed to `intoPackage`, which answers the files of the package to read as well: none, until
// packages are read.
import { readFileSync } from 'node:fs'
import { extname, relative, sep } from 'node:path'
import type { Entry } from './entries.ts'
import type { Resolver } from './resolve.ts'
import { scanSource } from './scan.ts'
import type { FileScan } from './scan.ts'
import type { Use } from './types.ts'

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

/** What a file must end with to be read as code. */
const CODE = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'])
const NODE_MODULES = /[\\/]node_modules[\\/]/

/** Every use the files reached from `entries` hold, by file, line and column, and every file read. */
export function crawl (entries: readonly Entry[], options: CrawlOptions): { uses: Use[], files: string[] } {
  const scanned = new Map<string, FileScan>()
  const walked = new Set<string>()
  const uses: Use[] = []
  const queue = [...entries]
  for (let at = 0; at < queue.length; at += 1) {
    const entry = queue[at] as Entry
    const key = `${entry.role}\0${entry.file}`
    if (walked.has(key)) continue
    walked.add(key)
    if (entry.text === undefined && (!CODE.has(extname(entry.file).toLowerCase()) || (entry.package === null && NODE_MODULES.test(entry.file)))) continue
    let scan = scanned.get(entry.file)
    if (scan === undefined) {
      scan = scanSource(entry.text ?? readFileSync(entry.file, 'utf8'), entry.file, { packages: options.packages })
      scanned.set(entry.file, scan)
    }
    const file = relative(options.dir, entry.file).split(sep).join('/')
    for (const use of scan.uses) uses.push({ ...use, file, own: entry.package === null, package: entry.package, role: entry.role })
    for (const found of scan.imports) {
      const resolved = options.resolver.resolve(found.specifier, entry.file)
      if (resolved.kind === 'own') queue.push({ file: resolved.file, role: entry.role, package: entry.package })
      else if (resolved.kind === 'package') queue.push(...(options.intoPackage?.({ name: resolved.name, file: resolved.file, from: entry }) ?? []))
    }
  }
  const order = (a: Use, b: Use): number => (a.file === b.file ? a.line - b.line || a.column - b.column : a.file < b.file ? -1 : 1)
  return { uses: uses.sort(order), files: [...scanned.keys()].sort() }
}
