// One HTML page made to fit the policy Orivon serves a registered site under: no inline script runs and no `on...=`
// attribute does. Each inline script that runs becomes a file beside the page (those that run one after another and only run expressions, one file: `page-run.ts`), each `on...=` attribute is set again as the event handler of its element by one early file
// in the head (`page-early.ts`), ahead of the first script of the page's own in the head or of the first element of the head that holds a row, whichever stands first, and
// else at the end of the head, behind the tags placed for the visitor page, and nothing is written into the body; and the page gets the link a browser follows to the
// manifest. What cannot move is said, never guessed.
// A pure function of the page's text: the same text gives the same bytes, and a second pass over its own result changes nothing.
import { createHash } from 'node:crypto'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import type { LateHandler, RepeatedHandler } from '../words.ts'
import { movedDataFrame } from './page-data-frame.ts'
import { earlyFile } from './page-early.ts'
import { readFrame, readFrameText, refusedObject } from './page-frame.ts'
import { MARKER, compiles, eventOf, isWindowEvent, lateHandlers, markerOf, repeatedHandlers } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'
import { addressFormOf, baseFolder, fileAddress, folderOf, isManifestLink, leadsTo, leadsToManifest, loadsCode, manifestHref, placeTag, selfInPolicy, stemOf, visitorGaps } from './page-head.ts'
import type { AddressForm } from './page-head.ts'
import { readPage } from './page-read.ts'
import type { PageElement, ReadPage, Span, TemplatedElement } from './page-read.ts'
import { scriptFiles } from './page-run.ts'
import type { MovedScript } from './page-run.ts'
import { isDataAddress, isJavascriptAddress, readsCurrentScript, readsImportMeta, repeatedOnScript, scriptAddress, scriptKind, takenOffScript } from './page-script.ts'
import { applySplices } from './page-splice.ts'
import type { Splice } from './page-splice.ts'

export interface PageOptions {
  /**
   * Text placed ahead of the first thing that runs or loads code: the first script, stylesheet, style or preload of one; else before
   * `</head>`. It goes where the link to the manifest goes, on a line of its own when the page is written on several lines. A function is
   * given the folder, from the site's root, that the page's relative addresses resolve against at that place, a `<base>` included, and the form
   * the page's addresses of the SDK's own take.
   */
  aheadOfCode?: string | ((folder: string, form: AddressForm) => string)
  /**
   * Set when the text placed ahead of code can hold the page, which then reads nothing after it, as the visitor page holds a site in Orivon
   * until its grant: the link to the manifest, by which Orivon finds what to grant, is placed just ahead of that text where it would stand
   * behind it, and also where the page's own link stands behind it.
   */
  linkFirst?: boolean
  /**
   * The form of the addresses `fitPage` writes of its own, the link to the manifest among them. Left out, the page decides (`addressFormOf`, which holds
   * the table): by what its own scripts and style sheets are. A caller that fits a page at the address of its own file, as the dev proxy does, asks for `relative`.
   */
  form?: AddressForm
  /**
   * Text placed first in `<body>`, as given but for the white space at its two ends: a text node of the SDK's before the page's own first node in `<body>` is one a framework
   * that hydrates `<body>` (React in a Next.js page) does not expect, and it draws the whole document again.
   */
  firstInBody?: string
  /**
   * The path, from the site's root, of the script `aheadOfCode` loads. A page that loads it already is a problem and is given no text,
   * since placing it again would run it twice; a second pass over a page made with these options is refused for that reason.
   */
  placedScript?: string
  /** Set when the text placed loads a stylesheet and an image that are files of the site: a meta policy that would refuse them is warned of. */
  loadsSheetAndImage?: boolean
  /** Set by a caller that says what the text holds as it is written: a frame whose page is in a `data:` address is then left, and said. */
  keepDataFrames?: boolean
}

export interface PageFile {
  /** From the site's root. */
  path: string
  text: string
  /** Set on a file that holds the rows of `on...=` attributes: the early file. */
  rows?: true
}

