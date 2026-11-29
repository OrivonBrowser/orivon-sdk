// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, the order a browser dispatches in, and the event handler property an element has for an event (`onclick`),
// which a browser treats as one listener of its own. What it models was measured in Chromium (`page-stand.test.ts` holds each fact):
//   - the document's capture listeners run before the element's own, and the element's listeners are read after them, so a function assigned to its handler
//     property, or a listener added to it, inside a capture listener is run for that same event;
//   - once an event has been dispatched, a `load` event's `target` reads null; an `error` event's does not;
//   - an event goes from its target up through the elements that hold it unless it is one of those that stay at their target (the load and the error of an
//     element, the media events, a focus), and an element that is not in the page passes no event to the document.
import { Script, createContext } from 'node:vm'
import { MARKER, listenerFile } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'
import { earlyFile } from '../src/bundle/page-early.ts'
import { fitPage } from '../src/bundle/page.ts'

export type Listener = (this: Stand, event: StandEvent) => unknown

/** The events that stay at their target: no element that holds it hears it, and no listener of the document in the bubble phase. A browser sends every other up. */
const FLAT = new Set([
  'load', 'error', 'abort', 'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play',
  'playing', 'waiting', 'ended', 'focus', 'blur', 'mouseenter', 'mouseleave', 'scroll', 'toggle'
])

/** An event as a browser makes it, as far as the files look at it. */
export class StandEvent {
  defaultPrevented = false
  target: Stand | null = null
  readonly type: string
  /** Whether it goes up from its target to the elements that hold it. */
  readonly bubbles: boolean
  constructor (type: string) {
    this.type = type
    this.bubbles = !FLAT.has(type)
  }
  preventDefault (): void { this.defaultPrevented = true }
}

/** The event a script's error is: a window's `error` handler is called with these five values, and cancels by returning true. */
export class StandErrorEvent extends StandEvent {
  readonly message: string
  readonly filename: string
  readonly lineno: number
  readonly colno: number
  readonly error: unknown
  constructor (message = 'it broke', filename = 'app.js', lineno = 3, colno = 7, error: unknown = new Error('it broke')) {
    super('error')
    this.message = message
    this.filename = filename
    this.lineno = lineno
    this.colno = colno
    this.error = error
  }
}

/** The event before a page is left: its returnValue is a string, as a plain event's is not, and a string that is not empty asks the person. */
export class StandBeforeUnload extends StandEvent {
  returnValue = ''
  constructor () { super('beforeunload') }
}

/** What a browser keeps of one listener: the function it runs, and whether the element still holds it. */
interface Slot {
  call: Listener
  removed: boolean
}

/** The types that an element of the stand has an event handler property for, unless a case takes one away. `focusin` is not one: Chromium and Firefox have no `onfocusin` property. */
const PROPERTIES: readonly string[] = [
  'click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'keyup', 'mouseover', 'mouseenter', 'focus', 'blur', 'toggle', 'scroll', 'load', 'error', 'abort',
  'loadstart', 'suspend', 'emptied', 'stalled', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'durationchange', 'play', 'playing', 'waiting', 'ended'
]

