// A stand-in for the part of a browser that the files `build` writes for a page's handlers look at: a document that hears events in the capture phase, elements
// and a window that hear them where they stand, the order a browser dispatches in, and the event handler property an element has for an event (`onclick`),
// which a browser treats as one listener of its own. What it models was measured in Chromium (`page-stand.test.ts` holds each fact):
//   - the document's capture listeners run before the element's own, and the element's listeners are read after them, so a function assigned to its handler
//     property, or a listener added to it, inside a capture listener is run for that same event;
//   - once an event has been dispatched, a `load` event's `target` reads null; an `error` event's does not;
//   - an event goes from its target up through the elements that hold it unless it is one of those that stay at their target (the load and the error of an
//     element, the media events, a focus), and an element that is not in the page passes no event to the document;
//   - the page is read in steps: a script of the page runs only after the browser has told every observer of the document what was added since the last step
//     (`StandPage.runScript`), and what a script adds is told after it ends, so the next script sees what the observers did and the script itself does not;
//   - an element can hold a shadow tree, open or closed: an event leaves the tree for its host, and so reaches the document, only when it is composed (a click is, a
//     load, an error, a change, a submit and a toggle are not), the document reads the outermost host as its target, and the path it reads (`composedPath`) holds
//     the elements of an open tree and none of a closed one. What it models of shadow trees is the DOM standard's, and `copies/` of the proof project reads it in
//     three engines.
import { Script, createContext } from 'node:vm'
import { MARKER } from '../src/bundle/page-handlers.ts'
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

/** What a page's queries cost: the elements a query looked at and the attributes read, which a test of the cost of a file reads and resets (`resetWork`). */
export const work = { scanned: 0, read: 0 }
export const resetWork = (): void => { work.scanned = 0; work.read = 0 }

/** The marker a selector names: `[data-orivon-on]` is any marker (true), `[data-orivon-on="x"]` is x. */
function markerOfSelector (selector: string): string | true | undefined {
  if (selector === `[${MARKER}]`) return true
  return new RegExp(`^\\[${MARKER}="([^"]*)"\\]$`).exec(selector)?.[1]
}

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

/**
 * What a browser does with the result of a handler property of the window, which differs from an element's: the error event calls it with the message, the file, the line,
 * the column and the error, and true cancels; the beforeunload event (a BeforeUnloadEvent, whose returnValue is a string) is cancelled by a result that is not null or
 * undefined, which is the text the person is asked with when no other listener gave one; every other event is cancelled by false.
 */
function windowResult (call: Listener, window: Stand, event: StandEvent): void {
  if (event instanceof StandErrorEvent) {
    if ((call as unknown as (...values: unknown[]) => unknown).call(window, event.message, event.filename, event.lineno, event.colno, event.error) === true) event.preventDefault()
    return
  }
  const value = call.call(window, event)
  if (event.type === 'beforeunload') {
    if (event instanceof StandBeforeUnload && value !== null && value !== undefined) {
      event.preventDefault()
      if (event.returnValue === '') event.returnValue = String(value)
    }
  } else if (value === false) event.preventDefault()
}

/** The types the window has an event handler property for, as a page's `<body>` hands them to it. */
const WINDOW_PROPERTIES: readonly string[] = [
  'load', 'error', 'beforeunload', 'unload', 'resize', 'scroll', 'blur', 'focus', 'hashchange', 'message', 'popstate', 'pagehide', 'pageshow', 'storage', 'online', 'offline'
]