export interface FittedPage {
  text: string
  /** The files the page now refers to, to write beside it. */
  files: PageFile[]
  findings: Finding[]
  /** Set when the page already loads `options.placedScript`: it carries what `options.aheadOfCode` would place. */
  holdsPlaced?: true
  /** Set when the page is left as written because its `<base>` leads outside the site: nothing could be moved, and what moving says of a page it fits is not said. */
  asWritten?: true
}

/** The attributes of each element that a browser follows as an address, and so may run when it is a `javascript:` one. */
const ADDRESS_ATTRIBUTES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['href', new Set(['a', 'area'])], ['xlink:href', new Set(['a'])], ['action', new Set(['form'])], ['formaction', new Set(['button', 'input'])],
  ['src', new Set(['iframe', 'frame', 'embed'])], ['data', new Set(['object'])]
])

interface TagEdit {
  remove: Set<string>
  add: string[]
  /** For a script: where its text ends, which goes with the text itself. */
  contentEnd?: number
  /** For a frame: attributes written straight after the tag's name, ahead of any the page wrote, so a browser reads these. */
  first?: string
  /** For a script that is one of a run and not its first: the whole element goes, its text being in the file of the first. */
  dropped?: true
}

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
/** Whether a path is a file this module writes for the inline scripts it moves: `inline.<12 hex>.js`, or `frame.<12 hex>.js` for one of a frame's page,, named by its text, in the folder its page's addresses resolve against. */
export const isInlineFile = (path: string): boolean => /(?:^|\/)(?:inline|frame)\.[0-9a-f]{12}\.js$/.test(path)
/** Whether a path is a file this module writes for a page: one that holds moved inline scripts, or its early file (the handlers of its elements, the window and <html> included). */
export const isFittedFile = (path: string): boolean => isInlineFile(path) || /\.early\.[0-9a-f]{12}\.js$/.test(path)
const BLANK = /[ \t\n\f\r]/
/** The white space of HTML at either end of a text. */
const BLANKS_AT_ENDS = /^[ \t\n\f\r]+|[ \t\n\f\r]+$/g

interface State {
  source: string
  path: string
  page: ReadPage
  /** The folder the page's own relative addresses resolve against. */
  folder: string
  stem: string
  /** The `<base>` that applies, and the folder it resolves to; none when the page has none. */
  base: PageElement | undefined
  baseDir: string
  /** False when the page's `<base>` leads outside the site: nothing can then be moved, and the page is left as it is. */
  editable: boolean
  /** The form of the addresses written of the SDK's own: the link to the manifest, the visitor page's tags and the files put beside the page. */
  form: AddressForm
  tags: Map<PageElement, TagEdit>
  /** The frames whose page moved from a `data:` address to `srcdoc`, with the page each now holds. */
  frames: Map<PageElement, string>
  /** The scripts of the page that move to a file, in the order of the page: `placeScripts` puts them in files once the page is read. */
  moved: MovedScript[]
  files: Map<string, string>
  /** The paths in `files` that hold the rows of `on...=` attributes, as the code that wrote them says. */
  rowFiles: Set<string>
  found: { at: number, finding: Finding }[]
}

/** The folder a relative address written at `offset` resolves against: a `<base>` applies to what follows it. */
function folderAt (state: State, offset: number): string {
  const start = state.base?.open?.start
  return start !== undefined && offset > start ? state.baseDir : state.folder
}

function tagOf (state: State, element: PageElement): TagEdit {
  let edit = state.tags.get(element)
  if (edit === undefined) {
    edit = { remove: new Set(), add: [] }
    state.tags.set(element, edit)
  }
  return edit
}

function note (state: State, at: number, finding: Finding): void {
  state.found.push({ at, finding })
}

/**
 * An inline script that runs is taken to be moved into a file (`placeScripts`). One whose tag writes more than once an attribute the move takes
 * off (`takenOffScript`) stays as written and is said: a browser keeps the first copy, so a move that took it off would leave the next to be read on the moved tag.
 */