/** An element, or the window: the listeners it holds by type, the attributes it carries, a `rel` for a link, and an `on...` property for each type it has one. */
export class Stand {
  rel = ''
  readonly attributes = new Map<string, string>()
  /** The types a script assigned to an `on...` property that reads another value (see `shadow`): the assignment went nowhere. */
  readonly stray: string[] = []
  /** The element that holds this one, or the document when it is at the top; none until it is put in a page or inside an element. */
  parentNode: Stand | StandDocument | null = null
  private document: StandDocument | undefined
  private readonly properties: readonly string[]
  private readonly listeners = new Map<string, Slot[]>()
  private readonly handlers = new Map<string, { call: Listener, slot: Slot }>()
  constructor (document?: StandDocument, properties: readonly string[] = []) {
    this.document = document
    this.properties = properties
    for (const type of properties) {
      Object.defineProperty(this, `on${type}`, { configurable: true, get: () => this.handlers.get(type)?.call ?? null, set: (value: unknown) => { this.assign(type, value) } })
    }
  }
  /** Puts `child` last inside this element: it is in the page when this element is. */
  append (child: Stand): Stand {
    child.parentNode = this
    if (this.document !== undefined) this.document.connect(child)
    return child
  }
  /** `cloneNode(true)`: a new element with the attributes of this one and nothing it was given (no listener, no handler property), in no page until it is put in one. */
  clone (): Stand {
    const copy = new Stand(undefined, this.properties)
    copy.rel = this.rel
    for (const [name, value] of this.attributes) copy.attributes.set(name, value)
    return copy
  }
  /** What `StandDocument.connect` does to the element: its events pass the document from now on. */
  joinPage (document: StandDocument): void {
    this.document = document
    this.parentNode ??= document
  }
  hasAttribute (name: string): boolean { return this.attributes.has(name) }
  getAttribute (name: string): string | null { return this.attributes.get(name) ?? null }
  /** A property `on<type>` that reads `value`, as a form's does when it holds a control of that name: it is no handler and an assignment to it holds nothing. */
  shadow (type: string, value: unknown): void {
    Object.defineProperty(this, `on${type}`, { configurable: true, get: () => value, set: () => { this.stray.push(type) } })
  }
  addEventListener (type: string, listener: Listener): void { this.add(type, { call: listener, removed: false }) }
  private add (type: string, slot: Slot): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], slot]) }
  /**
   * The event handler property as a browser keeps it: the first function that is set adds a listener at the end of the list, a later function replaces the first
   * where it stands, and a value that is no function removes the listener. The function is called with the element as `this`; returning false cancels.
   */
  private assign (type: string, value: unknown): void {
    const held = this.handlers.get(type)
    if (typeof value !== 'function') {
      if (held === undefined) return
      held.slot.removed = true
      this.listeners.set(type, (this.listeners.get(type) ?? []).filter((slot) => slot !== held.slot))
      this.handlers.delete(type)
      return
    }
    if (held !== undefined) {
      held.call = value as Listener
      return
    }
    const slot: Slot = { removed: false, call: () => undefined }
    const entry = { call: value as Listener, slot }
    slot.call = function (this: Stand, event: StandEvent) { if (entry.call.call(this, event) === false) event.preventDefault() }
    this.handlers.set(type, entry)
    this.add(type, slot)
  }
  /**
   * The browser dispatching an event of `type` at this element: the document's capture listeners first, then the listeners of the element and, for an event that
   * goes up, of each element that holds it, each read when the event gets there, and last the document's listeners of the bubble phase. An element that is not in the
   * page passes nothing to the document. When the dispatch is done a `load` event has no target any more, as in Chromium; an `error` event keeps it.
   */
  dispatch (type: string, event: StandEvent = new StandEvent(type)): StandEvent {
    event.target = this
    this.document?.capture(event)
    const path: Stand[] = [this]
    if (event.bubbles) for (let up = this.parentNode; up instanceof Stand; up = up.parentNode) path.push(up)
    for (const node of path) for (const slot of [...node.listeners.get(type) ?? []]) if (!slot.removed) slot.call.call(node, event)
    if (event.bubbles) this.document?.bubble(event)
    if (type === 'load') event.target = null
    return event
  }
}

/** What a browser keeps of a listener on the document: its type, its function, whether it was added for the capture phase, and whether it is passive. */
interface Held {
  type: string
  call: Listener
  capture: boolean
  passive: boolean
}

/** The options a listener is added with: the capture flag, or an object that holds it and says whether the listener is passive. */
type Options = boolean | { capture?: boolean, passive?: boolean }

