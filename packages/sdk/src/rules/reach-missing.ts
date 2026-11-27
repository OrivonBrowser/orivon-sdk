// A page that loads a script or a style sheet from a file the site folder does not hold. An installed site is answered with the files
// it holds and nothing else, so the page loads and the file never arrives, and nothing on screen says why. Each address that loads code
// or style from the site is resolved as a browser resolves it, from the folder of the page or the one its `<base href>` gives, and looked
// up in the files of the bundle. Links, forms, images, fonts and media are left alone: a navigation is answered with the entry page and a
// missing image does not stop a page.
import { baseFolder, folderOf } from '../bundle/page-head.ts'
import { PAGE } from '../bundle/tree.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Site } from '../site.ts'
import { decodePercentEscapes } from '../synced/canonical-path.ts'
import * as words from '../words.ts'
import type { MissingUse } from '../words/reach.ts'
import { MOST_OF_A_KIND } from './pages.ts'
import { pageReferences } from './reach-refs.ts'
import type { Reference } from './reach-refs.ts'

/** The most pages whose files are named; the rest are counted in one line. */
const MOST_PAGES = MOST_OF_A_KIND
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const IGNORED_BY_BROWSERS = /[\t\n\r]/g

/** Where an address leads: a path in the site folder, or above its root. */
type Leads = { path: string } | { outside: true }

interface Missing {
  line: number
  address: string
  /** Undefined when the address leads above the root of the site. */
  path: string | undefined
  use: MissingUse
}

/** What a dot segment is, written plainly or percent-escaped, as the URL standard reads it. */
function dotsOf (segment: string): 'same' | 'up' | undefined {
  switch (segment.toLowerCase()) {
    case '.': case '%2e': return 'same'
    case '..': case '.%2e': case '%2e.': case '%2e%2e': return 'up'
    default: return undefined
  }
}

/**
 * Where `address` leads from a page that resolves against `folder` (`` or `a/b/`, as `baseFolder` gives it): a path of the site folder,
 * as a file is named there; `outside` when `..` climbs past the root; undefined for what is no file of the site, which is an address on
 * another host or with a scheme, the page itself, and the root, which is answered with the entry page.
 */
function leadsTo (address: string, folder: string): Leads | undefined {
  const text = address.replace(IGNORED_BY_BROWSERS, '').replaceAll('\\', '/')
  if (SCHEME.test(text) || text.startsWith('//')) return undefined
  const written = text.split('#')[0]?.split('?')[0] ?? ''
  if (written === '') return undefined
  const kept = written.startsWith('/') ? [] : folder.split('/').filter((name) => name !== '')
  for (const segment of (written.startsWith('/') ? written.slice(1) : written).split('/')) {
    const dots = dotsOf(segment)
    if (dots === 'up') {
      if (kept.length === 0) return { outside: true }
      kept.pop()
    } else if (dots === undefined) kept.push(decodePercentEscapes(segment) ?? segment)
  }
  const path = kept.join('/')
  return path === '' ? undefined : { path }
}

/** The files a page loads that the bundle does not hold, each once, in the order its first mention is written. */
function missingOf (references: readonly Reference[], folder: string, held: ReadonlySet<string>): Missing[] {
  const named = new Set<string>()
  const lost: Missing[] = []
  for (const { address, line, use } of references) {
    if (use !== 'script' && use !== 'style sheet') continue
    const leads = leadsTo(address, folder)
    if (leads === undefined || ('path' in leads && held.has(leads.path))) continue
    const path = 'path' in leads ? leads.path : undefined
    const key = path ?? `outside ${address}`
    if (named.has(key)) continue
    named.add(key)
    lost.push({ line, address, path, use })
  }
  return lost
}

/**
 * A warning for each file a page loads as a script or a style sheet that the site folder does not hold: at most `MOST_OF_A_KIND` for a
 * page, then a line for the rest of it, and at most `MOST_PAGES` pages, then a line for the pages after. `files` are the files of the
 * bundle, which is all that an installed site answers.
 */
export function missingFileFindings (site: Site, files: readonly string[]): Finding[] {
  const held = new Set(files)
  const decoder = new TextDecoder()
  const found: Finding[] = []
  let pages = 0
  let others = 0
  for (const file of files) {
    if (!PAGE.test(file)) continue
    const bytes = site.read(file)
    if (bytes === undefined) continue
    const reading = pageReferences(decoder.decode(bytes), { path: file, own: true })
    // A `<base>` that leads outside the site is what `fitPage` says; no address of the page can then be looked up here.
    const folder = reading.baseHref === undefined ? folderOf(file) : baseFolder(reading.baseHref, folderOf(file))
    if (folder === undefined) continue
    const lost = missingOf(reading.references, folder, held)
    if (lost.length === 0) continue
    if (pages === MOST_PAGES) {
      others += 1
      continue
    }
    pages += 1
    for (const { line, address, path, use } of lost.slice(0, MOST_OF_A_KIND)) found.push(warning(file, words.reachMissingFile(line, address, path, use)))
    if (lost.length > MOST_OF_A_KIND) found.push(warning(file, words.pageMore(lost.length - MOST_OF_A_KIND)))
  }
  if (others > 0) found.push(warning('.', words.reachMissingMorePages(others)))
  return found
}
