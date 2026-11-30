// What a `<script>` is, by the rules the HTML standard gives its `type`, and what its text reads that a file answers otherwise.
import type { PageElement } from './page-read.ts'

export type ScriptKind = 'classic' | 'module' | 'importmap' | 'speculationrules' | 'data'

/** The types the standard calls JavaScript MIME type essences; the match is on the whole value, so a parameter makes it another type. */
const JAVASCRIPT_TYPES = new Set([
  'application/ecmascript', 'application/javascript', 'application/x-ecmascript', 'application/x-javascript', 'text/ecmascript',
  'text/javascript', 'text/javascript1.0', 'text/javascript1.1', 'text/javascript1.2', 'text/javascript1.3', 'text/javascript1.4',
  'text/javascript1.5', 'text/jscript', 'text/livescript', 'text/x-ecmascript', 'text/x-javascript'
])

/** What a browser makes of a script with these attributes: code it runs, an import map, rules it reads, or a block of data it ignores. */
export function scriptKind (attrs: ReadonlyMap<string, string>): ScriptKind {
  const type = attrs.get('type')
  const language = attrs.get('language')
  let value: string
  if (type !== undefined) value = type.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
  else if (language !== undefined && language !== '') value = `text/${language}`
  else value = ''
  const lower = value.toLowerCase()
  if (lower === '' || JAVASCRIPT_TYPES.has(lower)) return 'classic'
  if (lower === 'module') return 'module'
  if (lower === 'importmap') return 'importmap'
  if (lower === 'speculationrules') return 'speculationrules'
  return 'data'
}

/**
 * The attributes moving an inline script into a file takes off its tag, which the moved tag does not carry: `async` and `defer` of a classic script, which mean nothing on a script written in
 * the page and would delay the file, and the `integrity` and `nonce` of either kind, which would be checked against the file's text. A module script keeps its `async` and `defer`.
 */
export const takenOffScript = (kind: 'classic' | 'module'): readonly string[] => (kind === 'classic' ? ['async', 'defer', 'integrity', 'nonce'] : ['integrity', 'nonce'])

/**
 * The attributes of a script's tag that the move would take off and that the tag writes more than once, in the order the page writes the second copy. A browser keeps the first copy, so a
 * move that took it off would leave the next to be read on the moved tag: such a script is never moved, and what it holds is said.
 */
export const repeatedOnScript = (element: Pick<PageElement, 'scriptAgain'>, kind: 'classic' | 'module'): string[] => {
  const taken = takenOffScript(kind)
  return element.scriptAgain.filter((attribute) => taken.includes(attribute))
}

/** The attribute that names a script's file and the address it holds, when it has one: `src` for a script of HTML; for one of an `<svg>` the `href`, else the `xlink:href`, as in SVG 2. */
export function scriptAddress (element: PageElement): { attribute: string, address: string | undefined } {
  const attribute = element.html ? 'src' : element.attrs.has('href') ? 'href' : 'xlink:href'
  return { attribute, address: element.attrs.get(attribute) }
}

/** Whether a `<script>` is code a browser runs that is written in the page: of a type that is JavaScript, with no address and with text that is not blank. */
export function holdsCode (element: PageElement): boolean {
  const kind = scriptKind(element.attrs)
  return element.name === 'script' && (kind === 'classic' || kind === 'module') && scriptAddress(element).address === undefined && (element.text ?? '').trim() !== ''
}

/** Whether a `<script>` is code a browser would run from a `data:` address: of a type that is JavaScript, and an address that is one. */
export function namesDataAddress (element: PageElement): boolean {
  const kind = scriptKind(element.attrs)
  const { address } = scriptAddress(element)
  return element.name === 'script' && (kind === 'classic' || kind === 'module') && address !== undefined && isDataAddress(address)
}

const CURRENT_SCRIPT = /\bdocument\s*\.\s*currentScript\b/g
/** What a script reads of its own element that moving it into a file leaves as it was: where it stands in the page, its `id`, `nonce` and `data-` attributes, and removing it. */
const SAME_AFTER_MOVE = new Set(['parentElement', 'parentNode', 'dataset', 'closest', 'remove', 'nextSibling', 'previousSibling', 'nextElementSibling', 'previousElementSibling', 'ownerDocument', 'id', 'nonce'])
const MEMBER = /^\s*\??\.\s*([\w$]+)/
const DATA_ATTRIBUTE = /^\s*\(\s*(["'`])data-[^"'`\\]*\1\s*\)/
const AFTER = 80

/**
 * A script that asks for the element it runs in and may read what moving the script changed: the element has a `src` now and no text. A member
 * the move leaves as it was is no such read; the element kept in a variable, passed on or read by any other member is.
 */
export function readsCurrentScript (text: string): boolean {
  for (const match of text.matchAll(CURRENT_SCRIPT)) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + AFTER)
    const member = MEMBER.exec(after)
    const name = member?.[1]
    if (name === undefined) return true
    if (SAME_AFTER_MOVE.has(name)) continue
    if (!(name === 'getAttribute' && DATA_ATTRIBUTE.test(after.slice(member?.[0].length)))) return true
  }
  return false
}

/** A script that asks where it was loaded from, which is now the file it was moved to. */
export const readsImportMeta = (text: string): boolean => /\bimport\s*\.\s*meta\b/.test(text)

/** An address as a URL parser reads its start: leading control characters and spaces go, and so do tabs and line breaks anywhere. */
export const asParsed = (value: string): string => value.replace(/^[\u0000- ]+/, '').replace(/[\t\n\r]/g, '')

/** Whether an address is a `javascript:` one, as a URL parser reads it. */
export const isJavascriptAddress = (value: string): boolean => /^javascript:/i.test(asParsed(value))

/** Whether an address is a `data:` one, as a URL parser reads it. */
export const isDataAddress = (value: string): boolean => /^data:/i.test(asParsed(value))
