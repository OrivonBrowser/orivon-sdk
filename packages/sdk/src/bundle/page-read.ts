// The page as the HTML parser sees it: its elements in document order, where each tag is written, and the offsets a
// splice needs. The parser is parse5, which follows the HTML standard's own tree building, so what is a script, a
// comment or the text of a template here is what a browser decides it is.
import { ErrorCodes, defaultTreeAdapter, parse } from 'parse5'
import type { DefaultTreeAdapterMap, TreeAdapter } from 'parse5'
import { LONGEST_EVENT_ATTRIBUTE, eventOf } from './page-handlers.ts'
import { takenOffScript } from './page-script.ts'

type ParsedNode = DefaultTreeAdapterMap['node']
type ParsedElement = DefaultTreeAdapterMap['element']
type ParsedTemplate = DefaultTreeAdapterMap['template']
type ParsedText = DefaultTreeAdapterMap['textNode']

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'

/** Offsets into the text, from the first character to just past the last. */
export interface Span {
  start: number
  end: number
}

export interface PageElement {
  /** In lower case, as the parser names it. */
  name: string
  /** In the HTML namespace: an `<svg>` has a `<script>` and an `<a>` of its own. */
  html: boolean
  /** Decoded values by lower-case name; a name written twice has its first value, as in a browser. */
  attrs: Map<string, string>
  /** Where each attribute is written, name and value together. */
  spans: Map<string, Span>
  /**
   * The names of its `on...=` attributes (an event `eventOf` knows) that the page's text writes more than once for it, each once: on its own start tag, or, for the `<body>` and the
   * `<html>`, again on a later tag. A browser keeps the first and drops the rest, so `attrs` and `spans` hold the first and the text of the others belongs to nothing. A name
   * only a later tag gave the element has no span: nothing was written before it.
   */
  again: string[]
  /**
   * For a `<script>` of HTML: the names, among those moving an inline script takes off its tag (`takenOffScript` of a classic script, which holds every one), that its start tag writes
   * more than once, each once, in the order the second copies are written. A browser keeps the first copy and drops the rest, so `attrs` and `spans` hold the first and the text of the
   * others belongs to nothing. Empty for any other element, and for an `on...=` name, which `again` holds.
   */
  scriptAgain: string[]
  /** The start tag; absent on an element the parser made up, such as the `<head>` of a page that has none. */
  open: Span | undefined
  /** The end tag; absent when the page does not write one. */
  close: Span | undefined
  /**
   * Where a tag of HTML may be written to stand before this element: the start of its own tag, or, for an element of foreign content (an `<svg>` or a
   * `<math>` and what they hold), the start of the outermost such element, since a `<script>` written inside one is not a script of HTML. Absent
   * with the start tag.
   */
  anchor: number | undefined
  /**
   * For a `<script>`, whatever its namespace: the data of its text nodes joined, which is the code a browser runs, a CDATA section of an `<svg>` included. The parser
   * makes an element of a tag written in the text of a script of an `<svg>`, and such an element is no text. Undefined for any other element.
   */
  text: string | undefined
}

/** An element inside a `<template>`: what the page's `templated` list holds. */
export interface TemplatedElement extends PageElement {
  /**
   * Whether a template that holds it declares a shadow root (`shadowrootmode` `open` or `closed`, as the standard reads the keyword): the browser makes the content of
   * such a template the shadow tree of the element that holds it while the page is read, so no script copies it.
   */
  declared: boolean
}

export interface ReadPage {
  /** Document order, as `querySelectorAll` lists them, each start tag the page writes once (not the copy the parser makes of a formatting element). The content of a `<template>` is not in it: it is inert. */
  elements: PageElement[]
  /**
   * The elements the content of the page's `<template>`s holds, in document order, a nested template's after the element that holds it. They are not in `elements`,
   * which every reader of the page takes for what `querySelectorAll` lists: a `<script>` in a template never runs by itself. They are here for what a copy of the
   * content carries, which a script makes: an `on...=` attribute.
   */
  templated: TemplatedElement[]
  /** Where head content that is still to be written ends: before `</head>`, else where the body begins. */
  headEnd: number
  /** Where the first thing inside `<body>` goes. */
  bodyStart: number
  /** Where the end of `<body>` is. */
  bodyEnd: number
  /** The line of an offset, from 1; CR LF, LF and a lone CR each end one line. */
  lineAt: (offset: number) => number
}

