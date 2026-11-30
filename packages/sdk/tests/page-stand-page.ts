// One page of the stand-in browser, and what fits an HTML page for it: the page a case runs its scripts in (`StandPage`), the early file as `fitPage` writes it for a page
// (`written`), and the rows a case hands the file directly. The browser's own pieces, the events, the elements and the document, are in `page-stand.ts`.
import { Script, createContext } from 'node:vm'
import { MARKER } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { earlyFile } from '../src/bundle/page-early.ts'
import { fitPage } from '../src/bundle/page.ts'
import { Stand, StandDocument, StandErrorEvent } from './page-stand.ts'
import type { StandEvent } from './page-stand.ts'

/** The types that an element of the stand has an event handler property for, unless a case takes one away. `focusin` is not one: Chromium and Firefox have no `onfocusin` property. */
export const PROPERTIES: readonly string[] = [
  'click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'keyup', 'mouseover', 'mouseenter', 'focus', 'blur', 'toggle', 'scroll', 'load', 'error', 'abort',
  'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'
]

/** The types the window has an event handler property for, as a page's `<body>` hands them to it. */
export const WINDOW_PROPERTIES: readonly string[] = [
  'load', 'error', 'beforeunload', 'unload', 'resize', 'scroll', 'blur', 'focus', 'hashchange', 'message', 'popstate', 'pagehide', 'pageshow', 'storage', 'online', 'offline'
]

export interface Ran {
  this: unknown
  event: StandEvent
  /** What `event.target` read inside the handler: after the dispatch it is gone for a `load`. */
  target?: unknown
  /** What the function was called with, and the values its parameters held by name, when a case asks to see them (`RECORD_ARGS`). */
  args?: unknown[]
  named?: unknown[]
}

/** What a case may say of an element: its `rel`, the types it has no event handler property for, the types whose property reads another value, by type, whether it was never put in the page, and whether it is the page's body. */
export interface ElementOptions {
  rel?: string
  without?: readonly string[]
  shadowed?: Readonly<Record<string, unknown>>
  /** Made and marked, but in no page: an event at it never passes the document, and a query does not find it. */
  detached?: boolean
  /** The page's `<body>` (the `<frameset>` of a frameset page): `document.body` reads it, and the window's rows are set from it alone. */
  body?: boolean
  /** Put in the page and never told to the observers, as an element of a shadow tree never is: only an event that passes it, or the search of the document, sets its rows. */
  unseen?: boolean
}

