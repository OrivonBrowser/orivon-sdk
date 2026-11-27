// The addresses a page and a style sheet name, each with the line it is written on and what loading it means. A page is read by `readPage`
// (so a comment, a `<template>` and the markup of another namespace hold none); a style sheet by `cssAddresses`, and so is the text of
// a `<style>` element and of a `style` attribute.
import { isFittedFile } from '../bundle/page.ts'
import { readPage } from '../bundle/page-read.ts'
import type { PageElement } from '../bundle/page-read.ts'
import { scriptKind } from '../bundle/page-script.ts'
import { VISITOR_FOLDER } from '../bundle/visitor.ts'
import { MANIFEST_PATH } from '../site.ts'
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

export interface PageReading {
  references: Reference[]
  /** The `<base>` the page's addresses resolve against, when it starts at the root: the first one that has an `href`, as a browser takes it. */
  base: { line: number, href: string } | undefined
  /** The `href` of the first `<base>` that has one, wherever it leads; the folder a page's relative addresses start from when it is not the page's own. */
  baseHref?: string | undefined
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * What `build` writes of its own into a page, in either form (`/orivon-gate/gate.js`, or `../` for each folder down): the visitor page's two
 * scripts, the link to the manifest, and the files that hold a moved inline script or a page's handlers (`isFittedFile`, from the root or beside the
 * page). They are the SDK's, not the page's own addresses, so no rule that reads the page's own files counts them.
 */
const OWN_SCRIPT = new RegExp(`^(?:/|(?:\\./|\\.\\./)*)${escaped(VISITOR_FOLDER)}/(?:core|gate)\\.js$`)
const OWN_LINK = new RegExp(`^(?:/|(?:\\./|\\.\\./)*)${escaped(MANIFEST_PATH)}$`)
const isOwn = (address: string, use: Use): boolean => (use === 'script' && (OWN_SCRIPT.test(address) || isFittedFile(address))) || (use === 'link' && OWN_LINK.test(address))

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
 * A page's addresses, in the order of their lines, and the root `<base>` it writes if it does. The addresses `build` wrote of its own (the visitor
 * page's two scripts, the link to the manifest) are left out, unless `own` asks for them: the rule for a file a page loads and the site lacks does.
 */
export function pageReferences (text: string, options: { own?: boolean } = {}): PageReading {
  const page = readPage(text)
  const references: Reference[] = []
  let base: PageReading['base']
  let baseHref: string | undefined
  let sawBase = false
  for (const element of page.elements) {
    if (!element.html) continue
    const lineOfAttribute = (name: string): number => page.lineAt(element.spans.get(name)?.start ?? element.open?.start ?? 0)
    for (const { name, use, script } of addressesOf(element)) {
      const value = element.attrs.get(name)
      if (value === undefined) continue
      const line = lineOfAttribute(name)
      for (const address of name === 'srcset' ? srcsetAddresses(value) : [value.replace(LEADING_SPACE, '').trimEnd()]) {
        if (address !== '' && (options.own === true || !isOwn(address, use))) references.push(script === true ? { address, line, use, script } : { address, line, use })
      }
    }
    if (element.name === 'base' && !sawBase && element.attrs.has('href')) {
      sawBase = true
      const href = element.attrs.get('href') ?? ''
      baseHref = href
      if (isRootAddress(href)) base = { line: lineOfAttribute('href'), href }
    }
    const style = element.attrs.get('style')
    if (style !== undefined) references.push(...styleReferences(style, () => lineOfAttribute('style')))
    if (element.name === 'style' && element.open !== undefined) {
      const start = element.open.end
      references.push(...styleReferences(text.slice(start, element.close?.start ?? text.length), (at) => page.lineAt(start + at)))
    }
  }
  return { references: references.sort(byLine), base, baseHref }
}

/** Whether an address begins with one `/`: it leaves the folder the page is in for the root of the address the site is opened at. `//` and `/\` begin another host. */
export function isRootAddress (address: string): boolean {
  const trimmed = address.replace(LEADING_SPACE, '')
  return trimmed.startsWith('/') && trimmed[1] !== '/' && trimmed[1] !== '\\'
}

/** Whether an address is written beside its page: not from the root or another host, and with no scheme (`data:`, `https:`). */
export function isRelativeAddress (address: string): boolean {
  const text = address.replace(LEADING_SPACE, '').replace(/[\t\n\r]/g, '')
  return text !== '' && !/^(?:[a-z][a-z0-9+.-]*:|[/\\])/i.test(text)
}

/** Whether a `<base href>` takes every relative address of its page to the root or to another host, so that the page's own files are no longer written beside it. */
export const baseLeavesPage = (href: string | undefined): boolean => href !== undefined && /^(?:[a-z][a-z0-9+.-]*:|[/\\])/i.test(href.replace(LEADING_SPACE, ''))
