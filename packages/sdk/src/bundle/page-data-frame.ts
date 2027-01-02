// An `<iframe>` whose page is written in a `data:` address of its `src` is under the policy of the page that holds it, which refuses that page's scripts. The same
// page is written in the frame's `srcdoc` instead, with each classic script that has its text in it moved into a file of the site: a `srcdoc` page resolves a relative
// address as the page that holds it does, which a `data:` one cannot. A `data:` page has no origin, and a `srcdoc` one has the origin of the page that holds it,
// with its grants: so the frame is always given a `sandbox` without `allow-same-origin`, and the new attributes are written first in the tag, since a browser
// keeps the first copy of an attribute and drops the rest.
import { createHash } from 'node:crypto'
import { readDataPage } from './page-data.ts'
import { readPage } from './page-read.ts'
import type { PageElement } from './page-read.ts'
import { holdsCode, repeatedOnScript, scriptKind, takenOffScript } from './page-script.ts'
import { applySplices } from './page-splice.ts'
import type { Splice } from './page-splice.ts'

/**
 * Every token of a `sandbox` but `allow-same-origin`. Of the two that let a frame move the whole tab, the one that needs a press of the person is given: a frame
 * of another origin that has no `sandbox` is held to that by the browser.
 */
export const NO_ORIGIN_SANDBOX = 'allow-downloads allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-scripts allow-top-navigation-by-user-activation allow-top-navigation-to-custom-protocols'

export interface MovedFrame {
  /** The page the frame now holds in its `srcdoc`. */
  page: string
  /** The scripts taken out of it, by the name of the file each goes into, in the folder the addresses of the page that holds the frame resolve against. */
  files: Map<string, string>
  /** The attributes the frame's tag loses, and what is written straight after its name. */
  remove: string[]
  first: string
}

const tokens = (value: string): string[] => value.split(/[\t\n\f\r ]+/).filter((token) => token !== '')
const attribute = (name: string, value: string): string => ` ${name}="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`

/** The `sandbox` of the frame: what it had, or every token, and never `allow-same-origin`. */
export function noOriginSandbox (written: string | undefined): string {
  return written === undefined ? NO_ORIGIN_SANDBOX : tokens(written).filter((token) => token.toLowerCase() !== 'allow-same-origin').join(' ')
}

const DIRECTIVES = ['script-src-elem', 'script-src', 'default-src']

/**
 * A policy the frame carries itself (its `csp` attribute, or a `<meta>` in its page), letting the site's files run: `'self'` in the directive that governs a
 * `<script src>`, which in a `srcdoc` page is the site whatever the origin of the frame. The policy of the page that holds the frame still applies beside it.
 * The text as given when nothing needs adding; undefined when it cannot be made to (`'strict-dynamic'` ignores `'self'`).
 */
export function allowingSelf (policy: string): string | undefined {
  const parts = policy.split(';')
  const held = parts.map((part) => tokens(part))
  const at = DIRECTIVES.map((name) => held.findIndex((words) => words[0]?.toLowerCase() === name)).find((index) => index !== -1)
  if (at === undefined) return policy
  const [name = '', ...sources] = held[at] ?? []
  const lower = sources.map((source) => source.toLowerCase())
  if (lower.includes("'strict-dynamic'")) return undefined
  if (lower.includes("'self'") || lower.includes('*')) return policy
  const grown = [...sources.filter((source) => source.toLowerCase() !== "'none'"), "'self'"].join(' ')
  // `default-src` governs connections and more besides: scripts get a directive of their own, so nothing else is let out.
  if (name.toLowerCase() === 'default-src') return `${policy}; script-src ${grown}`
  parts[at] = `${at === 0 ? '' : ' '}${name} ${grown}`
  return parts.join(';')
}

/** The scripts of the frame's page that a file can hold: classic ones with their text in them. A module is fetched with CORS, which a page of no origin fails. */
function movable (element: PageElement): boolean {
  if (!element.html || element.close === undefined || !holdsCode(element) || scriptKind(element.attrs) !== 'classic') return false
  return repeatedOnScript(element, 'classic').length === 0 && !element.attrs.has('crossorigin')
}

/** The page written in `written`, its scripts moved; undefined when there is none to move, or the page's own `<base>` or policy would keep the files out. */
function movedPage (written: string, address: (name: string) => string): { page: string, files: Map<string, string> } | undefined {
  const read = readPage(written)
  if (read.elements.some((element) => element.html && element.name === 'base' && element.attrs.has('href'))) return undefined
  const splices: Splice[] = []
  const files = new Map<string, string>()
  for (const element of read.elements) {
    const open = element.open
    if (open === undefined) continue
    if (element.html && element.name === 'meta' && (element.attrs.get('http-equiv') ?? '').toLowerCase() === 'content-security-policy') {
      const content = element.attrs.get('content') ?? ''
      const span = element.spans.get('content')
      const grown = allowingSelf(content)
      if (grown === undefined) return undefined
      if (grown !== content && span !== undefined) splices.push({ from: span.start, to: span.end, text: attribute('content', grown).slice(1), rank: 0 })
    }
    if (element.name !== 'script' || !movable(element)) continue
    const body = written.slice(open.end, element.close?.start)
    const name = `frame.${createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 12)}.js`
    files.set(name, body)
    for (const taken of takenOffScript('classic')) {
      const span = element.spans.get(taken)
      if (span !== undefined) splices.push({ from: span.start, to: span.end, text: '', rank: 0 })
    }
    // A `data:` page sends no Referer, and the servers of `preview` and `start` let this request in by that.
    const nameEnd = open.start + '<script'.length
    splices.push({ from: nameEnd, to: nameEnd, text: `${attribute('src', address(name))} referrerpolicy="no-referrer"`, rank: 0 })
    splices.push({ from: open.end, to: element.close?.start ?? open.end, text: '', rank: 0 })
  }
  return files.size === 0 ? undefined : { page: applySplices(written, splices), files }
}

/** What to make of `frame`, an `<iframe>`, so that the scripts of the page in its `data:` address run; `address` writes a file's address for the page that holds it. */
export function movedDataFrame (frame: PageElement, address: (name: string) => string): MovedFrame | undefined {
  const src = frame.attrs.get('src')
  if (frame.attrs.has('srcdoc') || src === undefined) return undefined
  const sandbox = frame.attrs.get('sandbox')
  if (sandbox !== undefined && !tokens(sandbox).some((token) => token.toLowerCase() === 'allow-scripts')) return undefined
  const written = readDataPage(src)
  if (written === undefined) return undefined
  const policy = frame.attrs.get('csp')
  const grown = policy === undefined ? undefined : allowingSelf(policy)
  if (policy !== undefined && grown === undefined) return undefined
  const moved = movedPage(written, address)
  if (moved === undefined) return undefined
  const first = attribute('sandbox', noOriginSandbox(sandbox)) + ' referrerpolicy="no-referrer"' + (grown === undefined ? '' : attribute('csp', grown)) + attribute('srcdoc', moved.page)
  return { ...moved, remove: ['src', 'sandbox', 'referrerpolicy', 'csp'], first }
}
