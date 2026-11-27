// Where a page's relative addresses lead (its folder, or its `<base>`'s), the link that points a browser at the site's
// manifest, the policy a `<meta>` may carry, and how a tag is placed so the page still reads as its author wrote it.
import { MANIFEST_PATH } from '../site.ts'
import type { PageElement } from './page-read.ts'

/** A made-up address for the site, so the URL parser does the resolving: its origin is the site, any other origin is outside. */
const SITE = 'http://site.invalid'

/** The address of a folder of the site, `a/b/` as `http://site.invalid/a/b/`. */
const urlOfFolder = (folder: string): string => `${SITE}/${folder.split('/').map(encodeURIComponent).join('/')}`

/** `a/b/` for `a/b/page.html`, and `` for `page.html`. */
export const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1)

/** `page` for `a/page.html`: the name without its folder and without its last extension. */
export const stemOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]*$/, '')

/**
 * The folder, from the site's root (`` or `a/b/`), that relative addresses resolve against under `<base href>`, or
 * undefined when the base leads outside the site: another origin, an address that is not one, or a name that is no folder.
 */
export function baseFolder (href: string, pageFolder: string): string | undefined {
  let resolved: URL
  try {
    resolved = new URL(href, `${urlOfFolder(pageFolder)}page`)
  } catch {
    return undefined
  }
  if (resolved.origin !== SITE) return undefined
  const segments: string[] = []
  for (const segment of resolved.pathname.slice(1, resolved.pathname.lastIndexOf('/') + 1).split('/')) {
    if (segment === '') continue
    let plain: string
    try {
      plain = decodeURIComponent(segment)
    } catch {
      return undefined
    }
    if (plain.includes('/') || plain.includes('\\') || plain === '.' || plain === '..') return undefined
    segments.push(plain)
  }
  return segments.length === 0 ? '' : `${segments.join('/')}/`
}

/** What leads from a page that resolves against `folder` up to the site's root: `../` for each folder down. */
export const rootPrefix = (folder: string): string => '../'.repeat(folder.split('/').length - 1)

/**
 * How an address the SDK writes into a page (the visitor page's two scripts, the link to the manifest, the files its moved scripts go into) leads to the
 * site's root. `root` begins with one `/`: it holds at every address the page is answered at, an address that names no file (`/inbox/42`) included, and
 * fails under a path (a gateway's `/ipfs/<cid>/`). `relative` climbs with `../`: it holds under a path and at the address of the page's own file, and
 * fails where the entry is answered for an address that names no file. `addressFormOf` chooses by what the page itself loads.
 */
export type AddressForm = 'root' | 'relative'

/** The address of the file at `path`, from the site's root, as a page that resolves against `folder` writes it in `form`: the one place the SDK's own addresses are made. */
export const siteAddress = (path: string, folder: string, form: AddressForm = 'relative'): string => (form === 'root' ? `/${path}` : `${rootPrefix(folder)}${path}`)

/** The address of a file `fitPage` wrote in `folder`, the folder the page's relative addresses resolve against where the file is named: `./name` beside the page, or the file's path from the root. */
export const fileAddress = (name: string, folder: string, form: AddressForm = 'relative'): string =>
  form === 'root' ? `/${folder.split('/').map(encodeURIComponent).join('/')}${encodeURIComponent(name)}` : `./${encodeURIComponent(name)}`

/** The address of the site's manifest from a page that resolves against `folder`. */
export const manifestHref = (folder: string, form: AddressForm = 'relative'): string => siteAddress(MANIFEST_PATH, folder, form)

/** What an address is to a browser reading it in a page: `root` begins at the root of its origin with one `/`, `relative` is written beside the page, `other` names another host (a scheme, `//host`, `/\host`) or nothing. A browser drops leading blanks and every tab and line end. */
export type AddressKind = 'root' | 'relative' | 'other'

export function kindOfAddress (address: string): AddressKind {
  const text = address.replace(/^[\0-\x20]+/, '').replace(/[\t\n\r]/g, '')
  if (text === '' || text.startsWith('\\')) return 'other'
  if (text.startsWith('/')) return text[1] === '/' || text[1] === '\\' ? 'other' : 'root'
  return /^[a-z][a-z0-9+.-]*:/i.test(text) ? 'other' : 'relative'
}

/** Whether an address begins at the root of its origin: with one `/`. */
export const beginsAtRoot = (address: string): boolean => kindOfAddress(address) === 'root'

/** A file the page loads as its own code (a script's `src`, a module preload, a preload of a script) or as its own style (a style sheet, a preload of one). */
function ownFileOf (element: PageElement): { code: boolean, address: string } | undefined {
  if (!element.html) return undefined
  if (element.name === 'script') {
    const address = element.attrs.get('src')
    return address === undefined ? undefined : { code: true, address }
  }
  const address = element.attrs.get('href')
  if (element.name !== 'link' || address === undefined) return undefined
  const rel = relOf(element)
  const as = (element.attrs.get('as') ?? '').toLowerCase()
  if (rel.includes('stylesheet') || (rel.includes('preload') && as === 'style')) return { code: false, address }
  return rel.includes('modulepreload') || (rel.includes('preload') && as === 'script') ? { code: true, address } : undefined
}

