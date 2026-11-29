// One HTML page made to fit the policy Orivon serves a registered site under: no inline script runs and no `on...=`
// attribute does. Each inline script that runs becomes a file beside the page, each `on...=` attribute is set again as the event handler of its element by an early
// file ahead of the first element that holds one, or ahead of the outermost `<template>` that holds one (which sets each as its first event passes, a copy of a
// template's content included) and, for the window, <html> and <head>, by a file at the end of the body, which also tells the early file the body has been read; and
// the page gets the link a browser follows to the manifest. What cannot move is said, never guessed.
// A pure function of the page's text: the same text gives the same bytes, and a second pass over its own result changes nothing.
import { createHash } from 'node:crypto'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { earlyFile } from './page-early.ts'
import { MARKER, compiles, eventOf, isEarly, isWindowEvent, listenerFile } from './page-handlers.ts'
import type { HandlerRow } from './page-handlers.ts'
import { addressFormOf, baseFolder, fileAddress, folderOf, isManifestLink, leadsTo, leadsToManifest, loadsCode, manifestHref, placeTag, selfInPolicy, stemOf, visitorGaps } from './page-head.ts'
import type { AddressForm } from './page-head.ts'
import { earlyPlaceOf, readPage } from './page-read.ts'
import type { PageElement, ReadPage, Span, TemplatedElement } from './page-read.ts'
import { isDataAddress, isJavascriptAddress, readsCurrentScript, readsImportMeta, scriptAddress, scriptKind } from './page-script.ts'
import { readSrcdoc } from './page-srcdoc.ts'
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
   * The form of the addresses `fitPage` writes of its own, the link to the manifest among them. Left out, the page decides (`addressFormOf`, which holds
   * the table): by what its own scripts and style sheets are. A caller that fits a page at the address of its own file, as the dev proxy does, asks for `relative`.
   */
  form?: AddressForm
  /** Text placed first in `<body>`, exactly as given. */
  firstInBody?: string
  /**
   * The path, from the site's root, of the script `aheadOfCode` loads. A page that loads it already is a problem and is given no text,
   * since placing it again would run it twice; a second pass over a page made with these options is refused for that reason.
   */
  placedScript?: string
  /** Set when the text placed loads a stylesheet and an image that are files of the site: a meta policy that would refuse them is warned of. */
  loadsSheetAndImage?: boolean
}

export interface PageFile {
  /** From the site's root. */
  path: string
  text: string
  /** Set on a file that holds the rows of `on...=` attributes: the early file, and a handlers file that has a row. The handlers file that only tells the early file the body has been read holds none. */
  rows?: true
}

export interface FittedPage {
  text: string
  /** The files the page now refers to, to write beside it. */
  files: PageFile[]
  findings: Finding[]
  /** Set when the page already loads `options.placedScript`: it carries what `options.aheadOfCode` would place. */
  holdsPlaced?: true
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
}

const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
/** Whether a path is a file this module writes beside a page: the one that holds its moved inline scripts, its early file (the handlers of its elements) or its handlers file (those of the window, <html> and <head>, and the event that tells the early file the body has been read). */
export const isFittedFile = (path: string): boolean => /\.(?:inline|handlers|early)\.[0-9a-f]{12}\.js$/.test(path)
const BLANK = /[ \t\n\f\r]/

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

/** An inline script that runs becomes a file in the folder its addresses resolve against, and its tag takes a `src`. */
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
  const name = `${state.stem}.inline.${digest(body)}.js`
  state.files.set(`${folderAt(state, open.start)}${name}`, body)
  const edit = tagOf(state, element)
  for (const attribute of kind === 'classic' ? ['async', 'defer', 'integrity', 'nonce'] : ['integrity', 'nonce']) if (element.attrs.has(attribute)) edit.remove.add(attribute)
  edit.add.push(` src="${fileAddress(name, folderAt(state, open.start), state.form)}"`)
  edit.contentEnd = element.close.start
  if (readsCurrentScript(body)) note(state, open.start, hint(state.path, words.pageCurrentScript(line)))
  if (readsImportMeta(body)) note(state, open.start, hint(state.path, words.pageImportMeta(line)))
}

/** The splices that make one element's start tag what `edit` says: attributes out, others in at the end of the last one, a script's text gone. */
function tagSplices (source: string, element: PageElement, open: Span, edit: TagEdit): Splice[] {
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
  const kept = [...element.spans].filter(([name]) => !edit.remove.has(name)).map(([, span]) => span.end)
  const insertAt = kept.length === 0 ? nameEnd : Math.max(...kept)
  if (edit.add.length > 0) splices.push({ from: insertAt, to: insertAt, text: edit.add.join(''), rank: 4 })
  if (edit.contentEnd !== undefined) splices.push({ from: open.end, to: edit.contentEnd, text: '', rank: 4 })
  return splices
}