function moveScript (state: State, element: PageElement, open: Span): void {
  if (element.attrs.has('src')) return
  const kind = scriptKind(element.attrs)
  const line = state.page.lineAt(open.start)
  if (kind === 'importmap') note(state, open.start, warning(state.path, words.pageImportMap(line)))
  else if (kind === 'speculationrules') note(state, open.start, warning(state.path, words.pageSpeculationRules(line)))
  if (kind !== 'classic' && kind !== 'module') return
  if (element.close === undefined) {
    note(state, open.start, warning(state.path, words.pageUnclosedScript(line)))
    return
  }
  const body = state.source.slice(open.end, element.close.start)
  if (!state.editable || body.trim() === '') return
  const repeated = repeatedOnScript(element, kind)
  if (repeated.length > 0) {
    note(state, open.start, warning(state.path, words.pageRepeatedScriptAttributes(line, repeated)))
    return
  }
  state.moved.push({ element, open, close: element.close, body, kind })
  if (readsCurrentScript(body)) note(state, open.start, hint(state.path, words.pageCurrentScript(line)))
  if (readsImportMeta(body)) note(state, open.start, hint(state.path, words.pageImportMeta(line)))
}

/**
 * The scripts `moveScript` took, put in files in the folder their addresses resolve against, named by the text of the file: the first script of each file takes a `src` and
 * loses its text, and a script after it in the same file is gone from the page.
 */
function placeScripts (state: State): void {
  for (const file of scriptFiles(state.source, state.page.elements, state.moved)) {
    const [first, ...later] = file.members
    if (first === undefined) continue
    const folder = folderAt(state, first.open.start)
    const name = `inline.${digest(file.text)}.js`
    state.files.set(`${folder}${name}`, file.text)
    const edit = tagOf(state, first.element)
    for (const attribute of takenOffScript(first.kind)) if (first.element.attrs.has(attribute)) edit.remove.add(attribute)
    // The attribute that names the file stands before any the page's handlers add to the tag.
    edit.add.unshift(` src="${fileAddress(name, folder, state.form)}"`)
    edit.contentEnd = first.close.start
    for (const script of later) tagOf(state, script.element).dropped = true
  }
}

/** The splices that make one element's start tag what `edit` says: attributes out, others in at the end of the last one, a script's text gone. */
function tagSplices (source: string, element: PageElement, open: Span, edit: TagEdit): Splice[] {
  if (edit.dropped === true) return element.close === undefined ? [] : [{ from: open.start, to: element.close.end, text: '', rank: 4 }]
  const nameEnd = open.start + 1 + element.name.length
  const splices: Splice[] = []
  for (const name of edit.remove) {
    const span = element.spans.get(name)
    if (span === undefined) continue
    let from = span.start
    while (from > nameEnd && BLANK.test(source[from - 1] ?? '')) from -= 1
    const next = source[span.end]
    // Taking the blanks before an attribute must not glue the one after it to the tag name or to the attribute before.
    const separate = from < span.start && next !== undefined && !BLANK.test(next) && next !== '>' && next !== '/'
    splices.push({ from, to: span.end, text: separate ? ' ' : '', rank: 4 })
  }
  if (edit.first !== undefined) splices.push({ from: nameEnd, to: nameEnd, text: edit.first, rank: 3 })
  const kept = [...element.spans].filter(([name]) => !edit.remove.has(name)).map(([, span]) => span.end)
  const insertAt = kept.length === 0 ? nameEnd : Math.max(...kept)
  if (edit.add.length > 0) splices.push({ from: insertAt, to: insertAt, text: edit.add.join(''), rank: 4 })
  if (edit.contentEnd !== undefined) splices.push({ from: open.end, to: edit.contentEnd, text: '', rank: 4 })
  return splices
}

/** The frames whose page is written in a `data:` address and holds scripts, given that page in `srcdoc` with the scripts in files (`page-data-frame.ts`). */
function moveDataFrames (state: State): void {
  for (const element of state.page.elements) {
    const open = element.open
    if (open === undefined || !element.html || element.name !== 'iframe') continue
    const folder = folderAt(state, open.start)
    const moved = movedDataFrame(element, (name) => fileAddress(name, folder, state.form))
    if (moved === undefined) continue
    for (const [name, text] of moved.files) state.files.set(`${folder}${name}`, text)
    const edit = tagOf(state, element)
    for (const attribute of moved.remove) if (element.attrs.has(attribute)) edit.remove.add(attribute)
    edit.first = moved.first
    state.frames.set(element, moved.page)
    note(state, open.start, hint(state.path, words.pageFrameMoved(state.page.lineAt(open.start), moved.files.size)))
  }
}

