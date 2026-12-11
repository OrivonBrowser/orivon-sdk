// One page of an Electron app made to wait for its main process. The page's scripts must not run before main and the preload
// have, so each becomes a script of a type no browser runs, which the shim's page host puts back, in a parser's order, when a
// window loads the page; and the boot script, which starts main, stands ahead of every other code of the page. A link ahead of
// each held script fetches its file while main runs, so the release waits for no second round trip. For a boot that puts held
// links back once its gate has passed, the link is held too: a page that waits for the person's answer then fetches nothing it
// does not use, which a browser would say on its console a few seconds after the load, once for each script.
//
// The page is made to fit first (`fitPage`): a script written in the page is a file by the time it is held, since the policy
// Orivon serves a site under would refuse it when it is released, and its `on...=` attributes are in the early file. That file
// and the visitor page's two scripts are the SDK's own and are not held. A pure function of the page's text: a second pass over
// its own result changes nothing but the address of the boot script, when the build made another.
import { fitPage } from '../bundle/page.ts'
import type { PageFile } from '../bundle/page.ts'
import { addressFormOf, baseFolder, beginsAtRoot, folderOf, loadsCode, placeTag, siteAddress } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import type { PageElement } from '../bundle/page-read.ts'
import { isDataAddress, scriptKind } from '../bundle/page-script.ts'
import { applySplices } from '../bundle/page-splice.ts'
import type { Splice } from '../bundle/page-splice.ts'
import { VISITOR_FOLDER, escapeAttribute } from '../bundle/visitor.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { ELECTRON_FOLDER } from './app.ts'

/** The type of a held script and the attribute that keeps what it was: the ones the shim's page host looks for. */
export const HELD_TYPE = 'orivon/held'
export const HELD_KIND = 'data-orivon-type'
/** The `rel` of a held link, which no browser fetches, and the attribute that keeps the `rel` the boot gives it back. */
export const HELD_REL = HELD_TYPE
export const HELD_LINK_REL = 'data-orivon-rel'

/** How the link that fetches the file of a held script is written: to fetch it as the page is read, or held for the boot. */
export type FetchLinks = 'preload' | 'held'

/** `held` for a boot that puts held links back, which reads the attribute that keeps a link's `rel`; `preload` for any other. */
export const fetchLinksFor = (bootText: string): FetchLinks => (bootText.includes(HELD_LINK_REL) ? 'held' : 'preload')

const BOOT_FILE = new RegExp(`^${ELECTRON_FOLDER}/boot\\.[0-9a-f]{8}\\.js$`)
const EARLY_FILE = /\.early\.[0-9a-f]{12}\.js$/
/** A made-up address for the site, so the URL parser does the resolving. */
const SITE = 'http://site.invalid'
/** The attributes of a script that its file is fetched with, which the link that fetches it ahead of time carries too. */
const FETCHED_WITH = ['crossorigin', 'integrity']

/** Whether `path`, from the site's root, is a boot script a build wrote. */
export const isBootFile = (path: string): boolean => BOOT_FILE.test(path)

/** Whether `path`, from the site's root, is a script the SDK places itself, which runs as the page is read: the early file of a page, and the visitor page's. */
const isOwnScript = (path: string): boolean => EARLY_FILE.test(path) || path.startsWith(`${VISITOR_FOLDER}/`)

/** The file of the site an address leads to, from the site's root, for a tag whose relative addresses resolve against `folder`; undefined for any other address. */
export function siteFile (address: string, folder: string): string | undefined {
  try {
    const url = new URL(address, `${SITE}/${folder.split('/').map(encodeURIComponent).join('/')}page`)
    if (url.origin !== SITE) return undefined
    const path = decodeURIComponent(url.pathname.slice(1))
    return path.split('/').some((part) => part === '' || part === '.' || part === '..' || part.includes('\\')) ? undefined : path
  } catch {
    return undefined
  }
}

export interface HeldPage {
  text: string
  /** The files the page now refers to, to write beside it, each with its path from the site's root. */
  files: PageFile[]
  /** What could not be made to fit and is not said again by a later fitting of the page; a problem when the page cannot be held. */
  findings: Finding[]
  /** How many scripts of the page wait for the main process. */
  held: number
}

/** A finding's text with the number of each line it names taken out: a tag placed above moves what it is about down. */
const unplaced = (finding: Finding): string => `${finding.level} ${finding.what.replace(/\bline \d+\b/g, 'line')}`