/** Whether the element runs code or loads code the page's own text did not hold: the visitor page goes ahead of the first. */
export function loadsCode (element: PageElement): boolean {
  if (!element.html) return false
  if (element.name === 'script' || element.name === 'style') return true
  if (element.name !== 'link') return false
  const rel = relOf(element)
  return rel.includes('stylesheet') || rel.includes('modulepreload') || (rel.includes('preload') && (element.attrs.get('as') ?? '').toLowerCase() === 'script')
}

/** `root` when every address is, `relative` when one is not, undefined when there is none. */
const agreed = (kinds: readonly AddressKind[]): AddressForm | undefined => (kinds.length === 0 ? undefined : kinds.every((kind) => kind === 'root') ? 'root' : 'relative')

/**
 * The form the SDK's own addresses take in a page. They must hold wherever the page's own code runs, so the page's own scripts decide, a style
 * sheet decides only where the page has no script of its own, and a `<base>` that starts at the root counts for what stands after it, the page's
 * relative addresses among them. Where nothing tells, the form is `relative`, which holds where the page's inline code did: at the address of
 * its own file and under a path. The SDK's own tags stand where it puts them, ahead of the page's first code, which may be before the `<base>`.
 *
 *   The page's own                       at /inbox/42         under /ipfs/<cid>/    form
 *   scripts, all from the root            run                  lost                  root
 *   scripts, all relative                 lost                 run                   relative
 *   scripts of both kinds                 part runs            part runs             relative
 *   no script, a style sheet from root    sheet found          sheet lost            root
 *   no script, a relative sheet only      sheet lost           sheet found           relative
 *   no own file: all code inline          inline code runs     inline code runs      relative, and told
 *   a root <base> before every address    all found            all lost              root
 *   a root <base> after the first script  as the scripts say   as the scripts say    the scripts' form, read from the base after it
 *   a <base> not at the root              as its scripts       as its scripts        the scripts' form
 *   scripts of another host only          not the site's       not the site's        relative, and told
 *
 * `elements` are the page's, in order; `base` is its first `<base href>` and `baseDir` the folder it resolves to, undefined where it leads outside the site.
 */
export function addressFormOf (elements: readonly PageElement[], base: PageElement | undefined, baseDir: string | undefined): AddressForm {
  const rooted = base !== undefined && baseDir === '' && beginsAtRoot(base.attrs.get('href') ?? '')
  const baseAt = rooted ? base.open?.start ?? Infinity : Infinity
  const code: AddressKind[] = []
  const style: AddressKind[] = []
  let firstCode: number | undefined
  for (const element of elements) {
    const at = element.open?.start ?? 0
    if (loadsCode(element)) firstCode ??= at
    const own = ownFileOf(element)
    if (own === undefined) continue
    const kind = kindOfAddress(own.address)
    if (kind === 'other') continue
    ;(own.code ? code : style).push(kind === 'relative' && at > baseAt ? 'root' : kind)
  }
  return agreed(code) ?? agreed(style) ?? (baseAt < (firstCode ?? Infinity) ? 'root' : 'relative')
}

/** Whether the address `href` names leads, from a page that resolves against `folder`, to the file at `path` from the site's root. */
export function leadsTo (href: string, folder: string, path: string): boolean {
  try {
    const resolved = new URL(href, urlOfFolder(folder))
    return resolved.origin === SITE && resolved.pathname === `/${path}`
  } catch {
    return false
  }
}

/** Whether the address a link names leads, from a page that resolves against `folder`, to the manifest at the site's root. */
export const leadsToManifest = (href: string, folder: string): boolean => leadsTo(href, folder, MANIFEST_PATH)

/** The `rel` tokens of a link, in lower case. */
export const relOf = (element: PageElement): string[] => (element.attrs.get('rel') ?? '').toLowerCase().split(/[\t\n\f\r ]+/).filter((token) => token !== '')

/** The link a browser reads once to find the manifest: `rel` is a token list, and the first such link of the document counts. */
export const isManifestLink = (element: PageElement): boolean => element.html && element.name === 'link' && relOf(element).includes('orivon-manifest')

export interface Placed {
  /** Where the text goes, which is the start of the line when only blanks stand before the place asked for. */
  at: number
  text: string
}

const BLANKS = /^[ \t]*$/

/**
 * `tag` placed before the thing at `offset`. A page written on several lines gets it on a line of its own, indented as
 * the line above it or the line it stands on, whichever is deeper, with the line ends the page uses; a page on one line gets it bare.
 */