/** The early file beside the page, named from the page and the digest of its text, in the folder that the page's relative addresses resolve against at `offset`; it holds rows. */
function addEarly (state: State, text: string, offset: number): { name: string, path: string } {
  const name = `${state.stem}.early.${digest(text)}.js`
  const path = `${folderAt(state, offset)}${name}`
  state.files.set(path, text)
  state.rowFiles.add(path)
  return { name, path }
}

/**
 * Whether the code of an attribute can be moved into a file. A value a browser cannot compile as the body of a function (`compiles`) is no handler of any browser, and in a file
 * it would stop every other row of the page, or run when the file loads if it is written to close the function it stands in: it stays where it is written and is said, at its line.
 */
function movable (state: State, element: PageElement, name: string, event: string, value: string): boolean {
  if (compiles({ event, window: isWindowEvent(element.name, event), code: value })) return true
  const at = element.spans.get(name)?.start ?? element.open?.start ?? 0
  note(state, at, warning(state.path, words.pageHandlerNotCode(state.page.lineAt(at), element.name, name)))
  return false
}

/**
 * The `on...=` attributes of one element taken out of its tag: the rows they become, held once under the element's marker (`markerOf`), which replaces an `onorivon` the
 * element carried already, and how many attributes were taken. Elements that held the very same attributes carry the same marker and share their rows. The marker is no event
 * (`eventOf`), so one an element carries and no row stands beside is left as written, and a page fitted again has nothing to take. An attribute the page's text gives no place
 * (`lateHandlers`) is never taken: nothing could remove it from its tag, and neither is one the page writes more than once for the element (`repeatedHandlers`): a browser keeps the
 * first and drops the rest, so taking the first out of its tag would leave the text of the next to be read as the attribute.
 */
function takeHandlers (state: State, element: PageElement, rows: Map<string, HandlerRow[]>): number {
  const taken: { name: string, event: string, window: boolean, code: string }[] = []
  const left = [...lateHandlers(element), ...repeatedHandlers(element)]
  for (const [name, value] of element.attrs) {
    const event = eventOf(name)
    if (event === undefined || value.trim() === '' || left.includes(name)) continue
    if (movable(state, element, name, event, value)) taken.push({ name, event, window: isWindowEvent(element.name, event), code: value })
  }
  if (taken.length === 0) return 0
  const marker = markerOf(taken)
  const edit = tagOf(state, element)
  for (const one of taken) edit.remove.add(one.name)
  if (element.attrs.has(MARKER)) edit.remove.add(MARKER)
  edit.add.push(` ${MARKER}="${marker}"`)
  if (!rows.has(marker)) rows.set(marker, taken.map((one) => ({ marker, event: one.event, window: one.window, code: one.code })))
  return taken.length
}

/** The `on...=` attributes of `element`, an element inside a `<template>` that declares a shadow root, said one warning each: no script copies that template. */
function sayShadowHandlers (state: State, element: TemplatedElement): void {
  for (const [name, value] of element.attrs) {
    if (eventOf(name) === undefined || value.trim() === '') continue
    const at = element.spans.get(name)?.start ?? element.open?.start ?? 0
    note(state, at, warning(state.path, words.pageShadowHandler(state.page.lineAt(at), element.name, name)))
  }
}

/**
 * The `on...=` attributes of the elements inside `<template>`s, taken as any element's are: a script copies the template's content into the page, the copy carries the
 * marker, and the file sets the row as the copy is put in the page or at its first event. One in a template that declares a shadow root is left where it is written and said,
 * one warning each: no script copies that template, the browser makes its content the shadow tree of the element that holds it while the page is read. The result is how many
 * attributes were moved.
 */
function takeTemplateHandlers (state: State, rows: Map<string, HandlerRow[]>): number {
  let count = 0
  for (const element of state.page.templated) {
    if (element.open === undefined) continue
    if (element.declared) sayShadowHandlers(state, element)
    else count += takeHandlers(state, element, rows)
  }
  return count
}