/** `first` without what `second` says again, one for one. */
function notRepeated (first: readonly Finding[], second: readonly Finding[]): Finding[] {
  const again = new Map<string, number>()
  for (const finding of second) again.set(unplaced(finding), (again.get(unplaced(finding)) ?? 0) + 1)
  return first.filter((finding) => {
    const left = again.get(unplaced(finding)) ?? 0
    if (left > 0) again.set(unplaced(finding), left - 1)
    return left === 0
  })
}

/** The link that has a browser fetch the file of a held script before it is released, at once or once the boot has put it back: a held script names no file a browser reads. */
function fetchLink (element: PageElement, kind: 'classic' | 'module', address: string, links: FetchLinks): string {
  const carried = FETCHED_WITH.flatMap((name) => {
    const value = element.attrs.get(name)
    return value === undefined ? [] : [value === '' ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`]
  }).join('')
  const rel = kind === 'module' ? 'modulepreload' : 'preload'
  const fetched = `${links === 'held' ? `rel="${HELD_REL}" ${HELD_LINK_REL}="${rel}"` : `rel="${rel}"`}${kind === 'module' ? '' : ' as="script"'}`
  return `<link ${fetched} href="${escapeAttribute(address)}"${carried}>`
}

/**
 * `text`, the page at `path` from the site's root, held behind the boot script at `boot`, also from the site's root. The boot's
 * tag stands in the head, ahead of the first element that runs or loads code there, so what a later fitting places ahead of the
 * page's code (the visitor page) stands ahead of the boot too. Each script a browser would run keeps its place and every
 * attribute but its type, and a link ahead of it fetches its file, as `links` says (`fetchLinksFor` the boot's text).
 */
export function holdPage (text: string, path: string, boot: string, links: FetchLinks = 'preload'): HeldPage {
  const fitted = fitPage(text, path)
  const bom = fitted.text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const source = fitted.text.slice(bom.length)
  const page = readPage(source)
  const folder = folderOf(path)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  if (fitted.asWritten === true) return { text, files: [], findings: [problem(path, words.electronPageBase(page.lineAt(base?.open?.start ?? 0)))], held: 0 }
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder) ?? folder
  const form = addressFormOf(page.elements, source, base, baseDir)
  /** The folder a relative address written at `offset` resolves against: a `<base>` applies to what follows it. */
  const folderAt = (offset: number): string => (base?.open !== undefined && offset > base.open.start ? baseDir : folder)

  const splices: Splice[] = []
  let placed: PageElement | undefined
  let firstCode: PageElement | undefined
  let held = 0
  for (const element of page.elements) {
    if (loadsCode(element)) firstCode ??= element
    const open = element.open
    if (!element.html || element.name !== 'script' || open === undefined) continue
    const kind = scriptKind(element.attrs)
    if (kind !== 'classic' && kind !== 'module') {
      if (element.attrs.get('type') === HELD_TYPE) held += 1
      continue
    }
    const address = element.attrs.get('src')
    const file = address === undefined ? undefined : siteFile(address, folderAt(open.start))
    if (file !== undefined && isBootFile(file)) {
      placed ??= element
      continue
    }
    if (file !== undefined && isOwnScript(file)) continue
    held += 1
    const type = element.spans.get('type')
    const marked = `type="${HELD_TYPE}" ${HELD_KIND}="${kind}"`
    if (type === undefined) splices.push({ from: open.start + '<script'.length, to: open.start + '<script'.length, text: ` ${marked}`, rank: 2 })
    else splices.push({ from: type.start, to: type.end, text: marked, rank: 2 })
    if (address === undefined || isDataAddress(address) || (kind === 'classic' && element.attrs.has('nomodule'))) continue
    const link = placeTag(source, open.start, fetchLink(element, kind, address, links))
    splices.push({ from: link.at, to: link.at, text: link.text, rank: 1 })
  }

  if (placed?.open === undefined) {
    const at = Math.min(firstCode?.open?.start ?? Infinity, page.headEnd)
    const tag = placeTag(source, at, `<script src="${escapeAttribute(siteAddress(boot, folderAt(at), form))}"></script>`)
    splices.push({ from: tag.at, to: tag.at, text: tag.text, rank: 0 })
  } else {
    const written = placed.spans.get('src')
    const address = siteAddress(boot, folderAt(placed.open.start), beginsAtRoot(placed.attrs.get('src') ?? '') ? 'root' : 'relative')
    if (written !== undefined && placed.attrs.get('src') !== address) splices.push({ from: written.start, to: written.end, text: `src="${escapeAttribute(address)}"`, rank: 0 })
  }
  const result = bom + applySplices(source, splices)
  return { text: result, files: fitted.files, findings: notRepeated(fitted.findings, fitPage(result, path).findings), held }
}