export function placeTag (source: string, offset: number, tag: string): Placed {
  let lineStart = offset
  while (lineStart > 0 && source[lineStart - 1] !== '\n' && source[lineStart - 1] !== '\r') lineStart -= 1
  const own = source.slice(lineStart, offset)
  if (lineStart === 0 || !BLANKS.test(own)) return { at: offset, text: tag }
  const eol = source.startsWith('\r\n', lineStart - 2) ? '\r\n' : source[lineStart - 1] === '\r' ? '\r' : '\n'
  let aboveStart = lineStart - eol.length
  while (aboveStart > 0 && source[aboveStart - 1] !== '\n' && source[aboveStart - 1] !== '\r') aboveStart -= 1
  const above = source.slice(aboveStart, lineStart - eol.length)
  const aboveIndent = /^[ \t]*/.exec(above)?.[0] ?? ''
  return { at: lineStart, text: `${aboveIndent.length > own.length && above.trim() !== '' ? aboveIndent : own}${tag}${eol}` }
}

export type PolicyEdit =
  | { kind: 'fine' }
  | { kind: 'strict-dynamic' }
  | { kind: 'unpatched' }
  | { kind: 'patch', at: number, text: string }

const SCRIPT_SRC = /(^|;)([ \t\n\f\r]*)(script-src)(?=[ \t\n\f\r;"']|$)/i

/**
 * What a `<meta http-equiv="Content-Security-Policy">` needs so that the files the scripts became are not refused: a
 * `'self'` in its `script-src`, written where that directive starts. A policy with no `script-src` is left; one with
 * `'strict-dynamic'` is not edited, since that keyword ignores `'self'`.
 */
export function selfInPolicy (source: string, element: PageElement): PolicyEdit {
  const content = element.attrs.get('content')
  const span = element.spans.get('content')
  if (content === undefined) return { kind: 'fine' }
  const directive = content.split(';').find((one) => /^[ \t\n\f\r]*script-src(?:[ \t\n\f\r]|$)/i.test(one))
  if (directive === undefined) return { kind: 'fine' }
  const sources = directive.trim().split(/[ \t\n\f\r]+/).slice(1).map((one) => one.toLowerCase())
  if (sources.includes("'self'") || sources.includes('*')) return { kind: 'fine' }
  if (sources.includes("'strict-dynamic'")) return { kind: 'strict-dynamic' }
  if (span === undefined) return { kind: 'unpatched' }
  const written = source.slice(span.start, span.end)
  const value = /^[^=]*=[ \t\n\f\r]*(["']?)/.exec(written)
  if (value === null || value[1] === '') return { kind: 'unpatched' }
  const found = SCRIPT_SRC.exec(written.slice(value[0].length))
  if (found === null) return { kind: 'unpatched' }
  const end = span.start + value[0].length + found.index + (found[1] ?? '').length + (found[2] ?? '').length + 'script-src'.length
  return { kind: 'patch', at: end, text: value[1] === "'" ? ' &#39;self&#39;' : " 'self'" }
}

/** What the visitor page shows without its stylesheet, and without its mark. */
const WITHOUT_SHEET = 'unstyled'
const WITHOUT_MARK = 'without its mark'
/** The directives that govern a linked style sheet and an image, the first one a policy holds deciding, as the policy's own fallback does. */
const SHEET_DIRECTIVES = ['style-src-elem', 'style-src', 'default-src']
const MARK_DIRECTIVES = ['img-src', 'default-src']

/**
 * The directives of a `<meta>` policy that would refuse the visitor page's stylesheet or its mark, being files of the site: those
 * the policy holds (a directive's first mention counts, as in the browser) with neither `'self'` nor `*`, and what the page then shows.
 * Empty when the policy lets both in, or says nothing of them.
 */
export function visitorGaps (element: PageElement): { directives: string[], shows: string[] } {
  const held = new Map<string, string[]>()
  for (const part of (element.attrs.get('content') ?? '').split(';')) {
    const [name, ...sources] = part.trim().split(/[ \t\n\f\r]+/).filter((one) => one !== '')
    if (name !== undefined && !held.has(name.toLowerCase())) held.set(name.toLowerCase(), sources.map((one) => one.toLowerCase()))
  }
  const refusing = (chain: readonly string[]): string | undefined => {
    const name = chain.find((one) => held.has(one))
    const sources = name === undefined ? undefined : held.get(name)
    return name === undefined || sources?.includes("'self'") === true || sources?.includes('*') === true ? undefined : name
  }
  const sheet = refusing(SHEET_DIRECTIVES)
  const mark = refusing(MARK_DIRECTIVES)
  return {
    directives: [...new Set([sheet, mark].filter((name): name is string => name !== undefined))],
    shows: [...(sheet === undefined ? [] : [WITHOUT_SHEET]), ...(mark === undefined ? [] : [WITHOUT_MARK])]
  }
}