/** A file beside the page, named from the page, its kind and the digest of its text, in the folder that the page's relative addresses resolve against at `offset`; `rows` when it holds the rows of attributes. */
function addFile (state: State, kind: 'early' | 'handlers', text: string, offset: number, rows: boolean): { name: string, path: string } {
  const name = `${state.stem}.${kind}.${digest(text)}.js`
  const path = `${folderAt(state, offset)}${name}`
  state.files.set(path, text)
  if (rows) state.rowFiles.add(path)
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
 * The `on...=` attributes of one element taken out of its tag: the rows they become, those for the early file in `early` and the others (the window's, and those
 * of <html> and <head>) in `rows`, and the marker that ties them back to it.
 */
function takeHandlers (state: State, element: PageElement, rows: HandlerRow[], early: HandlerRow[], owners: Map<PageElement, number>): void {
  for (const [name, value] of element.attrs) {
    const event = eventOf(name)
    if (event === undefined || value.trim() === '') continue
    if (!movable(state, element, name, event, value)) continue
    const edit = tagOf(state, element)
    edit.remove.add(name)
    let id = owners.get(element)
    if (id === undefined) {
      id = owners.size + 1
      owners.set(element, id)
      edit.add.push(` ${MARKER}="${String(id)}"`)
    }
    const row = { id, event, window: isWindowEvent(element.name, event), code: value }
    if (isEarly(row, element.name)) early.push(row)
    else rows.push(row)
  }
}

/** The `on...=` attributes of `element`, an element inside a `<template>` that nothing moves, said one warning each. */
function sayTemplateHandlers (state: State, element: TemplatedElement): void {
  for (const [name, value] of element.attrs) {
    if (eventOf(name) === undefined || value.trim() === '') continue
    const at = element.spans.get(name)?.start ?? element.open?.start ?? 0
    const line = state.page.lineAt(at)
    note(state, at, warning(state.path, element.declared ? words.pageShadowHandler(line, element.name, name) : words.pageTemplateHandler(line, element.name, name)))
  }
}

/**
 * The `on...=` attributes of the elements inside `<template>`s, taken as any element's are: a script copies the template's content into the page, the copy carries the
 * marker, and the early file sets the row as the first event of the copy passes. The file's tag stands ahead of the outermost template that holds the element, since a
 * `<script>` written inside a template never runs. Two things are left where they are written and said, one warning each: an attribute in a template that declares a
 * shadow root (no script copies it: the browser makes its content the shadow tree of the element that holds it while the page is read), and one in a template that has
 * no place for a script ahead of it (none was found, since a parser reads a script written right before a template where it reads the template; a place with none would
 * leave the attribute to a warning, never to a guess). The first moved row's place is the file's, the number of rows moved is the hint's.
 */
function takeTemplateHandlers (state: State, rows: HandlerRow[], early: HandlerRow[], owners: Map<PageElement, number>): { at: number | undefined, count: number } {
  let at: number | undefined
  let count = 0
  for (const element of state.page.templated) {
    if (element.open === undefined) continue
    const place = earlyPlaceOf(element)
    if (place === undefined) {
      sayTemplateHandlers(state, element)
      continue
    }
    const taken = early.length
    takeHandlers(state, element, rows, early, owners)
    if (early.length > taken) {
      count += early.length - taken
      at = at === undefined ? place : Math.min(at, place)
    }
  }
  return { at, count }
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
 * What the policy refuses in a frame or an object, one warning each, left where it is written: an `<iframe>` whose page is written in its `srcdoc` and holds a script with
 * its text in it or an `on...=` attribute (that page is under the policy of the page that holds it, and nothing moves what it holds), said at the line of the `srcdoc`; and
 * every `<object>` with a `data` and `<embed>` with a `src` (the policy refuses them all, the site's own files too), said at the line of the tag. The content of a `<template>`
 * is read too: a copy of it holds each as it is written.
 */
function sayFramesAndObjects (state: State): void {
  const blank = (value: string | undefined): boolean => (value ?? '').trim() === ''
  for (const element of [...state.page.elements, ...state.page.templated]) {
    const open = element.open
    if (open === undefined || !element.html) continue
    if (element.name === 'iframe') {
      const srcdoc = element.attrs.get('srcdoc')
      if (srcdoc === undefined) continue
      const holds = readSrcdoc(srcdoc)
      if (!holds.script && !holds.handler) continue
      const at = element.spans.get('srcdoc')?.start ?? open.start
      note(state, at, warning(state.path, words.pageSrcdoc(state.page.lineAt(at), holds.script ? (holds.handler ? 'both' : 'script') : 'handler')))
    } else if (element.name === 'object' && !blank(element.attrs.get('data'))) note(state, open.start, warning(state.path, words.pageObject(state.page.lineAt(open.start))))
    else if (element.name === 'embed' && !blank(element.attrs.get('src'))) note(state, open.start, warning(state.path, words.pageEmbed(state.page.lineAt(open.start))))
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
  const state: State = { source, path, page, folder, stem: stemOf(path), base, baseDir: baseDir ?? folder, editable: baseDir !== undefined, form, tags: new Map(), files: new Map(), rowFiles: new Set(), found: [] }
  if (base?.open !== undefined && baseDir === undefined) note(state, base.open.start, warning(path, words.pageBaseOutside(page.lineAt(base.open.start), base.attrs.get('href') ?? '')))

  /** The rows for the handlers file, and those for the early file. */
  const rows: HandlerRow[] = []
  const early: HandlerRow[] = []
  const owners = new Map<PageElement, number>()
  const policies: PageElement[] = []
  let firstCode: PageElement | undefined
  /** The first element that holds a row for the early file: the file's tag stands ahead of it. */
  let firstEarly: PageElement | undefined
  let existingLink: PageElement | undefined
  /** Where the first script that loads `options.placedScript` starts. */
  let loadsPlacedAt: number | undefined
  for (const element of page.elements) {
    const open = element.open
    if (open === undefined) continue
    if (element.html && element.name === 'script') {
      moveScript(state, element, open)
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
      const taken = early.length
      takeHandlers(state, element, rows, early, owners)
      if (firstEarly === undefined && early.length > taken) firstEarly = element
    }
  }

  /** Where the early file stands for the rows inside templates, and how many there are. */
  let inTemplates: { at: number | undefined, count: number } = { at: undefined, count: 0 }
  if (state.editable) {
    inTemplates = takeTemplateHandlers(state, rows, early, owners)
    saySkippedScripts(state)
    sayFramesAndObjects(state)
  }

  const splices: Splice[] = []
  const place = (offset: number, tag: string, rank: number): void => {
    const placed = placeTag(source, offset, tag)
    splices.push({ from: placed.at, to: placed.at, text: placed.text, rank })
  }
  if (state.editable) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    const earlyAt = firstEarly?.anchor === undefined ? inTemplates.at : Math.min(firstEarly.anchor, inTemplates.at ?? firstEarly.anchor)
    if (earlyAt !== undefined) {
      const file = earlyFile(name, early)
      const written = addFile(state, 'early', file, earlyAt, true)
      place(earlyAt, `<script src="${fileAddress(written.name, folderAt(state, earlyAt), form)}"></script>`, 3)
      note(state, source.length + 1, hint(path, words.pageEarlyMoved(early.length, written.path)))
      if (inTemplates.count > 0) note(state, source.length + 1, hint(path, words.pageTemplateRows(inTemplates.count)))
    }
    // A row that has no place ahead of an element for the early file (an element whose tag the parser made up) is set by the handlers file, as any other. The handlers
    // file also tells the early file the body has been read, so it stands after every element that holds a row, the ones past </body> included.
    const others = earlyAt === undefined ? [...early, ...rows] : rows
    if (others.length > 0 || earlyAt !== undefined) {
      const file = listenerFile(name, others, earlyAt !== undefined)
      const inTemplate = new Set<PageElement>(page.templated)
      const last = [...owners.keys()].some((owner) => !inTemplate.has(owner) && (owner.open?.start ?? 0) >= page.bodyEnd)
      const at = last ? source.length : page.bodyEnd
      const written = addFile(state, 'handlers', file, at, others.length > 0)
      place(at, `<script src="${fileAddress(written.name, folderAt(state, at), form)}"></script>`, 3)
      if (others.length > 0) note(state, source.length + 1, hint(path, words.pageHandlersMoved(others.length, written.path)))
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
    if (existingLink === undefined) {
      const at = Math.max(page.headEnd, base?.open?.end ?? 0)
      place(at, `<link rel="orivon-manifest" href="${manifestHref(folderAt(state, at), form)}">`, 1)
    } else if (existingLink.open !== undefined) {
      const href = existingLink.attrs.get('href') ?? ''
      if (!leadsToManifest(href, folderAt(state, existingLink.open.start))) note(state, existingLink.open.start, warning(path, words.pageManifestLinkElsewhere(page.lineAt(existingLink.open.start), href)))
    }
    if (holdsAlready && loadsPlacedAt !== undefined) note(state, loadsPlacedAt, problem(path, words.pageVisitorTwice(page.lineAt(loadsPlacedAt), options.placedScript ?? '')))
    else if (options.aheadOfCode !== undefined) {
      const at = firstCode?.open?.start ?? page.headEnd
      place(at, typeof options.aheadOfCode === 'string' ? options.aheadOfCode : options.aheadOfCode(folderAt(state, at), form), 0)
    }
    if (options.firstInBody !== undefined && !holdsAlready) splices.push({ from: page.bodyStart, to: page.bodyStart, text: options.firstInBody, rank: 2 })
    for (const [element, edit] of state.tags) if (element.open !== undefined) splices.push(...tagSplices(source, element, element.open, edit))
  }
  return {
    text: bom + applySplices(source, splices),
    files: [...state.files].map(([filePath, fileText]) => ({ path: filePath, text: fileText, ...(state.rowFiles.has(filePath) ? { rows: true as const } : {}) })),
    findings: state.found.sort((left, right) => left.at - right.at).map((one) => one.finding),
    ...(loadsPlacedAt === undefined ? {} : { holdsPlaced: true as const })
  }
}