/**
 * The scripts that no move reaches and the policy refuses, one warning each, left where they are: the text of a script of an inline `<svg>` (only a script of HTML is
 * moved), a script with text inside a `<template>` (a script that copies the template makes a copy that runs it), and a script whose address is a `data:` one (the
 * policy lets in the site's own files only). An `<svg>` script names its file in `href`, which wins over `xlink:href` as in SVG 2. What no browser runs (a block of data,
 * an import map, text under a `src`) is not said, and an import map has a rule of its own.
 */
function saySkippedScripts (state: State): void {
  const say = (element: PageElement, templated: boolean): void => {
    const open = element.open
    if (open === undefined || element.name !== 'script') return
    const kind = scriptKind(element.attrs)
    if (kind !== 'classic' && kind !== 'module') return
    const line = state.page.lineAt(open.start)
    const { attribute, address } = scriptAddress(element)
    if (address !== undefined) {
      if (isDataAddress(address)) note(state, open.start, warning(state.path, words.pageDataScript(line, attribute)))
    } else if ((element.text ?? '').trim() !== '') {
      if (templated) note(state, open.start, warning(state.path, words.pageTemplateScript(line, element.html ? 'src' : 'href')))
      else if (!element.html) note(state, open.start, warning(state.path, words.pageSvgScript(line)))
    }
  }
  for (const element of state.page.elements) say(element, false)
  for (const element of state.page.templated) say(element, true)
}

/**
 * What the policy refuses in a frame or an object, one warning each, left where it is written: an `<iframe>` whose page is written in the page that holds it, in its `srcdoc` or in a
 * `data:` address of its `src`, and holds something the policy refuses (that page is under the policy of the page that holds it, and nothing moves what it holds), said at the line of
 * that attribute; and every `<object>` with a `data` and `<embed>` with a `src` (the policy refuses them all, the site's own files too), said at the line of the tag. The content of
 * a `<template>` is read too: a copy of it holds each as it is written.
 */
function sayFramesAndObjects (state: State): void {
  for (const element of [...state.page.elements, ...state.page.templated]) {
    const open = element.open
    if (open === undefined || !element.html) continue
    if (element.name === 'iframe') {
      const moved = state.frames.get(element)
      const read = moved === undefined ? readFrame(element) : readFrameText(element, 'data', moved)
      if (read === undefined) continue
      const at = element.spans.get(read.where === 'srcdoc' ? 'srcdoc' : 'src')?.start ?? open.start
      note(state, at, warning(state.path, words.pageFrame(state.page.lineAt(at), read.where, read.things, read.inside)))
    } else {
      const refused = refusedObject(element)
      if (refused !== undefined) note(state, open.start, warning(state.path, (refused === 'object' ? words.pageObject : words.pageEmbed)(state.page.lineAt(open.start))))
    }
  }
}

/**
 * `text`, the page at `path` from the site's root, made to fit; the files that go beside it, each with its path from the
 * site's root; and what could not be made to fit. Every change is a splice where the parser said the thing is written.
 */