export class StandDocument {
  private listeners: Held[] = []
  private readonly marked: Stand[] = []
  /** `options` is the flag a listener is added with, or an object that holds it: a listener added without it never hears an event at its target's descendants. */
  addEventListener (type: string, listener: Listener, options?: Options): void {
    this.listeners.push({ type, call: listener, capture: captureOf(options), passive: typeof options === 'object' && options.passive === true })
  }
  removeEventListener (type: string, listener: Listener, options?: Options): void {
    this.listeners = this.listeners.filter((one) => !(one.type === type && one.call === listener && one.capture === captureOf(options)))
  }
  /** How many listeners the document holds, of either phase. */
  held (): number { return this.listeners.length }
  /** Whether each listener of `type` is passive, in the order they were added. */
  passive (type: string): boolean[] { return this.listeners.filter((one) => one.type === type).map((one) => one.passive) }
  /** The capture listeners of an event that passes on its way to its target, in the order they were added; one removed meanwhile is not run. */
  capture (event: StandEvent): void { this.run(event, true) }
  /** The listeners of the bubble phase of an event that has gone up through the elements. */
  bubble (event: StandEvent): void { this.run(event, false) }
  /** An event at the document itself, as `DOMContentLoaded` is: its listeners of either phase, in the order they were added. */
  fire (type: string): void { this.run(new StandEvent(type), undefined) }
  /** An event a script makes and dispatches at the document: its listeners of either phase, in the order they were added. */
  dispatchEvent (event: { type: string }): boolean {
    this.run(event as StandEvent, undefined)
    return true
  }
  private run (event: StandEvent, capture: boolean | undefined): void {
    for (const one of this.listeners.filter((held) => held.type === event.type && (capture === undefined || held.capture === capture))) {
      if (this.listeners.includes(one)) one.call.call(this as unknown as Stand, event)
    }
  }
  /** An element that carries the marker `id`, as the page's `data-orivon-on` attribute makes it; several may share one (a clone keeps its attributes). */
  mark (id: number, element: Stand): Stand {
    element.attributes.set(MARKER, String(id))
    return this.connect(element)
  }
  /** Puts an element in the page: its events pass the document from now on, and a query finds it when it carries a marker. Putting it in twice changes nothing. */
  connect (element: Stand): Stand {
    element.joinPage(this)
    if (element.hasAttribute(MARKER) && !this.marked.includes(element)) this.marked.push(element)
    return element
  }
  /** The marked elements of the page in the order they were put in: those of one marker for a selector that names it, every marked one for a selector that does not. */
  querySelectorAll (selector: string): Stand[] {
    const id = /"(\d+)"/.exec(selector)?.[1]
    return this.marked.filter((element) => id === undefined || element.getAttribute(MARKER) === id)
  }
}

const captureOf = (options: Options | undefined): boolean => (typeof options === 'object' ? options.capture === true : options === true)

export interface Ran {
  this: unknown
  event: StandEvent
  /** What `event.target` read inside the handler: after the dispatch it is gone for a `load`. */
  target?: unknown
  /** What the function was called with, and the values its parameters held by name, when a case asks to see them (`RECORD_ARGS`). */
  args?: unknown[]
  named?: unknown[]
}

/** What a case may say of an element: its `rel`, the types it has no event handler property for, the types whose property reads another value, by type, and whether it was never put in the page. */
export interface ElementOptions {
  rel?: string
  without?: readonly string[]
  shadowed?: Readonly<Record<string, unknown>>
  /** Made and marked, but in no page: an event at it never passes the document, and a query does not find it. */
  detached?: boolean
}

