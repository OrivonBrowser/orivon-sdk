// A script of the SDK's own placed in a page ahead of the page's own code: where it goes, and the address it is named by.
import { addressFormOf, baseFolder, folderOf, loadsCode, placeTag, siteAddress } from './page-head.ts'
import { readPage } from './page-read.ts'
import type { PageElement } from './page-read.ts'
import { scriptKind } from './page-script.ts'

export interface ScriptToPlace {
  /** The script, from the site's root. */
  script: string
  /** Its tag, given its address as the page writes it. */
  tag: (address: string) => string
  /** The file of the site an address leads to, from the site's root, for a tag whose relative addresses resolve against `folder`. */
  fileAt: (address: string, folder: string) => string | undefined
  /** Whether the page that loads `file` has the script already, or another that stands for it. */
  there: (file: string) => boolean
  /** Whether `file`, from the site's root, is a script a server put in the page and none of its own: a page with no other runs none. */
  served?: (file: string) => boolean
  /** Whether the tag stands behind the script `file`, which is the SDK's own too. */
  behind?: (file: string) => boolean
}

/**
 * `text`, the page at `path` from the site's root, with the tag in the head, ahead of the first element that runs or loads code of the
 * page's own. The page is answered as it is when it runs no script, when the script is there, and when its `<base>` leads outside the
 * site, where no address of the site's holds.
 */
export function placeScript (text: string, path: string, place: ScriptToPlace): string {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const source = text.slice(bom.length)
  const page = readPage(source)
  const folder = folderOf(path)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
  if (baseDir === undefined) return text
  /** The folder a relative address written at `offset` resolves against: a `<base>` applies to what follows it. */
  const folderAt = (offset: number): string => (base?.open !== undefined && offset > base.open.start ? baseDir : folder)
  /** The file of the site a script of the page names, when it is one a browser runs. */
  const fileOf = (element: PageElement): string | undefined => {
    const kind = element.name === 'script' ? scriptKind(element.attrs) : undefined
    const address = element.attrs.get('src')
    return element.html && element.open !== undefined && (kind === 'classic' || kind === 'module') && address !== undefined ? place.fileAt(address, folderAt(element.open.start)) : undefined
  }

  let runs = false
  for (const element of page.elements) {
    if (!element.html || element.name !== 'script' || element.open === undefined) continue
    const kind = scriptKind(element.attrs)
    if (kind !== 'classic' && kind !== 'module') continue
    const file = fileOf(element)
    if (file !== undefined && place.there(file)) return text
    if (file !== undefined && place.served?.(file) === true) continue
    runs = true
  }
  if (!runs) return text

  const first = page.elements.find((element) => {
    if (!loadsCode(element)) return false
    const file = fileOf(element)
    return file === undefined || place.behind?.(file) !== true
  })
  const at = Math.min(first?.open?.start ?? Infinity, page.headEnd)
  const address = siteAddress(place.script, folderAt(at), addressFormOf(page.elements, source, base, baseDir))
  const tag = placeTag(source, at, place.tag(address))
  return `${bom}${source.slice(0, tag.at)}${tag.text}${source.slice(tag.at)}`
}