/** The start of the start tag of `node`, or of the outermost element of foreign content that holds it: see `PageElement.anchor`. */
function anchorOf (node: ParsedElement): number | undefined {
  let top = node
  while (top.namespaceURI !== HTML_NAMESPACE) {
    const parent = top.parentNode
    if (parent === null || !('tagName' in parent) || parent.namespaceURI === HTML_NAMESPACE) break
    top = parent
  }
  return top.sourceCodeLocation?.startTag?.startOffset
}

function readElement (node: ParsedElement, again: readonly string[]): PageElement {
  const location = node.sourceCodeLocation
  const attrs = new Map<string, string>()
  const spans = new Map<string, Span>()
  for (const attribute of node.attrs) {
    const name = attribute.prefix === undefined || attribute.prefix === null || attribute.prefix === '' ? attribute.name : `${attribute.prefix}:${attribute.name}`
    if (attrs.has(name)) continue
    attrs.set(name, attribute.value)
    const written = location?.attrs?.[name]
    if (written !== undefined) spans.set(name, { start: written.startOffset, end: written.endOffset })
  }
  const open = location?.startTag
  const close = location?.endTag
  return {
    name: node.tagName,
    html: node.namespaceURI === HTML_NAMESPACE,
    attrs,
    spans,
    again: [...again],
    scriptAgain: [],
    open: open === undefined ? undefined : { start: open.startOffset, end: open.endOffset },
    close: close === undefined ? undefined : { start: close.startOffset, end: close.endOffset },
    anchor: open === undefined ? undefined : anchorOf(node),
    text: node.tagName === 'script' ? node.childNodes.map((child) => (child.nodeName === '#text' ? (child as ParsedText).value : '')).join('') : undefined
  }
}

function lineStarts (text: string): number[] {
  const starts = [0]
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at)
    if (code === 13 && text.charCodeAt(at + 1) === 10) at += 1
    if (code === 10 || code === 13) starts.push(at + 1)
  }
  return starts
}

/** How many of the ascending `starts` are at or before `offset`, which is the line it is on: found by bisection, so a page with many lines costs a lookup its logarithm, not its length. */
function startsUpTo (starts: number[], offset: number): number {
  let low = 0
  let high = starts.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((starts[middle] as number) <= offset) low = middle + 1
    else high = middle
  }
  return low
}

/** A `<template>` of HTML: what it holds is in a fragment of its own, `content`, and its `childNodes` are empty. */
const isTemplate = (node: ParsedNode): node is ParsedTemplate => 'content' in node

/** Whether a template declares a shadow root: its `shadowrootmode` is `open` or `closed`, the two keywords of the attribute, in any case. */
const declaresShadow = (node: ParsedTemplate): boolean => node.attrs.some((attribute) => attribute.name === 'shadowrootmode' && ['open', 'closed'].includes(attribute.value.toLowerCase()))

/** What a node holds: its children, or for a template the children of its content. */
const childrenOf = (node: ParsedNode): ParsedNode[] => (isTemplate(node) ? node.content.childNodes : 'childNodes' in node ? node.childNodes : [])

/** What the elements of a template's content are held by: whether any template of the chain declares a shadow root. */
interface Holder {
  declared: boolean
}

/** What can stand just before an attribute name in a start tag: a blank, a `/`, or the quote that closed the value before it when no blank separates them. */
const BEFORE_NAME = /[\t\n\f\r /"']/

/** The text with the letters A to Z lowered and no other: how the parser lowers the name of an attribute, so the Kelvin sign (U+212A) stays a letter of its own, where `toLowerCase` makes it a `k`. */
const lowerAscii = (text: string): string => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())

/** How many characters the longest name has whose second copy the reader notes: an `on...=` attribute, or one that moving a script takes off its tag. */
const LONGEST_NOTED = Math.max(LONGEST_EVENT_ATTRIBUTE, ...takenOffScript('classic').map((name) => name.length))

/**
 * The name, in lower case as the parser reads it, that `accepts` and that a start tag writes ending at `end` (where the parser reports the second of a name it has already), or
 * undefined. The name starts after a character that can stand ahead of one, and is looked for only as far back as the longest name `accepts` goes, so a long run of characters is never walked.
 */
function nameEndingAt (source: string, tagStart: number, end: number, accepts: (name: string) => boolean): string | undefined {
  for (let start = end - 1; start > tagStart && end - start <= LONGEST_NOTED; start -= 1) {
    if (!BEFORE_NAME.test(source[start - 1] ?? '')) continue
    const name = lowerAscii(source.slice(start, end))
    if (accepts(name)) return name
  }
  return undefined
}