/** An element, or the window: the listeners it holds by type, the attributes it carries, a `rel` for a link, and an `on...` property for each type it has one. */
export class Stand {
  readonly nodeType = 1
  rel = ''
  /** The elements this one holds, in order: what a query of the document walks. A shadow tree's elements are not here. */
  readonly children: Stand[] = []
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
  /** Whether `joinPage` has put the element in a page: one made for a page is not in it until then. */
  private inPage = false
  /** Whether this is the window, whose handler properties a browser calls by rules of their own (`windowResult`). */
  private readonly isWindow: boolean
  constructor (document?: StandDocument, properties: readonly string[] = [], isWindow = false) {
    this.document = document
    this.properties = properties
    this.isWindow = isWindow
    for (const type of properties) {
      Object.defineProperty(this, `on${type}`, { configurable: true, get: () => this.handlers.get(type)?.call ?? null, set: (value: unknown) => { this.assign(type, value) } })
    }
  }
  /** The first element this one holds, or null. */
  get firstElementChild (): Stand | null { return this.children[0] ?? null }
  /** Puts `child` last inside this element, taking it out of the place it was in: it is in the page when this element is. */
  append (child: Stand): Stand {
    child.leave()
    child.parentNode = this
    this.children.push(child)
    if (this.document !== undefined) this.document.connect(child)
    return child
  }
  /** Takes this element out of the element or the document that holds it. */
  leave (): void {
    const parent = this.parentNode
    if (parent instanceof Stand) parent.children.splice(parent.children.indexOf(this), 1)
    else if (parent instanceof StandDocument) parent.release(this)
    this.parentNode = null
  }
  /** The elements inside this one that carry a marker, in order, as `querySelectorAll` finds them: a selector of the attribute alone, or of one marker. */
  querySelectorAll (selector: string): Stand[] {
    const found: Stand[] = []
    collect(this.children, markerOfSelector(selector), found)
    return found
  }
  /** `cloneNode(true)`: a new element with the attributes of this one and nothing it was given (no listener, no handler property), in no page until it is put in one; `deep` copies what it holds too. */
  clone (deep = false): Stand {
    const copy = new Stand(undefined, this.properties)
    copy.rel = this.rel
    for (const [name, value] of this.attributes) copy.attributes.set(name, value)
    if (deep) for (const child of this.children) copy.append(child.clone(true))
    return copy
  }
  /** What `StandDocument.connect` does to the element: its events pass the document from now on. */
  joinPage (document: StandDocument): void {
    this.document = document
    this.parentNode ??= document
    this.inPage = true
  }
  /** Whether the element is in the page: a script reads it as `isConnected`. */
  get isConnected (): boolean { return this.inPage }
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
  getAttribute (name: string): string | null {
    work.read += 1
    return this.attributes.get(name) ?? null
  }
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
    slot.call = function (this: Stand, event: StandEvent) {
      if (this.isWindow) windowResult(entry.call, this, event)
      else if (entry.call.call(this, event) === false) event.preventDefault()
    }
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
  readonly nodeType = 11
  readonly parentNode = null
  readonly host: Stand
  readonly mode: 'open' | 'closed'
  constructor (host: Stand, mode: 'open' | 'closed') {
    this.host = host
    this.mode = mode
  }
  /** Puts `child` last in the tree, taking it out of the place it was in: it is in the page when the host is, and no query of the document finds it. */
  append (child: Stand): Stand {
    child.leave()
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

/** What an observer of the document is told: the elements added since the last time, which is all the files ask of a record. */
export interface StandRecord {
  addedNodes: Stand[]
}

/** The elements of `roots` and of all they hold, in document order, that carry the marker `id` (any marker for `true`; none for undefined). */
function collect (roots: readonly Stand[], id: string | true | undefined, found: Stand[]): void {
  for (const element of roots) {
    work.scanned += 1
    if (id !== undefined && element.hasAttribute(MARKER) && (id === true || element.attributes.get(MARKER) === id)) found.push(element)
    collect(element.children, id, found)
  }
}

export class StandDocument {
  readonly nodeType = 9
  /** `loading` while the page is read, `interactive` when it has been and `DOMContentLoaded` is told, then `complete`. */
  readyState: 'loading' | 'interactive' | 'complete' = 'loading'
  private listeners: Held[] = []
  /** The elements that stand at the top of the page, in order. */
  private readonly top: Stand[] = []
  /** The observers that watch the document, and the elements added since they were last told. */
  private readonly observers: { callback: (records: StandRecord[], observer: unknown) => void }[] = []
  private pending: StandRecord[] = []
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
  mark (id: number | string, element: Stand): Stand {
    element.attributes.set(MARKER, String(id))
    return this.connect(element)
  }
  /** Puts an element, and what it holds, in the page: its events pass the document from now on, and the observers are told of it, unless it stands in a shadow tree. Putting it in twice changes nothing. */
  connect (element: Stand): Stand {
    if (element.isConnected) return element
    this.join(element)
    if (element.inShadow()) return element
    if (element.parentNode === this) this.top.push(element)
    if (this.observers.length > 0) this.pending.push({ addedNodes: [element] })
    return element
  }
  private join (element: Stand): void {
    element.joinPage(this)
    for (const child of element.children) this.join(child)
  }
  /** An element that moved from the top of the page into another element. */
  release (element: Stand): void {
    const at = this.top.indexOf(element)
    if (at >= 0) this.top.splice(at, 1)
  }
  /** The marked elements of the page in document order, the ones in a shadow tree left out: those of one marker for a selector that names it, every marked one for a selector that does not. */
  querySelectorAll (selector: string): Stand[] {
    const found: Stand[] = []
    collect(this.top, markerOfSelector(selector), found)
    return found
  }
  /** A `MutationObserver` of this document, as a page's global scope holds it: `observe` and `disconnect`, a callback told of the added elements before the next script runs. */
  get MutationObserver (): new (callback: (records: StandRecord[], observer: unknown) => void) => { observe: (target: unknown, options?: unknown) => void, disconnect: () => void } {
    const owner = this
    return class {
      private readonly entry: { callback: (records: StandRecord[], observer: unknown) => void }
      constructor (callback: (records: StandRecord[], observer: unknown) => void) { this.entry = { callback: (records) => { callback(records, this) } } }
      observe (): void { owner.observers.push(this.entry) }
      disconnect (): void {
        const at = owner.observers.indexOf(this.entry)
        if (at >= 0) owner.observers.splice(at, 1)
      }
    }
  }
  /** What the browser does at the end of a script and before the next one: each observer is told of what was added since it was last told. */
  checkpoint (): void {
    const records = this.pending
    this.pending = []
    if (records.length === 0) return
    for (const observer of [...this.observers]) if (this.observers.includes(observer)) observer.callback(records, observer)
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
  /** The window: it holds the event handler properties of `<body>` and `<frameset>` (`onload`, `onerror`, `onbeforeunload`), and calls them as a browser does (`windowResult`). */
  readonly window = new Stand(undefined, WINDOW_PROPERTIES, true)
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
  /** An element of this page: `marker` ties it to the rows with that marker, and none leaves it with no `data-orivon-on`. */
  element (marker?: number | string, options: ElementOptions = {}): Stand {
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
  /** A file as `build` wrote it, run as the body of a function whose parameters are the stand's names; nothing for a page that has no such file. */
  runText (text: string | undefined): void {
    if (text === undefined) return
    this.document.checkpoint()
    new Function('document', 'window', 'seen', 'ErrorEvent', 'WeakMap', 'MutationObserver', text)(this.document, this.window, this.seen, StandErrorEvent, this.spied(), this.document.MutationObserver)
    this.document.checkpoint()
  }
  /**
   * A file as `build` wrote it, run as a browser runs its script tag: at the top level of the page's global scope (`globals`), as a classic script, so that a name the
   * file declares outside its own function would be a name of the page, and what a bare name in the code of a row reaches is what the page's scope holds.
   */
  runScript (text: string | undefined): void {
    if (text === undefined) return
    this.document.checkpoint()
    new Script(text).runInContext(this.globals)
    this.document.checkpoint()
  }
  /** A script of the page, which a case writes as a function: what was added before it is told first, and what it adds is told after it ends, as for a file. */
  script (run: () => void): void {
    this.document.checkpoint()
    run()
    this.document.checkpoint()
  }
  /** The browser having read the page to its end: what was added is told, then `DOMContentLoaded` at the document. */
  readParsed (): void {
    this.document.checkpoint()
    this.document.readyState = 'interactive'
    this.document.fire('DOMContentLoaded')
    this.document.checkpoint()
  }
  /** The page loaded, with its images and files: `readyState` reads `complete`. */
  loaded (): void { this.document.readyState = 'complete' }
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
