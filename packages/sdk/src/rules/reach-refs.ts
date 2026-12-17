// The addresses a page and a style sheet name, each with the line it is written on and what loading it means. A page is read by `readPage`
// (so a comment, a `<template>` and the markup of another namespace hold none); a style sheet by `cssAddresses`, and so is the text of
// a `<style>` element and of a `style` attribute.
import { addressText, baseFolder, beginsAtRoot, decidingFiles, fileAddress, folderOf, isManifestLink, manifestHref, siteAddress, stemOf } from '../bundle/page-head.ts'
import type { AddressForm, DecidingFile } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import type { PageElement } from '../bundle/page-read.ts'
import { scriptKind } from '../bundle/page-script.ts'
import { VISITOR_FOLDER } from '../bundle/visitor.ts'
import type { OwnFilesUse } from '../words/reach.ts'
import { cssAddresses } from './reach-css.ts'

/**
 * What an address is for: `link` is followed on a click or names a page that loads nothing, `asset` is a file the page shows or
 * plays and a request it makes, and the other three are what Orivon serves from the site's own files only.
 */
export type Use = 'link' | 'asset' | OwnFilesUse

export interface Reference {
  address: string
  line: number
  use: Use
  /** Set when the address is the `src` of a `<script>` that runs, not a link that preloads a script: the pages rule says it, not this one, when the policy admits no other host. */
  script?: true
}

/** A file of the page's own that decides the form of what `build` writes (`decidingFiles`), as the page says it. */
export interface DecidingReference extends Pick<DecidingFile, 'kind' | 'code'> {
  address: string
  line: number
  /** Set when a `<base>` that leaves the page stands before it, so that a relative address is read from there and found at every depth. */
  reached: boolean
}

export interface PageReading {
  references: Reference[]
  /** The page's own files that decide the form of what `build` writes, in the order they are written, the addresses `build` wrote itself left out. */
  deciding?: DecidingReference[]
  /** Whether an address `build` wrote of its own into the page (the visitor page's scripts, the link to the manifest, a moved file) is written relative to the page and stands where no `<base>` that leaves the page reaches it. */
  builtRelative?: boolean
  /** The `<base>` the page's addresses resolve against, when it starts at the root: the first one that has an `href`, as a browser takes it. */
  base: { line: number, href: string } | undefined
  /** The `href` of the first `<base>` that has one, wherever it leads; the folder a page's relative addresses start from when it is not the page's own. */
  baseHref?: string | undefined
}

const FORMS: readonly AddressForm[] = ['root', 'relative']
/** What follows the folder in the address of a file that holds moved inline scripts, and what follows the page's own name in that of its early file. */
const MOVED = /^inline\.[0-9a-f]{12}\.js$/
const EARLY = /^\.early\.[0-9a-f]{12}\.js$/

/**
 * The form of an address that is exactly one `build` writes of its own at this place, or undefined: the visitor page's two scripts and the link to
 * the manifest as they lead to the site's root from `folder` (the folder the address resolves against, a `<base>` taken in), a file that holds moved
 * inline scripts, named by its text, and the early file (the handlers of the page's elements), named from the page's own name. An address with a scheme or a host, or written in a form or from a folder `build` does not write at that place, is the page's own.
 */
function builtForm (element: PageElement, value: string, folder: string, stem: string): AddressForm | undefined {
  const written = (made: (form: AddressForm) => string): AddressForm | undefined => FORMS.find((form) => made(form) === value)
  if (isManifestLink(element)) return written((form) => manifestHref(folder, form))
  if (element.name !== 'script') return undefined
  return written((form) => siteAddress(`${VISITOR_FOLDER}/core.js`, folder, form)) ?? written((form) => siteAddress(`${VISITOR_FOLDER}/gate.js`, folder, form)) ??
    FORMS.find((form) => {
      const start = fileAddress('', folder, form)
      const named = `${start}${encodeURIComponent(stem)}`
      return (value.startsWith(start) && MOVED.test(value.slice(start.length))) || (value.startsWith(named) && EARLY.test(value.slice(named.length)))
    })
}

/** The `rel` values of an icon, which a page shows. */
const ICONS = new Set(['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon'])
/** What `<link rel="preload" as="...">` loads, by the `as` it names; any other kind of preload, and any other `as`, loads nothing this reads. */
const PRELOADED: Readonly<Record<string, Use>> = { script: 'script', worker: 'script', style: 'style sheet', image: 'asset', font: 'asset', audio: 'asset', video: 'asset', fetch: 'asset' }
const LEADING_SPACE = /^[\t\n\f\r ]+/
const SPACE = /[\t\n\f\r ]/
const SEPARATOR = /[\t\n\f\r ,]/

function linkUse (element: PageElement): Use {
  const rels = (element.attrs.get('rel') ?? '').toLowerCase().split(/\s+/)
  if (rels.includes('stylesheet')) return 'style sheet'
  if (rels.includes('modulepreload')) return 'script'
  if (rels.some((rel) => ICONS.has(rel))) return 'asset'
  return rels.includes('preload') ? PRELOADED[(element.attrs.get('as') ?? '').toLowerCase()] ?? 'link' : 'link'
}

/** `script` for a `<script>` a browser runs, classic or module: the only kind whose address the pages rule says. */
function runs (element: PageElement): { script?: true } {
  const kind = scriptKind(element.attrs)
  return kind === 'classic' || kind === 'module' ? { script: true } : {}
}