export function fitPage (text: string, path: string, options: PageOptions = {}): FittedPage {
  const bom = text.startsWith('﻿') ? '﻿' : ''
  const source = text.slice(bom.length)
  const page = readPage(source)
  const folder = folderOf(path)
  const base = page.elements.find((element) => element.html && element.name === 'base' && element.attrs.has('href'))
  const baseDir = base === undefined ? folder : baseFolder(base.attrs.get('href') ?? '', folder)
  const form = options.form ?? addressFormOf(page.elements, source, base, baseDir)
  const state: State = { source, path, page, folder, stem: stemOf(path), base, baseDir: baseDir ?? folder, editable: baseDir !== undefined, form, tags: new Map(), frames: new Map(), moved: [], files: new Map(), rowFiles: new Set(), found: [] }
  if (base?.open !== undefined && baseDir === undefined) note(state, base.open.start, warning(path, words.pageBaseOutside(page.lineAt(base.open.start), base.attrs.get('href') ?? '')))

  /** The rows of the early file, by marker, and how many attributes they were taken from. */
  const rows = new Map<string, HandlerRow[]>()
  let moved = 0
  const policies: PageElement[] = []
  let firstCode: PageElement | undefined
  /** The first element of the head that holds a row: the file's tag stands ahead of it, since an element of the head can fire an event (a preload link's `load`) before a tag behind it has run. */
  let firstInHead: PageElement | undefined
  /**
   * The first script of the page's own in the head that a browser runs: the file's tag stands ahead of it, so that the file's observer is made before any observer of the page
   * (observers are told in the order they were made) and its listener of `readystatechange` runs before the page's. The tags placed for the visitor page are not the page's own.
   */
  let firstScriptInHead: PageElement | undefined
  const inHead = (element: PageElement): boolean => element.name !== 'html' && element.name !== 'head' && (element.open?.start ?? Infinity) < page.headEnd
  let existingLink: PageElement | undefined
  /** Where the first script that loads `options.placedScript` starts. */
  let loadsPlacedAt: number | undefined
  /** The `on...=` attributes the page's text gives no place, in document order: said once, never moved. The `<body>` or `<html>` the parser made of no tag of its own holds them too. */
  const late: LateHandler[] = []
  /** The `on...=` attributes the page writes more than once for an element, with where the first is written: said once, never moved. */
  const again: (RepeatedHandler & { at: number })[] = []
  const noteRepeated = (element: PageElement): void => {
    for (const attribute of repeatedHandlers(element)) {
      const at = element.spans.get(attribute)?.start ?? 0
      again.push({ element: element.name, attribute, line: page.lineAt(at), at })
    }
  }
  for (const element of page.elements) {
    if (state.editable) for (const attribute of lateHandlers(element)) late.push({ element: element.name, attribute })
    if (state.editable) noteRepeated(element)
    const open = element.open
    if (open === undefined) continue
    if (element.html && element.name === 'script') {
      moveScript(state, element, open)
      if (firstScriptInHead === undefined && inHead(element) && ['classic', 'module'].includes(scriptKind(element.attrs))) firstScriptInHead = element
      const source = element.attrs.get('src')
      if (source !== undefined && options.placedScript !== undefined && leadsTo(source, folderAt(state, open.start), options.placedScript)) loadsPlacedAt ??= open.start
    }
    if (element.html && element.name === 'meta' && (element.attrs.get('http-equiv') ?? '').toLowerCase() === 'content-security-policy') policies.push(element)
    if (isManifestLink(element)) existingLink ??= element
    if (loadsCode(element)) firstCode ??= element
    for (const [name, value] of element.attrs) {
      if (ADDRESS_ATTRIBUTES.get(name)?.has(element.name) === true && isJavascriptAddress(value)) note(state, open.start, warning(path, words.pageJavascriptAddress(page.lineAt(open.start), element.name, name)))
    }
    if (state.editable) {
      const taken = takeHandlers(state, element, rows)
      moved += taken
      if (taken > 0 && firstInHead === undefined && inHead(element)) firstInHead = element
    }
  }

  placeScripts(state)
  /** How many of the attributes moved were inside a `<template>`. */
  let inTemplates = 0
  if (state.editable) {
    inTemplates = takeTemplateHandlers(state, rows)
    moved += inTemplates
    for (const element of page.templated) if (!element.declared) noteRepeated(element)
    saySkippedScripts(state)
    if (options.keepDataFrames !== true) moveDataFrames(state)
    sayFramesAndObjects(state)
  }

  const splices: Splice[] = []
  const place = (offset: number, tag: string, rank: number): void => {
    const placed = placeTag(source, offset, tag)
    splices.push({ from: placed.at, to: placed.at, text: placed.text, rank })
  }
  if (state.editable) {
    if (late.length > 0) note(state, source.length, warning(path, words.pageLateHandlers(late)))
    if (again.length > 0) note(state, source.length, warning(path, words.pageRepeatedHandlers(again.sort((one, other) => one.at - other.at))))
    if (moved > 0) {
      const earlyAt = Math.min(firstScriptInHead?.anchor ?? page.headEnd, firstInHead?.anchor ?? page.headEnd, page.headEnd)
      const written = addEarly(state, earlyFile(path.slice(path.lastIndexOf('/') + 1), [...rows.values()].flat()), earlyAt)
      place(earlyAt, `<script src="${fileAddress(written.name, folderAt(state, earlyAt), form)}"></script>`, 3)
      note(state, source.length + 1, hint(path, words.pageEarlyMoved(moved, written.path)))
      if (inTemplates > 0) note(state, source.length + 1, hint(path, words.pageTemplateRows(inTemplates)))
    }
    // The text placed ahead of the code is a script of the site, as a moved script is, and the policy must let the site's own scripts in.
    const holdsAlready = loadsPlacedAt !== undefined && options.aheadOfCode !== undefined
    const placesAhead = options.aheadOfCode !== undefined && !holdsAlready
    if (state.files.size > 0 || placesAhead) {
      for (const policy of policies) {
        const edit = selfInPolicy(source, policy)
        const at = policy.open?.start ?? 0
        const line = page.lineAt(at)
        if (edit.kind === 'patch') {
          splices.push({ from: edit.at, to: edit.at, text: edit.text, rank: 4 })
          note(state, at, hint(path, words.pageMetaPolicyPatched(line)))
        } else if (edit.kind === 'strict-dynamic') note(state, at, warning(path, words.pageMetaPolicyStrictDynamic(line)))
        else if (edit.kind === 'unpatched') note(state, at, warning(path, words.pageMetaPolicyUnpatched(line)))
      }
    }
    if (placesAhead && options.loadsSheetAndImage === true) {
      for (const policy of policies) {
        const gaps = visitorGaps(policy)
        const at = policy.open?.start ?? 0
        if (gaps.directives.length > 0) note(state, at, warning(path, words.pageMetaPolicyVisitor(page.lineAt(at), gaps.directives, gaps.shows)))
      }
    }
    const aheadAt = firstCode?.open?.start ?? page.headEnd
    const linkFirst = placesAhead && options.linkFirst === true
    /** The page's own link, where it stands behind the text that can hold the page: it is never read there, so one goes ahead of that text too. */
    const ownBehind = linkFirst && existingLink?.open !== undefined && existingLink.open.start > aheadAt
    if (existingLink === undefined || ownBehind) {
      const end = Math.max(page.headEnd, base?.open?.end ?? 0)
      const at = linkFirst ? Math.min(end, aheadAt) : end
      // Where the link and the text ahead of code fall at one place, the link goes first.
      place(at, `<link rel="orivon-manifest" href="${manifestHref(folderAt(state, at), form)}">`, linkFirst ? -1 : 1)
    } else if (existingLink.open !== undefined) {
      const href = existingLink.attrs.get('href') ?? ''
      if (!leadsToManifest(href, folderAt(state, existingLink.open.start))) note(state, existingLink.open.start, warning(path, words.pageManifestLinkElsewhere(page.lineAt(existingLink.open.start), href)))
    }
    if (holdsAlready && loadsPlacedAt !== undefined) note(state, loadsPlacedAt, problem(path, words.pageVisitorTwice(page.lineAt(loadsPlacedAt), options.placedScript ?? '')))
    else if (options.aheadOfCode !== undefined) {
      place(aheadAt, typeof options.aheadOfCode === 'string' ? options.aheadOfCode : options.aheadOfCode(folderAt(state, aheadAt), form), 0)
    }
    if (options.firstInBody !== undefined && !holdsAlready) splices.push({ from: page.bodyStart, to: page.bodyStart, text: options.firstInBody.replace(BLANKS_AT_ENDS, ''), rank: 2 })
    for (const [element, edit] of state.tags) if (element.open !== undefined) splices.push(...tagSplices(source, element, element.open, edit))
  }
  return {
    text: bom + applySplices(source, splices),
    files: [...state.files].map(([filePath, fileText]) => ({ path: filePath, text: fileText, ...(state.rowFiles.has(filePath) ? { rows: true as const } : {}) })),
    findings: state.found.sort((left, right) => left.at - right.at).map((one) => one.finding),
    ...(loadsPlacedAt === undefined ? {} : { holdsPlaced: true as const }),
    ...(state.editable ? {} : { asWritten: true as const })
  }
}
