// The scripts of a folder of pages that are not shipped once the SDK has bundled them: a script file a bundle holds, that no page
// names any more and that no script still shipped imports. A page then loads its bundle alone, one file where it loaded the script
// and each file that script imported; a script file two pages load stays one bundle that both name. A file is read as named by a
// page when an element of the page as it is written out has it in its `src` or `href`, and as imported when a script imports it by
// a relative address (`import`, `export ... from`, `import()`, `require()`); a script that only reaches it another way, such as
// `importScripts()` in a worker, is not seen. In an Electron app the same rule also leaves the app's desktop side out of its pages
// (`unnamedFiles`), and a file is also kept when a page, style sheet or script that is shipped writes its path, since the app's
// own code may build an address from it.
import { isUtf8 } from 'node:buffer'
import { readFileSync, realpathSync } from 'node:fs'
import { baseFolder, folderOf } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { importedFiles } from './static-scan.ts'

/** A file of a site whose code a browser runs, or a bundler reads. */
const SCRIPT = /\.(?:[cm]?[jt]sx?)$/i
const PAGE = /\.html?$/i
/** A file a browser reads an address out of: a page, a style sheet, a script, a manifest, an image drawn from text. */
const TEXT = /\.(?:html?|css|[cm]?[jt]sx?|json|svg|webmanifest)$/i
const ADDRESSES = ['src', 'href']

export interface SiteFile { relative: string, absolute: string }

function realOf (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** The files of the site a page names, from the site's root, by `fileIn` (the file an address written in a page at a folder leads to). */
function namedBy (relative: string, text: string, fileIn: (address: string, folder: string) => string | undefined): string[] {
  const page = readPage(text)
  const folder = folderOf(relative)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
  if (baseDir === undefined) return []
  return page.elements.flatMap((element) => ADDRESSES.flatMap((name) => {
    const address = element.attrs.get(name)
    const file = address === undefined ? undefined : fileIn(address, baseDir)
    return file === undefined ? [] : [file]
  }))
}

/** The text of `file` as it is written out: `texts` for a page the pass rewrote, else its own; undefined when it is not UTF-8 or cannot be read. */
function textOf (file: SiteFile, texts: ReadonlyMap<string, string>): string | undefined {
  const rewritten = texts.get(file.relative)
  if (rewritten !== undefined) return rewritten
  try {
    const bytes = readFileSync(file.absolute)
    return isUtf8(bytes) ? bytes.toString('utf8') : undefined
  } catch {
    return undefined
  }
}

/** Whether `text`, of the file at `from`, writes the path of the file at `path`, both from the site's root: whole, or from the folder of `from`. */
function writes (text: string, from: string, path: string): boolean {
  const folder = folderOf(from)
  const forms = new Set([path, ...(folder !== '' && path.startsWith(folder) ? [path.slice(folder.length)] : [])])
  return [...forms].some((form) => new RegExp(`(?<![\\w.-])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(text))
}

/**
 * The files of `listed` to leave out of the output, of those `isCandidate` takes: each that no page names in the text it is
 * written out with and that no script that is shipped imports. With `written`, also each whose path no page, style sheet or
 * script that is shipped writes in its text, since one may load a file by an address it makes as it runs.
 */
export function unnamedFiles (listed: readonly SiteFile[], texts: ReadonlyMap<string, string>, isCandidate: (file: SiteFile) => boolean, fileIn: (address: string, folder: string) => string | undefined, how: { written?: boolean } = {}): Set<string> {
  const candidates = listed.filter(isCandidate)
  if (candidates.length === 0) return new Set()
  const named = new Set<string>()
  for (const file of listed) {
    if (!PAGE.test(file.relative)) continue
    const text = textOf(file, texts)
    if (text !== undefined) for (const path of namedBy(file.relative, text, fileIn)) named.add(path)
  }
  const reads = (file: SiteFile): boolean => SCRIPT.test(file.relative) || (how.written === true && TEXT.test(file.relative))
  const byReal = new Map(listed.map((file) => [realOf(file.absolute), file]))
  const left = new Map(candidates.filter((file) => !named.has(file.relative)).map((file) => [file.relative, file]))
  const queue = listed.filter((file) => reads(file) && !left.has(file.relative))
  const keep = (file: SiteFile): void => {
    left.delete(file.relative)
    if (reads(file)) queue.push(file)
  }
  for (let next = queue.pop(); next !== undefined && left.size > 0; next = queue.pop()) {
    if (SCRIPT.test(next.relative)) {
      for (const imported of importedFiles(next.absolute)) {
        const file = byReal.get(realOf(imported))
        if (file !== undefined && left.has(file.relative)) keep(file)
      }
    }
    if (how.written !== true) continue
    const text = textOf(next, texts)
    if (text !== undefined) for (const file of [...left.values()]) if (writes(text, next.relative, file.relative)) keep(file)
  }
  return new Set(left.keys())
}

/** Whether `file` is a script that a bundle made from it holds: `inputs` are the files the bundles read, by real path. */
export const isBundledSource = (file: SiteFile, inputs: ReadonlySet<string>): boolean => SCRIPT.test(file.relative) && inputs.has(realOf(file.absolute))

/** The scripts of `listed` to leave out: each a bundle made from it (`inputs`, by real path) holds, and that `unnamedFiles` leaves out. */
export function bundledSources (listed: readonly SiteFile[], texts: ReadonlyMap<string, string>, inputs: ReadonlySet<string>, fileIn: (address: string, folder: string) => string | undefined): Set<string> {
  if (inputs.size === 0) return new Set()
  return unnamedFiles(listed, texts, (file) => isBundledSource(file, inputs), fileIn)
}
