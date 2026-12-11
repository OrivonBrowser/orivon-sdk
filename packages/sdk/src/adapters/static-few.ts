// The scripts of a folder of pages that are not shipped once the SDK has bundled them: a script file a bundle holds, that no page
// names any more and that no script still shipped imports. A page then loads its bundle alone, one file where it loaded the script
// and each file that script imported; a script file two pages load stays one bundle that both name. A file is read as named by a
// page when an element of the page as it is written out has it in its `src` or `href`, and as imported when a script imports it by
// a relative address (`import`, `export ... from`, `import()`, `require()`); a script that only reaches it another way, such as
// `importScripts()` in a worker, is not seen.
import { isUtf8 } from 'node:buffer'
import { readFileSync, realpathSync } from 'node:fs'
import { baseFolder, folderOf } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { importedFiles } from './static-scan.ts'

/** A file of a site whose code a browser runs, or a bundler reads. */
const SCRIPT = /\.(?:[cm]?[jt]sx?)$/i
const PAGE = /\.html?$/i
const ADDRESSES = ['src', 'href']

interface SiteFile { relative: string, absolute: string }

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

/**
 * The scripts of `listed` to leave out of the output: each a bundle made from it (`inputs`, by real path) holds, no page names in
 * the text it is written out with (`texts` for a page the pass rewrote, else its own), and no script that is shipped imports.
 */
export function bundledSources (listed: readonly SiteFile[], texts: ReadonlyMap<string, string>, inputs: ReadonlySet<string>, fileIn: (address: string, folder: string) => string | undefined): Set<string> {
  if (inputs.size === 0) return new Set()
  const named = new Set<string>()
  for (const file of listed) {
    if (!PAGE.test(file.relative)) continue
    let own: string | Buffer
    try {
      own = texts.get(file.relative) ?? readFileSync(file.absolute)
    } catch {
      continue
    }
    if (typeof own !== 'string' && !isUtf8(own)) continue
    for (const path of namedBy(file.relative, own.toString(), fileIn)) named.add(path)
  }
  const scripts = listed.filter((file) => SCRIPT.test(file.relative))
  const byReal = new Map(scripts.map((file) => [realOf(file.absolute), file.relative]))
  const left = new Set(scripts.filter((file) => inputs.has(realOf(file.absolute)) && !named.has(file.relative)).map((file) => file.relative))
  const queue = scripts.filter((file) => !left.has(file.relative)).map((file) => file.absolute)
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const imported of importedFiles(next)) {
      const relative = byReal.get(realOf(imported))
      if (relative === undefined || !left.delete(relative)) continue
      queue.push(imported)
    }
  }
  return left
}