/** The element of `byStart`, ascending by where its start tag starts, whose start tag holds `offset`. */
function tagHolding (byStart: readonly PageElement[], offset: number): PageElement | undefined {
  let low = 0
  let high = byStart.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (((byStart[middle] as PageElement).open as Span).start <= offset) low = middle + 1
    else high = middle
  }
  const found = byStart[low - 1]
  return found !== undefined && offset < (found.open as Span).end ? found : undefined
}

/**
 * parse5's own tree adapter, with the one function that hands a later `<html>` or `<body>` tag's attributes to the element made first wrapped to note each `on...=` name the
 * element held already: the parser offers it every attribute of the later tag and keeps those the element lacks. `again` holds, by element, the names noted.
 */
function adapterNoting (again: Map<ParsedElement, string[]>): TreeAdapter<DefaultTreeAdapterMap> {
  const held = new WeakMap<ParsedElement, Set<string>>()
  return {
    ...defaultTreeAdapter,
    adoptAttributes (recipient, attributes) {
      let names = held.get(recipient)
      if (names === undefined) {
        names = new Set(recipient.attrs.map((attribute) => attribute.name))
        held.set(recipient, names)
      }
      for (const { name } of attributes) {
        if (!names.has(name)) names.add(name)
        else if (eventOf(name) !== undefined) {
          const noted = again.get(recipient)
          if (noted === undefined) again.set(recipient, [name])
          else if (!noted.includes(name)) noted.push(name)
        }
      }
      defaultTreeAdapter.adoptAttributes(recipient, attributes)
    }
  }
}

/** The text read as a page; `text` has no byte order mark, which a browser takes off before it parses. */
export function readPage (text: string): ReadPage {
  /** Where the parser reports an attribute written again on a start tag: the end of its name. */
  const repeatsAt: number[] = []
  const repeatsLater = new Map<ParsedElement, string[]>()
  const document = parse(text, {
    sourceCodeLocationInfo: true,
    treeAdapter: adapterNoting(repeatsLater),
    onParseError: (error) => { if (error.code === ErrorCodes.duplicateAttribute) repeatsAt.push(error.startOffset) }
  })
  const elements: PageElement[] = []
  const templated: TemplatedElement[] = []
  /** Where each start tag the page writes starts. */
  const written = new Set<number>()
  let firstInBody: number | undefined
  const stack: { node: ParsedNode, holder: Holder | undefined }[] = [{ node: document, holder: undefined }]
  for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
    const { node, holder } = item
    const element = 'tagName' in node ? readElement(node, repeatsLater.get(node) ?? []) : undefined
    const children = childrenOf(node)
    const inside: Holder | undefined = isTemplate(node) && element !== undefined
      ? { declared: (holder?.declared ?? false) || declaresShadow(node) }
      : holder
    for (let at = children.length - 1; at >= 0; at -= 1) stack.push({ node: children[at] as ParsedNode, holder: inside })
    if (element === undefined || !('tagName' in node)) continue
    // The parser makes a formatting element again where it is still open when a paragraph starts, from the same tag, so the copy has its place and its attributes: the source holds the tag once.
    const start = element.open?.start
    if (start !== undefined) {
      if (written.has(start)) continue
      written.add(start)
    }
    if (holder !== undefined) {
      templated.push({ ...element, declared: holder.declared })
      continue
    }
    elements.push(element)
    if (node.tagName === 'body' && node.namespaceURI === HTML_NAMESPACE && firstInBody === undefined) {
      firstInBody = node.childNodes.map((child) => child.sourceCodeLocation?.startOffset).find((offset) => offset !== undefined)
    }
  }
  const byStart = [...elements, ...templated].filter((element) => element.open !== undefined).sort((one, other) => (one.open as Span).start - (other.open as Span).start)
  const taken = takenOffScript('classic')
  for (const offset of repeatsAt) {
    const element = tagHolding(byStart, offset)
    if (element?.open === undefined) continue
    const script = element.html && element.name === 'script'
    const name = nameEndingAt(text, element.open.start, offset, (candidate) => eventOf(candidate) !== undefined || (script && taken.includes(candidate)))
    if (name === undefined || !element.attrs.has(name)) continue
    const noted = eventOf(name) === undefined ? element.scriptAgain : element.again
    if (!noted.includes(name)) noted.push(name)
  }
  const named = (name: string): PageElement | undefined => elements.find((element) => element.html && element.name === name)
  const head = named('head')
  const body = named('body')
  const starts = lineStarts(text)
  return {
    elements,
    templated,
    headEnd: head?.close?.start ?? body?.open?.start ?? firstInBody ?? text.length,
    bodyStart: body?.open?.end ?? firstInBody ?? text.length,
    bodyEnd: body?.close?.start ?? text.length,
    lineAt: (offset) => startsUpTo(starts, offset)
  }
}