/** One page: its document, its window, what each handler recorded in `seen`, and the errors the window was told of. */
export class StandPage {
  readonly document = new StandDocument()
  /** The window: it holds the event handler properties of `<body>` and `<frameset>` (`onload`, `onerror`, `onbeforeunload`), and calls them as a browser does (`windowResult`). */
  readonly window = new Stand(undefined, WINDOW_PROPERTIES, true)
  readonly seen: Ran[] = []
  readonly errors: unknown[] = []
  /** Every `WeakMap` a file run in this page made: a file's own `new WeakMap()` is one of these. */
  readonly weak: WeakMap<object, unknown>[] = []
  private scope: Record<string, unknown> | undefined
  constructor () {
    Object.assign(this.window, { reportError: (error: unknown) => { this.errors.push(error) } })
    this.document.window = this.window
  }
  /**
   * The global scope of the page as a classic script sees it, which `runScript` runs a file in: a name that a script of the page defines goes here (`page.globals.done =
   * ...`), and a bare name in a file or in a row's code reaches it when nothing nearer holds the name.
   */
  get globals (): Record<string, unknown> {
    this.scope ??= createContext({ document: this.document, window: this.window, seen: this.seen, ErrorEvent: StandErrorEvent, WeakMap: this.spied(), Event, MutationObserver: this.document.MutationObserver })
    return this.scope
  }
  /** `WeakMap`, with each one made kept in `weak`. */
  private spied (): new () => WeakMap<object, unknown> {
    const weak = this.weak
    return class Spied extends WeakMap<object, unknown> {
      constructor () {
        super()
        weak.push(this)
      }
    }
  }
  /** An element of this page: `marker` ties it to the rows with that marker, and none leaves it with no `onorivon`. */
  element (marker?: number | string, options: ElementOptions = {}): Stand {
    const element = new Stand(options.detached === true ? undefined : this.document, PROPERTIES.filter((type) => options.without?.includes(type) !== true))
    element.rel = options.rel ?? ''
    for (const [type, value] of Object.entries(options.shadowed ?? {})) element.shadow(type, value)
    if (options.body === true) this.document.body = element
    if (marker === undefined) return options.detached === true ? element : this.unseen(this.document.connect(element), options)
    if (options.detached === true) {
      element.attributes.set(MARKER, String(marker))
      return element
    }
    return this.unseen(this.document.mark(marker, element), options)
  }
  private unseen (element: Stand, options: ElementOptions): Stand {
    if (options.unseen === true) this.document.watch.forget(element)
    return element
  }
  /** The early file for `rows`, run as the browser runs its script tag. */
  runEarly (rows: readonly HandlerRow[]): void { this.runText(earlyFile('index.html', rows)) }
  /** A file as `build` wrote it, run as the body of a function whose parameters are the stand's names; nothing for a page that has no such file. */
  runText (text: string | undefined): void {
    if (text === undefined) return
    this.document.checkpoint()
    new Function('document', 'window', 'seen', 'ErrorEvent', 'WeakMap', 'MutationObserver', text)(this.document, this.window, this.seen, StandErrorEvent, this.spied(), this.document.MutationObserver)
    this.document.drain()
  }
  /**
   * A file as `build` wrote it, run as a browser runs its script tag: at the top level of the page's global scope (`globals`), as a classic script, so that a name the
   * file declares outside its own function would be a name of the page, and what a bare name in the code of a row reaches is what the page's scope holds.
   */
  runScript (text: string | undefined): void {
    if (text === undefined) return
    this.document.checkpoint()
    new Script(text).runInContext(this.globals)
    this.document.drain()
  }
  /**
   * A file a running script put in the page as an inline script, which a browser runs where it is appended, before the script that appended it ends: no observer is told of
   * what the running script changed before it, and no microtask runs behind it.
   */
  nested (text: string | undefined): void {
    if (text === undefined) return
    new Script(text).runInContext(this.globals)
  }
  /**
   * A script of the page, which a case writes as a function: what was added before it is told first, and what it adds is told when it ends, as for a file: by the microtask
   * its first change queued, behind a microtask the script queued before that change (`microtask`) and ahead of one it queued after.
   */
  script (run: () => void): void {
    this.document.checkpoint()
    run()
    this.document.drain()
  }
  /** `parent.append(element)` for an element that is in the page: it is moved, and the observers are told of its removal and then of its addition, in one batch. */
  move (element: Stand, parent: Stand): Stand {
    const from = element.parentNode
    parent.append(element)
    this.document.watch.removed(element, from)
    this.document.watch.added(element)
    return element
  }
  /**
   * `element.remove()`: the element is out of the page, the observers are told of the removal, and a change of its attributes is told to none until it is put in a page again.
   * What it does not model: an engine still tells an observer of a change made to the removed element in the script that removed it (the observer's registration on the page
   * stays on the removed node until the next microtask checkpoint), and the stand does not. A case that changes an element in the script that removes it proves nothing about an
   * engine: change it in a script of its own after the removal, as the cases that read an engine's page do.
   */
  remove (element: Stand): void {
    const from = element.parentNode
    element.leave()
    element.leavePage()
    this.document.watch.removed(element, from)
  }
  /** `queueMicrotask(task)` in a script of the page: `script` runs it when the script ends. */
  microtask (task: () => void): void { this.document.watch.queue(task) }
  /**
   * The browser having read the page to its end: what was added is told, `readystatechange` fires at the document with `readyState` `interactive`, then `DOMContentLoaded`.
   * `late` is the order of Firefox and WebKit: `readystatechange` fires before the observers are told of the last elements (WebKit tells a page with no script of all of
   * its elements in one call at the end), so a listener of it reads the page without what its observers would have set.
   */
  readParsed (options: { late?: boolean } = {}): void {
    if (options.late !== true) this.document.checkpoint()
    this.document.readyState = 'interactive'
    this.document.fire('readystatechange')
    this.document.checkpoint()
    this.document.fire('DOMContentLoaded')
    this.document.drain()
  }
  /** The page loaded, with its images and files: `readyState` reads `complete`, and `readystatechange` fires. */
  loaded (): void {
    this.document.readyState = 'complete'
    this.document.fire('readystatechange')
    this.document.drain()
  }
}

/** What `fitPage` makes of a page's handlers: the text of the early file, the marker each element ended with in the order of the page, and the fitted page. */
export interface Written {
  /** The early file, run in a stand at the place its tag stands. */
  early: string | undefined
  markers: string[]
  text: string
}

/** `html` fitted as `build` fits it. */
export function written (html: string, path = 'index.html'): Written {
  const fitted = fitPage(html, path)
  const files = fitted.files
  return {
    early: files.find((file) => /\.early\./.test(file.path))?.text,
    markers: [...fitted.text.matchAll(new RegExp(`${MARKER}="([^"]*)"`, 'g'))].map((found) => found[1] as string),
    text: fitted.text
  }
}

export const RECORD = 'seen.push({ this: this, event: event, target: event.target })'
/** Records what the function was called with, and the values of the five parameters a window's error handler names. */
export const RECORD_ARGS = 'seen.push({ this: this, event: event, args: Array.prototype.slice.call(arguments), named: [event, source, lineno, colno, error] })'
/** A row of an element, for the marker `marker` (a number a case counts by, written as text). */
export const rowOf = (event: string, code = RECORD, marker: number | string = 1): HandlerRow => ({ marker: String(marker), event, window: false, code })
export const windowRow = (event: string, code = RECORD, marker: number | string = 1): HandlerRow => ({ marker: String(marker), event, window: true, code })