/** The attributes of an element whose value is an address, with what loading it is. */
function addressesOf (element: PageElement): { name: string, use: Use, script?: true }[] {
  switch (element.name) {
    case 'script': return [{ name: 'src', use: 'script', ...runs(element) }]
    case 'iframe': return [{ name: 'src', use: 'frame' }]
    case 'img': case 'source': return [{ name: 'src', use: 'asset' }, { name: 'srcset', use: 'asset' }]
    case 'video': case 'audio': return [{ name: 'src', use: 'asset' }]
    case 'form': return [{ name: 'action', use: 'link' }]
    case 'a': return [{ name: 'href', use: 'link' }]
    case 'link': return [{ name: 'href', use: linkUse(element) }]
    default: return []
  }
}

/** The addresses a `srcset` lists, as the HTML standard reads it: an address ends at a space, a comma after it ends the candidate, a comma inside parentheses of a descriptor does not. */
function srcsetAddresses (value: string): string[] {
  const found: string[] = []
  let at = 0
  while (at < value.length) {
    while (at < value.length && SEPARATOR.test(value[at] ?? '')) at += 1
    const start = at
    while (at < value.length && !SPACE.test(value[at] ?? '')) at += 1
    const written = value.slice(start, at)
    const address = written.replace(/,+$/, '')
    if (address !== '') found.push(address)
    if (address !== written) continue
    let depth = 0
    while (at < value.length && !(value[at] === ',' && depth === 0)) {
      depth += value[at] === '(' ? 1 : value[at] === ')' ? -1 : 0
      at += 1
    }
  }
  return found
}

const byLine = (left: Reference, right: Reference): number => left.line - right.line

/** The addresses of a style sheet, with the line `lineOf` gives for the offset each is written at. */
function styleReferences (text: string, lineOf: (at: number) => number): Reference[] {
  return cssAddresses(text).map(({ address, at, imported }) => ({ address, line: lineOf(at), use: imported ? 'style sheet' : 'asset' }))
}

/** The line of each offset of `text`, from 1: CR LF, LF and a lone CR each end one. */
function lineFinder (text: string): (at: number) => number {
  const starts = [0]
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '\r' && text[at + 1] === '\n') at += 1
    if (text[at] === '\n' || text[at] === '\r') starts.push(at + 1)
  }
  return (at) => starts.findLastIndex((start) => start <= at) + 1
}

/** A style sheet's addresses, in the order they are written. */
export function sheetReferences (text: string): Reference[] {
  return styleReferences(text, lineFinder(text)).sort(byLine)
}

/**
 * A page's addresses, in the order of their lines, and the root `<base>` it writes if it does. `path` is the page's, from the site's root. The
 * addresses `build` wrote of its own (`builtForm`) are left out, unless `own` asks for them: the rule for a file a page loads and the site lacks does.
 */
export function pageReferences (text: string, options: { path: string, own?: boolean }): PageReading {
  const page = readPage(text)
  const references: Reference[] = []
  const deciding: DecidingReference[] = []
  let base: PageReading['base']
  let baseHref: string | undefined
  let sawBase = false
  let leaves = false
  let builtRelative = false
  const stem = stemOf(options.path)
  /** The folder the address of the element in hand resolves against; undefined after a `<base>` that leads outside the site, where `build` writes nothing. */
  let folder: string | undefined = folderOf(options.path)
  for (const element of page.elements) {
    if (!element.html) continue
    const lineOfAttribute = (name: string): number => page.lineAt(element.spans.get(name)?.start ?? element.open?.start ?? 0)
    for (const { name, use, script } of addressesOf(element)) {
      const value = element.attrs.get(name)
      if (value === undefined) continue
      const line = lineOfAttribute(name)
      const built = folder === undefined || name === 'srcset' ? undefined : builtForm(element, value, folder, stem)
      if (built === 'relative' && !leaves) builtRelative = true
      for (const address of name === 'srcset' ? srcsetAddresses(value) : [value.replace(LEADING_SPACE, '').trimEnd()]) {
        if (address !== '' && (options.own === true || built === undefined)) references.push(script === true ? { address, line, use, script } : { address, line, use })
      }
    }
    for (const file of decidingFiles(element, text)) {
      const built = folder === undefined ? undefined : builtForm(element, file.address, folder, stem)
      if (built === undefined || options.own === true) deciding.push({ address: file.address.replace(LEADING_SPACE, '').trimEnd(), line: page.lineAt(file.at), kind: file.kind, code: file.code, reached: leaves })
    }
    if (element.name === 'base' && !sawBase && element.attrs.has('href')) {
      sawBase = true
      const href = element.attrs.get('href') ?? ''
      baseHref = href
      leaves = baseLeavesPage(href)
      if (beginsAtRoot(href)) base = { line: lineOfAttribute('href'), href }
      folder = baseFolder(href, folderOf(options.path))
    }
    const style = element.attrs.get('style')
    if (style !== undefined) references.push(...styleReferences(style, () => lineOfAttribute('style')))
    if (element.name === 'style' && element.open !== undefined) {
      const start = element.open.end
      references.push(...styleReferences(text.slice(start, element.close?.start ?? text.length), (at) => page.lineAt(start + at)))
    }
  }
  return { references: references.sort(byLine), deciding, builtRelative, base, baseHref }
}

/** Whether a `<base href>` takes every relative address of its page to the root or to another host, so that the page's own files are no longer written beside it. */
const baseLeavesPage = (href: string | undefined): boolean => href !== undefined && /^(?:[a-z][a-z0-9+.-]*:|[/\\])/i.test(addressText(href))
