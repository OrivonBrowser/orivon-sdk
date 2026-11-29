// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, the order a browser dispatches in, and the event handler property an element has for an event (`onclick`),
// which a browser treats as one listener of its own. What it models was measured in Chromium (`page-stand.test.ts` holds each fact):
//   - the document's capture listeners run before the element's own, and the element's listeners are read after them, so a function assigned to its handler
//     property, or a listener added to it, inside a capture listener is run for that same event;
//   - once an event has been dispatched, a `load` event's `target` reads null; an `error` event's does not;
//   - an event goes from its target up through the elements that hold it unless it is one of those that stay at their target (the load and the error of an
//     element, the media events, a focus), and an element that is not in the page passes no event to the document;
//   - an element can hold a shadow tree, open or closed: an event leaves the tree for its host, and so reaches the document, only when it is composed (a click is, a
//     load, an error, a change, a submit and a toggle are not), the document reads the outermost host as its target, and the path it reads (`composedPath`) holds
//     the elements of an open tree and none of a closed one. What it models of shadow trees is the DOM standard's, and `copies/` of the proof project reads it in
//     three engines.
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

/** The events a browser fires that are not composed: they never leave the shadow tree their target is in. A script's `new Event(type)` is not composed either. */
const NOT_COMPOSED = new Set([...FLAT].filter((type) => !['focus', 'blur', 'mouseenter', 'mouseleave'].includes(type)).concat(['change', 'submit', 'reset']))

/** What an event goes through: an element, a shadow root, or the document. */
export type Place = Stand | StandRoot | StandDocument

/** The root of the tree a place is in: the shadow root, the document, or the top element of a tree that is in neither. */
function rootOf (place: Place): Place {
  let node = place
  while (node instanceof Stand && node.parentNode !== null) node = node.parentNode
  return node
}

/** Whether `place` is in the tree of `root`, or in one nested in it through a host. */
function within (place: Place, root: StandRoot): boolean {
  let top = rootOf(place)
  while (top !== root) {
    if (!(top instanceof StandRoot)) return false
    top = rootOf(top.host)
  }
  return true
}

/** The target as a listener on `against` reads it: the host of each tree that `against` is not in, outermost last. */
function retarget (target: Stand, against: Place): Stand {
  let node = target
  for (let root = rootOf(node); root instanceof StandRoot && !within(against, root); root = rootOf(node)) node = root.host
  return node
}

/** Whether `place` is inside a closed tree that `against` is not in, so that a path read from `against` does not show it. */
function hidden (place: Place, against: Place): boolean {
  for (let root = rootOf(place); root instanceof StandRoot; root = rootOf(root.host)) {
    if (root.mode === 'closed' && !within(against, root)) return true
  }
  return false
}

/** An event as a browser makes it, as far as the files look at it. */
export class StandEvent {
  defaultPrevented = false
  readonly type: string
  /** Whether it goes up from its target to the elements that hold it. */
  readonly bubbles: boolean
  /** Whether it leaves a shadow tree for the host: what a browser fires by itself is composed unless it is one of `NOT_COMPOSED`. */
  readonly composed: boolean
  /** The target of the dispatch, as it was dispatched at; a listener reads it retargeted (`target`). */
  private actual: Stand | null = null
  /** The places the dispatch goes through, target first, and the one whose listener is running. Empty outside a dispatch. */
  private route: readonly Place[] = []
  private at: Place | undefined
  constructor (type: string, composed: boolean = !NOT_COMPOSED.has(type)) {
    this.type = type
    this.bubbles = !FLAT.has(type)
    this.composed = composed
  }
  get target (): Stand | null { return this.actual === null || this.at === undefined ? this.actual : retarget(this.actual, this.at) }
  set target (value: Stand | null) {
    this.actual = value
    this.at = undefined
  }
  /** The places of the path, as `composedPath` reads them while a listener runs: those inside a closed tree the listener is not in are left out. Nothing outside a dispatch. */
  composedPath (): Place[] {
    const at = this.at
    return at === undefined ? [] : this.route.filter((place) => !hidden(place, at))
  }
  /** The dispatch says where the event is: the places it goes through and the one that is hearing it, or nothing when it is over. */
  passing (route: readonly Place[], at: Place | undefined): void {
    this.route = route
    this.at = at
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
  /** The element that holds this one, the shadow root it is the child of, or the document when it is at the top; none until it is put in a page or inside an element. */
  parentNode: Stand | StandRoot | StandDocument | null = null
  /** The shadow tree this element holds when it is open, as a script reads it; a closed one reads null. */
  shadowRoot: StandRoot | null = null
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
  /** The document this element has been put in, if any. */
  pageOf (): StandDocument | undefined { return this.document }
  /** Whether the element is in a shadow tree, which no query of the document reaches. */
  inShadow (): boolean { return rootOf(this) instanceof StandRoot }
  /** A shadow tree of its own for this element: its elements go to the document, through this element, only for an event that is composed. */
  attachShadow (mode: 'open' | 'closed'): StandRoot {
    const root = new StandRoot(this, mode)
    this.shadowRoot = mode === 'open' ? root : null
    return root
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
   * goes up, of each element that holds it, each read when the event gets there, and last the document's listeners of the bubble phase. The event goes through the
   * elements that hold its target and, from a shadow root to its host, only when it is composed; an element that is not in the page, or in a tree the event does
   * not leave, passes nothing to the document. When the dispatch is done a `load` event has no target any more, as in Chromium; an `error` event keeps it.
   */
  dispatch (type: string, event: StandEvent = new StandEvent(type)): StandEvent {
    event.target = this
    const route: Place[] = []
    for (let place: Place | null = this; place !== null; place = place instanceof Stand ? place.parentNode : place instanceof StandRoot && event.composed ? place.host : null) route.push(place)
    const page = route.find((place): place is StandDocument => place instanceof StandDocument)
    event.passing(route, page)
    page?.capture(event)
    const path = event.bubbles ? route.filter((place): place is Stand => place instanceof Stand) : [this]
    for (const node of path) {
      event.passing(route, node)
      for (const slot of [...node.listeners.get(type) ?? []]) if (!slot.removed) slot.call.call(node, event)
    }
    event.passing(route, page)
    if (event.bubbles) page?.bubble(event)
    event.passing([], undefined)
    if (type === 'load') event.target = null
    return event
  }
}

/** A shadow tree: the elements an element holds apart from its children. Its parent is nothing, and an event reaches the host from it only when it is composed. */
export class StandRoot {
  readonly parentNode = null
  readonly host: Stand
  readonly mode: 'open' | 'closed'
  constructor (host: Stand, mode: 'open' | 'closed') {
    this.host = host
    this.mode = mode
  }
  /** Puts `child` last in the tree: it is in the page when the host is, and no query of the document finds it. */
  append (child: Stand): Stand {
    child.parentNode = this
    this.host.pageOf()?.connect(child)
    return child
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
  /** Puts an element in the page: its events pass the document from now on, and a query finds it when it carries a marker and is in no shadow tree. Putting it in twice changes nothing. */
  connect (element: Stand): Stand {
    element.joinPage(this)
    if (element.hasAttribute(MARKER) && !element.inShadow() && !this.marked.includes(element)) this.marked.push(element)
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