/** One page: its document, its window, what each handler recorded in `seen`, and the errors the window was told of. */
export class StandPage {
  readonly document = new StandDocument()
  /** A window that processes nothing by itself: a page's window handlers are listeners the handlers file adds. */
  readonly window = new Stand()
  readonly seen: Ran[] = []
  readonly errors: unknown[] = []
  /** Every `WeakMap` a file run in this page made: a file's own `new WeakMap()` is one of these. */
  readonly weak: WeakMap<object, unknown>[] = []
  private scope: Record<string, unknown> | undefined
  constructor () {
    Object.assign(this.window, { reportError: (error: unknown) => { this.errors.push(error) } })
  }
  /**
   * The global scope of the page as a classic script sees it, which `runScript` runs a file in: a name that a script of the page defines goes here (`page.globals.done =
   * ...`), and a bare name in a file or in a row's code reaches it when nothing nearer holds the name.
   */
  get globals (): Record<string, unknown> {
    this.scope ??= createContext({ document: this.document, window: this.window, seen: this.seen, ErrorEvent: StandErrorEvent, WeakMap: this.spied(), Event })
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
  /** An element of this page: `marker` ties it to the rows with that id, and none leaves it with no `data-orivon-on`. */
  element (marker?: number, options: ElementOptions = {}): Stand {
    const element = new Stand(options.detached === true ? undefined : this.document, PROPERTIES.filter((type) => options.without?.includes(type) !== true))
    element.rel = options.rel ?? ''
    for (const [type, value] of Object.entries(options.shadowed ?? {})) element.shadow(type, value)
    if (marker === undefined) return options.detached === true ? element : this.document.connect(element)
    if (options.detached === true) {
      element.attributes.set(MARKER, String(marker))
      return element
    }
    return this.document.mark(marker, element)
  }
  /** The early file for `rows`, run as the browser runs its script tag. */
  runEarly (rows: readonly HandlerRow[]): void { this.runText(earlyFile('index.html', rows)) }
  /** The handlers file for `rows`, run as the browser runs its script tag. */
  runHandlers (rows: readonly HandlerRow[]): void { this.runText(listenerFile('index.html', rows)) }
  /** The handlers file of a page that has an early file and no other row, which is the one line that tells the early file the body has been read. */
  runTell (): void { this.runText(listenerFile('index.html', [], true)) }
  /** A file as `build` wrote it, run as the body of a function whose parameters are the stand's names; nothing for a page that has no such file. */
  runText (text: string | undefined): void {
    if (text !== undefined) new Function('document', 'window', 'seen', 'ErrorEvent', 'WeakMap', text)(this.document, this.window, this.seen, StandErrorEvent, this.spied())
  }
  /**
   * A file as `build` wrote it, run as a browser runs its script tag: at the top level of the page's global scope (`globals`), as a classic script, so that a name the
   * file declares outside its own function would be a name of the page, and what a bare name in the code of a row reaches is what the page's scope holds.
   */
  runScript (text: string | undefined): void {
    if (text !== undefined) new Script(text).runInContext(this.globals)
  }
  /** The browser having read the page to its end: `DOMContentLoaded` at the document. */
  readParsed (): void { this.document.fire('DOMContentLoaded') }
}

/** The two files `fitPage` makes of a page's handlers: the one placed ahead of its first early element, and the one at the end of the body. */
export interface Written {
  ahead: string | undefined
  end: string | undefined
}

/** `html` fitted as `build` fits it, the text of each file it wrote for its handlers, to be run in a stand at the places their tags stand. */
export function written (html: string): Written {
  const files = fitPage(html, 'index.html').files
  return { ahead: files.find((file) => /\.early\./.test(file.path))?.text, end: files.find((file) => file.path.includes('.handlers.'))?.text }
}

export const RECORD = 'seen.push({ this: this, event: event, target: event.target })'
/** Records what the function was called with, and the values of the five parameters a window's error handler names. */
export const RECORD_ARGS = 'seen.push({ this: this, event: event, args: Array.prototype.slice.call(arguments), named: [event, source, lineno, colno, error] })'
export const rowOf = (event: string, code = RECORD, id = 1): HandlerRow => ({ id, event, window: false, code })
export const windowRow = (event: string, code = RECORD, id = 1): HandlerRow => ({ id, event, window: true, code })
